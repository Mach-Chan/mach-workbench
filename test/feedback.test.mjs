// What came of each answer (data/mach-results), archived tasks, and submitted tasks taken off the lists.
// Offline: made-up homes and the stand-in inbox of demo/firstmate (or a real one, DESK_TEST_FM_ROOT).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseResults } from "../lib/results.mjs";
import { buildSnapshot, noteKind } from "../lib/model.mjs";
import { createServer, makeConfig } from "../server.mjs";
import { makeHome } from "./fixtures.mjs";

const FM_ROOT = process.env.DESK_TEST_FM_ROOT || fileURLToPath(new URL("../demo/firstmate", import.meta.url));
const homes = [], open = [];
after(async () => { for (const s of open) s.close(); for (const h of homes) if (h.includes("desk-home-")) await rm(h, { recursive: true, force: true }); });

const T = 1797850000; // the worker's question of the made-up lanes is older than this
const iso = s => new Date(s * 1000).toISOString();
const line = (note, state, text, at, task = "lane-x") => JSON.stringify({ note, task, state, text, at: iso(at) });
const ANSWER = (task, key) => ["【Mach】回复待定事项", `事项：${task}`, ...(key === undefined ? [] : [`决定键：${key}`]), "标题：x", "本人原话：", "选 A", "", "—— 来自本机 Mach"].join("\n");
const NEW = "【Mach】新任务\n标题：示例任务\n执行方式：自动\n部门：自动（auto）\n说明：\n（无）\n\n—— 来自本机 Mach";
const note = (n, body, at, extra = {}) => ({ id: `${at}-n${n}n`, request_id: `desk-feedback-000${n}`, body, at: iso(at), announced: true, ...extra });
const reply = (text, at) => ({ body: text, at: iso(at) });

async function home({ results, status, backlog } = {}) {
  const h = await makeHome(); homes.push(h.home);
  await writeFile(join(h.home, "state", "lane-x.status"), status || `working [at=${T - 100}]: 开始\nneeds-decision [key=go] [at=${T}]: 现在更新吗\nresolved [key=go] [at=${T + 20}]: answered\n`);
  const f = join(h.home, "data", "backlog.md");
  await writeFile(f, (await readFile(f, "utf8")).replace("## Queued", `- [ ] lane-x - 正式版更新 (kind: ship) (since 2026-12-21)\n\n## Queued`) + (backlog || ""));
  if (results !== undefined) { await mkdir(join(h.home, "data", "mach-results"), { recursive: true }); await writeFile(join(h.home, "data", "mach-results", "results.jsonl"), results); }
  return h;
}
const cfgOf = (h, extra = {}) => makeConfig({ DESK_PORT: "0", DESK_FM_HOME: h.home, DESK_FM_ROOT: FM_ROOT, DESK_RULES: h.rules, DESK_ORG: h.org, DESK_UI: "public",
  DESK_VAR: join(h.home, "mach-var"), DESK_CONVERSATION_MODULE: join(h.home, "none.mjs"), DESK_POST_LIMIT: "500", ...extra });
const box = (pending, handled = []) => ({ receipts: async () => ({ pending, handled }), ready: async () => ({ can_receive: true }) });
const lane = s => s.progress.find(c => c.id === "lane-x");
const sub = (s, n) => s.submissions.find(x => x.requestId === `desk-feedback-000${n}`);

async function desk(h, extra) {
  const cfg = cfgOf(h, extra), { server, csrf, snapshot } = createServer(cfg);
  await new Promise(r => server.listen(0, "127.0.0.1", r)); open.push(server);
  cfg.port = server.address().port; cfg.allowedHosts.add(`127.0.0.1:${cfg.port}`); cfg.allowedOrigins.add(`http://127.0.0.1:${cfg.port}`);
  const good = { "content-type": "application/json", origin: `http://127.0.0.1:${cfg.port}`, "x-desk-csrf": csrf, cookie: `desk_csrf=${csrf}` };
  const post = (path, body, headers = good) => new Promise((ok, no) => {
    const r = http.request({ host: "127.0.0.1", port: cfg.port, path, method: "POST", headers }, res => { let d = ""; res.on("data", c => d += c); res.on("end", () => ok({ status: res.statusCode, json: JSON.parse(d) })); });
    r.on("error", no); r.end(JSON.stringify(body));
  });
  const say = (...args) => new Promise((ok, no) => execFile("/bin/bash", [join(FM_ROOT, "bin", "fm-inbox.sh"), ...args], { env: { FM_HOME: h.home, HOME: process.env.HOME, PATH: process.env.PATH } }, (e, o, se) => e ? no(new Error(se)) : ok(o)));
  const files = async () => (await readdir(join(h.home, "state", "inbox")).catch(() => [])).filter(f => f.endsWith(".note"));
  return { post, good, say, files, snap: () => snapshot(true), var: join(h.home, "mach-var") };
}

test("results: the last line of a note counts, broken lines are named and skipped", () => {
  const r = parseResults([line("1797850001-aaa", "doing", "处理中", T + 1), "{ broken", line("1797850001-aaa", "done", "已更新", T + 2), '{"note":"../x","state":"done","text":"x","at":"2026-12-25"}',
    line("1797850002-bbb", "maybe", "x", T), '{"note":"1797850003-ccc","state":"done","text":"x","at":"昨天"}', "", '["x"]'].join("\n"));
  assert.deepEqual([...r.byNote.keys()], ["1797850001-aaa"]);
  assert.equal(r.byNote.get("1797850001-aaa").state, "done");
  assert.deepEqual(r.errors, [2, 4, 5, 6, 8]);
});

test("results: every state reaches the submission and the task", async () => {
  for (const [state, text] of [["doing", "正在更新"], ["done", "正式版已更新"], ["none", "无须更新"], ["failed", "未更新：校验未通过"]]) {
    const n = note(1, ANSWER("lane-x", "go"), T + 10, { reply: reply("已记录 task=lane-x", T + 15) });
    const h = await home({ results: line(n.id, state, text, T + 60) + "\n" });
    const s = await buildSnapshot(cfgOf(h), box([], [n]));
    assert.deepEqual(sub(s, 1).stand, { step: state, at: iso(T + 60), text });
    assert.equal(lane(s).outcome.state, state); assert.equal(lane(s).outcome.text, text);
    assert.equal(lane(s).outcome.older, false); assert.equal(lane(s).outcome.kind, "answer");
    assert.deepEqual(s.degraded, []);
  }
});

test("results: before one is written the page says how far the answer has come", async () => {
  const h = await home({ results: "" }), now = Math.floor(Date.now() / 1000);
  const at = async (n) => sub(await buildSnapshot(cfgOf(h), box([n])), 1).stand.step;
  assert.equal(await at(note(1, ANSWER("lane-x", "go"), now - 30)), "queued");
  assert.equal(await at(note(1, ANSWER("lane-x", "go"), now - 30, { announced: false })), "unannounced");
  assert.equal(await at(note(1, ANSWER("lane-x", "go"), now - 30, { acknowledged: true })), "doing");
  assert.equal(await at(note(1, ANSWER("lane-x", "go"), now - 30, { reply: reply("已记录 task=lane-x", now - 10) })), "doing");
  assert.equal(await at(note(1, ANSWER("lane-x", "go"), now - 3 * 86400, { reply: reply("已记录 task=lane-x", now - 3 * 86400) })), "recorded", "nobody wrote down what came of an old one");
  await writeFile(join(h.home, "state", "lane-x.status"), `needs-decision [key=go] [at=${now - 60}]: q\nresolved [key=go] [at=${now - 20}]: a\nworking [at=${now - 5}]: 继续\n`);
  assert.equal(await at(note(1, ANSWER("lane-x", "go"), now - 30, { reply: reply("已记录 task=lane-x", now - 25) })), "resumed");
});

test("results: a line of the worker younger than the result wins, an older one does not", async () => {
  const n = note(1, ANSWER("lane-x", "go"), T + 10, { reply: reply("已记录 task=lane-x", T + 15) });
  const older = await home({ results: line(n.id, "done", "已更新", T + 60) });
  let c = lane(await buildSnapshot(cfgOf(older), box([], [n])));
  assert.equal(c.outcome.older, false); assert.equal(c.lane.state, "needs-decision"); assert.deepEqual(c.lane.open, []);
  const newer = await home({ results: line(n.id, "done", "已更新", T + 60), status: `needs-decision [key=go] [at=${T}]: q\nresolved [key=go] [at=${T + 20}]: a\nworking [at=${T + 90}]: 继续核对\n` });
  const s = await buildSnapshot(cfgOf(newer), box([], [n])); c = lane(s);
  assert.equal(c.outcome.older, true); assert.equal(c.lane.label, "执行中"); assert.equal(c.outcome.text, "已更新", "still readable");
  assert.equal(sub(s, 1).stand.step, "done", "the answer keeps what came of it");
});

test("results: a question that was dealt with is over, also before the worker writes resolved", async () => {
  const status = `needs-decision [key=go] [at=${T}]: 现在更新吗\n`;
  const n = note(1, ANSWER("lane-x", "go"), T + 10, { reply: reply("已记录 task=lane-x", T + 15) });
  let s = await buildSnapshot(cfgOf(await home({ results: line(n.id, "done", "已更新", T + 60), status })), box([], [n]));
  assert.deepEqual(lane(s).lane.open, []); assert.ok(![...s.mine, ...s.answered].some(c => c.id === "lane-x"));
  s = await buildSnapshot(cfgOf(await home({ results: line(n.id, "failed", "未更新：磁盘已满", T + 60), status })), box([], [n]));
  const a = s.answered.find(c => c.id === "lane-x");
  assert.equal(a.outcome.state, "failed"); assert.equal(a.answers[0].stand.text, "未更新：磁盘已满"); assert.equal(lane(s).lane.open.length, 1);
  // asked again after the result: it waits again
  s = await buildSnapshot(cfgOf(await home({ results: line(n.id, "done", "已更新", T + 60), status: status + `needs-decision [key=go] [at=${T + 300}]: 还要更新第二次吗\n` })), box([], [n]));
  assert.ok(s.mine.some(c => c.key === "lane:lane-x:go"));
});

test("results: a missing or broken file is reported and leaves everything else as it was", async () => {
  const n = note(1, ANSWER("lane-x", "go"), T + 10, { reply: reply("已记录 task=lane-x", T + 15) });
  const none = await buildSnapshot(cfgOf(await home()), box([], [n]));
  assert.equal(none.sources.results.ok, false); assert.ok(none.degraded.includes("results"));
  assert.equal(none.alert.complete, true); assert.equal(none.alert.count, none.mine.length, "how many wait does not depend on results");
  assert.equal(sub(none, 1).result, null); assert.equal(lane(none).outcome, null);
  const part = await buildSnapshot(cfgOf(await home({ results: "oops\n" + line(n.id, "done", "已更新", T + 60) + "\n{\"note\":" })), box([], [n]));
  assert.equal(part.sources.results.ok, true); assert.deepEqual(part.sources.results.errors, [1, 3]);
  assert.deepEqual(part.degraded, ["results:line 1", "results:line 3"]); assert.equal(part.alert.complete, true);
  assert.equal(sub(part, 1).stand.step, "done");
});

test("archive: a submitted task that finished long ago is completed, with its report", async () => {
  const n = note(1, NEW, T, { reply: reply("接单 task=arch-a", T + 5) });
  const h = await home({ results: "" });
  const s = await buildSnapshot(cfgOf(h), box([], [n]));
  assert.ok(!s.progress.some(c => c.source === "desk")); assert.equal(s.counts.progress, s.progress.length);
  const c = s.done.find(x => x.id === "arch-a");
  assert.equal(c.key, "fm:arch-a"); assert.equal(c.report, true); assert.equal(c.fromDesk, "desk-feedback-0001");
  const x = sub(s, 1);
  assert.equal(x.state, "accepted"); assert.equal(x.boundTask, "arch-a"); assert.equal(x.stand.step, "done"); assert.equal(x.can, null);
  assert.equal(s.done.filter(d => d.id === "arch-a").length, 1);
  // the archive cannot be read: nothing is guessed, and nothing can be taken away on that ground
  await rm(join(h.home, "data", "done-archive.md")); await mkdir(join(h.home, "data", "done-archive.md"));
  const bad = await buildSnapshot(cfgOf(h), box([], [n]));
  assert.equal(sub(bad, 1).state, "accepted-unverified"); assert.equal(sub(bad, 1).can, null);
});

test("withdraw: at once, once, told to Firstmate, undone, and back when it is accepted after all", async () => {
  const d = await desk(await home({ results: "" })), rid = "desk-0000aaaa-2222-4bbb-8ccc-000000000001";
  const made = await d.post("/api/tasks", { requestId: rid, title: "整理旧清单" });
  let s = await d.snap(), x = s.submissions.find(y => y.requestId === rid);
  assert.equal(x.can, "withdraw"); assert.ok(s.progress.some(c => c.key === `desk:${rid}`));

  const w = { requestId: "desk-withdraw-0001", submission: rid, action: "withdraw" };
  for (const h of [{ ...d.good, origin: "http://evil.example" }, { ...d.good, "x-desk-csrf": "0".repeat(64) }]) assert.equal((await d.post("/api/marks", w, h)).status, 403);
  for (const b of [{ ...w, action: "delete" }, { ...w, submission: "../x" }, { ...w, requestId: "x" }]) assert.equal((await d.post("/api/marks", b)).status, 422);
  assert.equal((await d.post("/api/marks", { ...w, submission: "desk-nobody-0001" })).status, 404);
  assert.equal((await d.post("/api/marks", { ...w, action: "remove" })).status, 409, "not accepted yet: withdraw, not remove");
  assert.equal((await d.files()).length, 1);

  const [a, b] = await Promise.all([d.post("/api/marks", w), d.post("/api/marks", w)]);
  assert.deepEqual([a.status, b.status], [200, 200]); assert.deepEqual([a.json.outcome, b.json.outcome].sort(), ["created", "replay"]);
  assert.equal((await d.files()).length, 2, "one note for one withdrawal");
  const text = await readFile(join(d.var, "..", "state", "inbox", `${a.json.noteId || b.json.noteId}.note`), "utf8");
  assert.match(text, /\n--\n【Mach】撤回任务\n/); assert.match(text, new RegExp(`收件：${made.json.noteId}`));
  assert.equal(noteKind(text.split("\n--\n")[1]).kind, "withdraw");
  s = await d.snap(); x = s.submissions.find(y => y.requestId === rid);
  assert.ok(!s.progress.some(c => c.source === "desk")); assert.equal(s.submissions.length, 1, "the note about it is no entry of its own");
  assert.equal(x.stand.step, "withdrawn"); assert.ok(x.mark.at); assert.equal(x.can, "restore"); assert.equal(x.mark.notice.state, "queued");
  assert.equal((await d.post("/api/marks", { ...w, action: "restore" })).status, 409, "a request id stands for one thing");
  assert.equal((await stat(join(d.var, "marks.json"))).mode & 0o777, 0o600);

  assert.equal((await d.post("/api/marks", { requestId: "desk-restore-0001", submission: rid, action: "restore" })).status, 200);
  s = await d.snap(); x = s.submissions.find(y => y.requestId === rid);
  assert.ok(s.progress.some(c => c.key === `desk:${rid}`)); assert.equal(x.can, "withdraw"); assert.equal(x.mark.kind, "restored"); assert.equal(x.mark.was, "withdrawn");
  assert.equal((await d.files()).length, 3, "Firstmate hears that it is wanted again");

  await d.post("/api/marks", { requestId: "desk-withdraw-0002", submission: rid, action: "withdraw" });
  await new Promise(r => setTimeout(r, 1100));
  await d.say("reply", made.json.noteId, "接单 task=lane-a");
  s = await d.snap(); x = s.submissions.find(y => y.requestId === rid);
  assert.equal(x.takenUp, true); assert.equal(x.off, false); assert.equal(x.can, null); assert.equal(x.stand.step, "doing");
  const c = s.progress.find(y => y.id === "lane-a"); assert.ok(c.takenUp, "the task says it had been withdrawn"); assert.equal(c.fromDesk, rid);
  assert.equal((await d.post("/api/marks", { requestId: "desk-withdraw-0003", submission: rid, action: "withdraw" })).status, 409, "somebody works on it");
  assert.equal((await d.files()).length, 4);
});

test("remove: accepted but not to be found, or refused; no note is written and it can be undone", async () => {
  const d = await desk(await home({ results: "" }));
  for (const [i, answer] of [[1, "接单 task=no-such-task"], [2, "拒绝：与现有任务重复"]]) {
    const rid = `desk-0000aaaa-3333-4bbb-8ccc-00000000000${i}`, r = await d.post("/api/tasks", { requestId: rid, title: "第 " + i + " 个" });
    await d.say("reply", r.json.noteId, answer);
    const files = (await d.files()).length, find = async () => (await d.snap()).submissions.find(y => y.requestId === rid);
    assert.equal((await find()).can, "remove");
    assert.equal((await d.post("/api/marks", { requestId: `desk-withdraw-100${i}`, submission: rid, action: "withdraw" })).status, 409);
    assert.equal((await d.post("/api/marks", { requestId: `desk-remove-100${i}`, submission: rid, action: "remove" })).status, 200);
    let x = await find(); assert.equal(x.stand.step, "removed"); assert.equal(x.can, "restore"); assert.ok(!(await d.snap()).progress.some(c => c.key === "desk:" + rid));
    assert.equal((await d.post("/api/marks", { requestId: `desk-restore-100${i}`, submission: rid, action: "restore" })).status, 200);
    x = await find(); assert.equal(x.can, "remove"); assert.equal((await d.files()).length, files, "nothing to tell Firstmate");
  }
  const x = (await d.snap()).submissions.find(y => y.requestId.endsWith("2")); assert.deepEqual([x.stand.step, x.stand.text], ["refused", "与现有任务重复"]);
});

test("marks: an unreadable file hides nothing, is reported and is never replaced", async () => {
  const h = await home({ results: "" }), d = await desk(h), rid = "desk-0000aaaa-4444-4bbb-8ccc-000000000001";
  await d.post("/api/tasks", { requestId: rid, title: "一个任务" });
  await mkdir(d.var, { recursive: true }); await writeFile(join(d.var, "marks.json"), "{ broken");
  const s = await d.snap();
  assert.ok(s.degraded.includes("marks")); assert.equal(s.alert.complete, true); assert.ok(s.progress.some(c => c.key === `desk:${rid}`)); assert.equal(s.submissions[0].can, null);
  assert.equal((await d.post("/api/marks", { requestId: "desk-withdraw-2001", submission: rid, action: "withdraw" })).status, 503);
  assert.equal(await readFile(join(d.var, "marks.json"), "utf8"), "{ broken"); assert.equal((await d.files()).length, 1);
});

test("remind: only for a note nobody has read for some minutes, as a note that points to it", async () => {
  const h = await home({ results: "" }), d = await desk(h);
  const r = await d.post("/api/answers", { requestId: "desk-answer-3000001", task: "call-live", text: "选 A" });
  const ask = { requestId: "desk-remind-3000001", noteId: r.json.noteId };
  assert.equal((await d.post("/api/remind", ask)).status, 409, "too early");
  const f = join(h.home, "state", "inbox", `${r.json.noteId}.note`), then = new Date(Date.now() - 7 * 60000).toISOString().slice(0, 19) + "Z";
  await writeFile(f, (await readFile(f, "utf8")).replace(/^at=.*$/m, `at=${then}`));
  const wakes = async () => (await readFile(join(h.home, "state", ".wake-queue"), "utf8")).split("\n").filter(Boolean).length, before = await wakes();
  const sent = await d.post("/api/remind", ask);
  assert.equal(sent.status, 200); assert.equal(await wakes(), before + 1, "a new wake");
  assert.equal((await d.post("/api/remind", ask)).json.outcome, "replay"); assert.equal(await wakes(), before + 1);
  const text = await readFile(join(h.home, "state", "inbox", `${sent.json.noteId}.note`), "utf8");
  assert.match(text, /【Mach】重新通知\n/); assert.match(text, /已等待：7 分钟/);
  const s = await d.snap(), x = s.submissions.find(y => y.noteId === r.json.noteId);
  assert.ok(x.remindedAt); assert.equal(x.remindAfter, 300); assert.equal(s.submissions.length, 1);
  assert.equal((await d.post("/api/remind", { ...ask, requestId: "desk-remind-3000002" })).status, 409, "not again at once");
  await d.say("reply", r.json.noteId, "已记录 task=call-live");
  assert.equal((await d.post("/api/remind", { ...ask, requestId: "desk-remind-3000003" })).status, 409, "read by now");
});

test("settings: another results file and another waiting time; a broken settings file means the defaults", async () => {
  const h = await home({ results: "" }), f = join(h.home, "config-feedback.json"), note = { id: "1798181176-A1b2C3", at: iso(T), request_id: "desk-feedback-0001", announced: true, body: "【Mach】回复待定事项\n事项：lane-x\n决定键：go\n标题：正式版更新\n本人原话：\n选 A\n\n—— 来自本机 Mach" };
  const at = async (settings, line) => {
    await writeFile(f, settings); await mkdir(join(h.home, "data", "elsewhere"), { recursive: true });
    await writeFile(join(h.home, "data", "elsewhere", "r.jsonl"), line);
    return sub(await buildSnapshot(cfgOf(h, { DESK_FEEDBACK: f }), box([note])), 1);
  };
  const line = JSON.stringify({ note: note.id, task: "lane-x", state: "done", text: "已更新", at: iso(T + 60) });
  const x = await at('{"resultsFile":"data/elsewhere/r.jsonl","remindAfterMinutes":{"answer":2}}', line);
  assert.equal(x.result.text, "已更新"); assert.equal(x.remindAfter, 120);
  const y = await at("{", line); assert.equal(y.result, null); assert.equal(y.remindAfter, 300);
  const z = await at('{"resultsFile":"../outside","remindAfterMinutes":{"answer":-1}}', line); assert.equal(z.result, null); assert.equal(z.remindAfter, 300);
});

test("context: the result stands in the record of the task", async () => {
  const n = note(1, ANSWER("lane-x", "go"), T + 10, { reply: reply("已记录 task=lane-x", T + 15) });
  const h = await home({ results: line(n.id, "done", "正式版已更新", T + 60) }), cfg = cfgOf(h);
  const { server } = createServer(cfg, { inbox: { ...box([], [n]) } });
  await new Promise(r => server.listen(0, "127.0.0.1", r)); open.push(server);
  cfg.allowedHosts.add(`127.0.0.1:${server.address().port}`);
  const c = await (await fetch(`http://127.0.0.1:${server.address().port}/api/context?task=lane-x`)).json();
  const e = c.events.find(x => x.kind === "result:done");
  assert.equal(e.text, "处理结果（已完成）：正式版已更新"); assert.equal(e.author, "Firstmate");
});
