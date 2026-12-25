// Offline tests: a sandbox FM_HOME and the stand-in inbox of demo/firstmate. DESK_TEST_FM_ROOT=<a
// Firstmate folder> runs them against the real bin/fm-inbox.sh instead.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readdir, readFile, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseBacklog, holdStatus, decodeHoldReason } from "../lib/backlog.mjs";
import { foldStatus, parseStatusLine } from "../lib/lanes.mjs";
import { redact, clean } from "../lib/privacy.mjs";
import { interpretReply } from "../lib/inbox.mjs";
import { noteKind, buildSnapshot } from "../lib/model.mjs";
import { compileOrg } from "../lib/org.mjs";
import { stripScaffold, briefIntent } from "../lib/context.mjs";
import { createServer, makeConfig } from "../server.mjs";
import { makeHome, backlogText, today, HOLD_LIVE_AT, ORG } from "./fixtures.mjs";

const FM_ROOT = process.env.DESK_TEST_FM_ROOT || fileURLToPath(new URL("../demo/firstmate", import.meta.url));
let home, rules, org, desk, base, csrf, cfg;
const homes = [];

function req(method, path, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + path);
    const r = http.request({ host: "127.0.0.1", port: u.port, path: u.pathname + u.search, method, headers: { host: `127.0.0.1:${cfg.port}`, ...headers } }, res => {
      const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => { const d = Buffer.concat(chunks).toString("utf8"); let j = null; try { j = JSON.parse(d); } catch {} resolve({ status: res.statusCode, headers: res.headers, text: d, json: j }); });
    });
    r.on("error", reject);
    if (body !== undefined) r.write(typeof body === "string" ? body : JSON.stringify(body));
    r.end();
  });
}
const goodHeaders = () => ({ "content-type": "application/json", origin: `http://127.0.0.1:${cfg.port}`, "x-desk-csrf": csrf, cookie: `desk_csrf=${csrf}` });
const post = (path, body) => req("POST", path, { headers: goodHeaders(), body });
const inboxCmd = (...args) => new Promise(res => execFile("/bin/bash", [join(FM_ROOT, "bin", "fm-inbox.sh"), ...args], { env: { FM_HOME: home, HOME: process.env.HOME, PATH: process.env.PATH } }, (e, o, se) => { if (e) console.error("fm-inbox", args[0], "failed:", String(se).slice(0, 300)); res(o); }));
async function notes() { return (await readdir(join(home, "state", "inbox"))).filter(f => f.endsWith(".note")); }
const snap = async () => (await req("GET", "/api/snapshot?fresh=1")).json;
const sandboxCfg = (h, extra = {}) => makeConfig({ DESK_PORT: "0", DESK_FM_HOME: h.home, DESK_FM_ROOT: FM_ROOT, DESK_RULES: h.rules, DESK_ORG: h.org, DESK_UI: "public", DESK_VAR: join(h.home, "mach-var"), DESK_CONVERSATION_MODULE: join(h.home, "conversation.mjs"), DESK_POST_LIMIT: "500", ...extra });

before(async () => {
  const h = await makeHome(); homes.push(h.home);
  ({ home, rules, org } = h);
  cfg = sandboxCfg(h);
  const made = createServer(cfg);
  desk = made.server; csrf = made.csrf;
  await new Promise(r => desk.listen(0, "127.0.0.1", r));
  const port = desk.address().port;
  cfg.port = port; cfg.allowedHosts.add(`127.0.0.1:${port}`); cfg.allowedOrigins.add(`http://127.0.0.1:${port}`);
  base = `http://127.0.0.1:${port}`;
});
after(async () => { desk && desk.close(); for (const h of homes) if (h.includes("desk-home-")) await rm(h, { recursive: true, force: true }); });

// ---------- pure units
test("backlog: annotations, encoded/plain holds, parens in title, done report", () => {
  const t = parseBacklog(backlogText());
  const by = Object.fromEntries(t.map(x => [x.id, x]));
  assert.equal(by["lane-a"].title, "月度小结（含括号 (测试)）");
  assert.equal(by["call-live"].origin, "lane-a");
  assert.equal(by["plain-hold"].holdReason, "原文写的是周末照常开放。");
  assert.equal(by["done-a"].report, "data/done-a/report.md");
  const d = today();
  assert.equal(holdStatus(by["call-live"], d), "live");
  assert.equal(holdStatus(by["call-later"], d), "deferred");
  assert.equal(holdStatus(by["other-hold"], d), "other-hold");
  assert.equal(holdStatus(by["queued-plain"], d), "none");
  assert.equal(decodeHoldReason("fm-hold-v1:!!notbase64"), "fm-hold-v1:!!notbase64");
});

test("lanes: fold by key over the whole log; captain-held records the tracking task", () => {
  const f = foldStatus(["working [at=1]: a", "needs-decision [key=x] [at=2]: q1", "needs-decision [key=y] [at=3]: q2", "resolved [key=x] [at=4]: ok", "working [at=5]: b"]);
  assert.deepEqual(f.open.map(o => o.key), ["y"]);
  const g = foldStatus(["needs-decision [key=k] [at=1]: q", "captain-held [key=k] [at=2]: tracked by ret-plan"]);
  assert.equal(g.open[0].trackedBy, "ret-plan");
  assert.equal(g.lastVerdict.state, "needs-decision");
  assert.equal(parseStatusLine("paused [wait=job] [at=9]: wait").wait, "job");
  assert.equal(parseStatusLine("garbage line"), null);
});

test("privacy: secrets incl. quoted JSON keys and every cookie pair are removed", () => {
  const out = redact("token=abcd1234secret mail a.b@x.com 13812345678 Bearer abcdefghijklmnopqrstu sk-ABCDEFGHIJKLMNOPQRST \u001b[31mred\u001b[0m \u0007bell");
  assert.ok(!/abcd1234secret|a\.b@x\.com|13812345678|abcdefghijklmnopqrstu|sk-ABCDEF|\u001b|\u0007/.test(out), out);
  const j = redact('{"password": "hunter two", "api_key":"AKzz9988", "user":"ok"}');
  assert.ok(!/hunter two|AKzz9988/.test(j), j); assert.match(j, /"user":"ok"/);
  const c = redact("Cookie: sid=s3cr3tvalue; theme=dark; csrftoken=zzz999\nnext line stays");
  assert.ok(!/s3cr3tvalue|zzz999|theme=dark/.test(c), c); assert.match(c, /next line stays/);
  assert.ok(!/abc123xyz/.test(redact("set-cookie: session_id=abc123xyz; Path=/")));
  assert.equal(clean("a\u202eb"), "ab");
});

test("reply and note parsing: Mach notes resolve, any other text does not", () => {
  assert.deepEqual(interpretReply("接单 task=weekly-x"), { kind: "accepted", taskId: "weekly-x" });
  assert.equal(interpretReply("拒绝：重复了").kind, "refused");
  assert.equal(noteKind("【Mach】回复待定事项\n事项：call-live\n标题：x").kind, "answer");
  assert.equal(noteKind("【别的】新任务\n标题：旧的"), null);
  assert.equal(noteKind("【Mach】新任务\n标题：新的\n部门：产品部（product）").department, "product");
  assert.equal(noteKind("【Mach】请核实是否已失效\n事项：a-b").target, "a-b");
  assert.equal(noteKind("随便一条 note"), null);
});

test("org: relations never form a cycle", () => {
  const cyc = compileOrg({ ...ORG, relations: [{ parent: "a", child: "b" }, { parent: "b", child: "a" }] }).relate([{ id: "a" }, { id: "b" }]);
  assert.ok(!(cyc.parent.has("a") && cyc.parent.has("b")), "cycles are broken");
});

test("context: brief intent without scaffolding", () => {
  const b = "# Task\n## Captain's intent\n做 A\n\n## Firstmate spec\n脚本一律先用写文件工具落成文件，再用一条单一用途命令执行，禁止 heredoc、内联多行脚本、串接多用途。做 B\n";
  assert.equal(briefIntent(b), "做 A");
  assert.equal(stripScaffold("脚本先用写文件工具落成文件，再单一用途命令执行。禁止内联脚本、串接多用途。补充 C"), "补充 C");
});

// ---------- HTTP security
test("http: host, origin, csrf, content type and method are enforced", async () => {
  assert.equal((await req("GET", "/api/snapshot", { headers: { host: "evil.example" } })).status, 421);
  const g = await req("GET", "/");
  assert.equal(g.status, 200);
  assert.match(g.headers["content-security-policy"], /script-src 'self'/);
  assert.equal(g.headers["x-frame-options"], "DENY");
  assert.match(String(g.headers["set-cookie"]), /SameSite=Strict/);
  assert.match(g.text, /Mach/);
  assert.equal((await req("POST", "/api/tasks", { headers: { "content-type": "application/json" }, body: {} })).status, 403);
  assert.equal((await req("POST", "/api/tasks", { headers: { ...goodHeaders(), origin: "http://evil.example" }, body: {} })).status, 403);
  assert.equal((await req("POST", "/api/tasks", { headers: { ...goodHeaders(), "x-desk-csrf": "0".repeat(64) }, body: {} })).status, 403);
  assert.equal((await req("POST", "/api/tasks", { headers: { ...goodHeaders(), "sec-fetch-site": "cross-site" }, body: {} })).status, 403);
  assert.equal((await req("POST", "/api/tasks", { headers: { ...goodHeaders(), "content-type": "text/plain" }, body: "x" })).status, 415);
  assert.equal((await req("PUT", "/api/tasks", { headers: goodHeaders(), body: {} })).status, 405);
  assert.equal((await req("GET", "/api/report?task=../../etc/passwd")).status, 400);
  for (const p of ["/../server.mjs", "/.hidden", "/%2e%2e/server.mjs", "/server.mjs", "/app.js/..%2f..%2fserver.mjs"]) assert.equal((await req("GET", p)).status, 404, p);
  assert.equal((await req("GET", "/app.js")).status, 200);
  assert.equal((await notes().catch(() => [])).length, 0, "refused requests wrote nothing");
});

test("http: input validation refuses bad fields without writing", async () => {
  const rid = "desk-validation-0001";
  assert.equal((await post("/api/tasks", { requestId: rid, title: "x", engine: "auto" })).status, 422);
  assert.equal((await post("/api/tasks", { requestId: rid, title: "正常标题", engine: "rm -rf" })).status, 422);
  assert.equal((await post("/api/tasks", { requestId: rid, title: "正常标题", department: "finance" })).status, 422);
  assert.equal((await post("/api/tasks", { requestId: "../../x", title: "正常标题" })).status, 422);
  assert.equal((await post("/api/tasks", { requestId: rid, title: "a".repeat(81) })).status, 422);
  assert.equal((await post("/api/tasks", { requestId: rid, title: "正常标题", detail: 5 })).status, 422);
  assert.equal((await req("POST", "/api/tasks", { headers: goodHeaders(), body: "x".repeat(40000) })).status, 413);
  assert.equal((await notes().catch(() => [])).length, 0);
});

// ---------- snapshot
test("snapshot: one card per event, old system hidden, labels, org fields, complete alert", async () => {
  const s = await snap();
  const ids = (k) => s[k].map(c => c.id);
  assert.ok(ids("mine").includes("call-live"));
  assert.ok(ids("mine").includes("call-noevidence"), "missing evidence -> stays live");
  assert.ok(ids("history").includes("lane-held") && ids("history").includes("call-old") && ids("history").includes("plain-hold"));
  assert.ok(ids("stale").includes("call-moot"), "evidence file -> stale");
  assert.ok(ids("deferred").includes("call-later"));
  // excluded old-system items never appear or count
  for (const k of ["mine", "history", "stale", "progress", "done", "answered"]) assert.ok(!s[k].some(c => /^pc-/.test(c.id)), k);
  assert.equal(s.counts.excluded, 2);
  // ret-plan / ret-root: captain-held tracked-by -> exactly one answerable card
  assert.equal(s.mine.filter(c => c.id === "ret-plan" || c.id === "ret-root").length, 1);
  const rp = s.mine.find(c => c.id === "ret-plan");
  assert.deepEqual(rp.related.map(r => r.task), ["ret-root"]);
  assert.equal(rp.parentTaskId, "ret-root");
  assert.ok(!s.mine.some(c => c.key === "lane:ret-root:calls"));
  assert.equal(s.progress.find(c => c.id === "ret-root").lane.label, "等你定（已登记为待定事项）");
  // whole log folded: an early key 500 lines back is still open
  assert.ok(s.mine.some(c => c.key === "lane:lane-a:early"));
  assert.ok(s.mine.some(c => c.key === "lane:lane-a:window"));
  assert.ok(!s.mine.some(c => c.key === "lane:lane-a:infra"), "blocked is internal");
  // labels
  assert.equal(s.progress.find(c => c.id === "lane-b").lane.label, "已答复，等工人继续");
  const c = s.progress.find(x => x.id === "lane-c");
  assert.equal(c.lane.engine, "Codex"); assert.match(c.lane.label, /首条进度/);
  // org fields on every card
  const lane = s.progress.find(x => x.id === "lane-a");
  assert.equal(lane.department, "dataops"); assert.equal(lane.departmentName, "数据与运营部"); assert.ok(lane.assignmentBasis);
  assert.equal(s.progress.find(x => x.id === "lane-b").department, "product", "title decides, not repo: demo-site");
  assert.equal(s.progress.find(x => x.id === "weekly-qa-x").parentTaskId, "weekly-data-x");
  assert.deepEqual(s.progress.find(x => x.id === "weekly-data-x").children.map(k => k.id), ["weekly-qa-x"]);
  assert.ok(s.progress.find(x => x.id === "weekly-data-x").relatedTaskIds.includes("weekly-qa-x"));
  assert.equal(s.mine.find(x => x.id === "call-live").parentTaskId, "lane-a");
  for (const k of ["mine", "progress", "history", "done"]) for (const x of s[k]) {
    assert.ok(["ceo", "product", "dataops", "quality", "personal"].includes(x.department), `${k}:${x.id}`);
    assert.ok(Array.isArray(x.relatedTaskIds)); assert.ok("parentTaskId" in x); assert.equal(typeof x.assignmentBasis, "string");
    assert.ok(!("repo" in x), "no host repo on cards");
  }
  assert.equal(s.org.departments.length, 5);
  // privacy and text-only
  assert.ok(!/\u001b/.test(lane.lane.text));
  assert.ok(!JSON.stringify(s).includes("should-not-leak"));
  const live = s.mine.find(x => x.id === "call-live");
  assert.ok(live.reason.includes("<script>")); assert.ok(!live.reason.includes("abcd1234secret"));
  // alert
  assert.equal(s.alert.complete, true); assert.deepEqual(s.alert.degraded, []);
  assert.equal(s.alert.count, s.mine.length);
  assert.ok(!s.alert.items.some(i => ["lane-held", "plain-hold", "call-old", "call-moot", "call-later", "old-auth", "old-thing"].includes(i.id)));
  const al = (await req("GET", "/api/alerts")).json;
  assert.equal(al.count, s.alert.count);
});

test("alert: an unreadable lane file or inbox makes the count unknown, with the reason", async () => {
  const h = await makeHome({ badLane: true }); homes.push(h.home);
  const { snapshot } = createServer(sandboxCfg(h));
  const s = await snapshot(true);
  assert.equal(s.alert.complete, false); assert.equal(s.alert.count, null);
  assert.ok(s.alert.degraded.some(d => d.startsWith("lanes:zz-bad.status")), s.alert.degraded.join());
  const h2 = await makeHome(); homes.push(h2.home);
  const broken = { receipts: async () => { throw new Error("inbox down"); }, ready: async () => ({}) };
  const s2 = await buildSnapshot(sandboxCfg(h2), broken);
  assert.equal(s2.alert.count, null); assert.ok(s2.alert.degraded.includes("inbox"));
  const s3 = await buildSnapshot({ ...sandboxCfg(h2), orgPath: join(h2.home, "nope.json") }, { receipts: async () => ({}), ready: async () => ({}) });
  assert.equal(s3.alert.count, null); assert.ok(s3.alert.degraded.includes("org"));
});

test("alert: only this round's delivered answers suppress; reconcile, unannounced and older answers do not", async () => {
  const h = await makeHome(); homes.push(h.home);
  const note = (id, rid, body, at, extra = {}) => ({ id, request_id: rid, body, at, announced: true, ...extra });
  const before = new Date(Date.parse(HOLD_LIVE_AT) - 3600e3).toISOString().slice(0, 19) + "Z";
  const after_ = new Date(Date.parse(HOLD_LIVE_AT) + 60e3).toISOString().slice(0, 19) + "Z";
  const fake = (pending) => ({ receipts: async () => ({ pending, handled: [] }), ready: async () => ({ can_receive: true }) });
  const ans = "【Mach】回复待定事项\n事项：call-live\n标题：x\n本人原话：\nA";
  let s = await buildSnapshot(sandboxCfg(h), fake([note("1797850000-aaa", "desk-old-answer-01", ans, before)]));
  assert.ok(s.alert.items.some(i => i.id === "call-live"), "answer written before the call was set does not count");
  s = await buildSnapshot(sandboxCfg(h), fake([note("1797850001-bbb", "desk-unannounced-01", ans, after_, { announced: false })]));
  const it = s.alert.items.find(i => i.id === "call-live");
  assert.ok(it && it.pendingDelivery, "saved but not delivered: still alerts, flagged");
  s = await buildSnapshot(sandboxCfg(h), fake([note("1797850002-ccc", "desk-recon-x-01", "【Mach】请核实是否已失效\n事项：call-live", after_)]));
  assert.ok(s.alert.items.some(i => i.id === "call-live"), "a reconcile request is not an answer");
  s = await buildSnapshot(sandboxCfg(h), fake([note("1797850003-ddd", "desk-answer-y-01", ans, after_)]));
  assert.ok(!s.alert.items.some(i => i.id === "call-live"), "an answer written after the call counts");
  assert.ok(s.answered.some(c => c.id === "call-live")); assert.equal(s.counts.answered, 1);
});

// ---------- intake flow (fm-inbox.sh against the sandbox)
test("intake: new task with department is saved once, announced, replays, binds only to a real task", async () => {
  const rid = "desk-0000aaaa-1111-4bbb-8ccc-000000000001";
  const r1 = await post("/api/tasks", { requestId: rid, title: "整理月度小结", detail: "说明\u001b[2J 清屏", engine: "codex", department: "dataops" });
  assert.equal(r1.status, 200); assert.equal(r1.json.saved, true); assert.equal(r1.json.announced, true); assert.equal(r1.json.outcome, "created");
  assert.equal(r1.json.department, "dataops");
  const r2 = await post("/api/tasks", { requestId: rid, title: "整理月度小结", detail: "说明\u001b[2J 清屏", engine: "codex", department: "dataops" });
  assert.equal(r2.json.outcome, "replay"); assert.equal(r2.json.noteId, r1.json.noteId);
  assert.equal((await post("/api/tasks", { requestId: rid, title: "整理月度小结", detail: "说明", engine: "codex", department: "dataops" })).status, 409, "same id, different content");
  const files = [];
  for (const f of await notes()) if ((await readFile(join(home, "state", "inbox", f), "utf8")).includes(`request_id=${rid}`)) files.push(f);
  assert.equal(files.length, 1, "one note for one request id");
  const body = await readFile(join(home, "state", "inbox", files[0]), "utf8");
  assert.match(body, /【Mach】新任务/); assert.match(body, /执行方式：Codex/); assert.match(body, /部门：数据与运营部（dataops）/);
  assert.ok(!body.includes("\u001b"));
  const wake = await readFile(join(home, "state", ".wake-queue"), "utf8");
  assert.equal(wake.split("\n").filter(l => l.includes(r1.json.noteId)).length, 1, "exactly one wake");
  let s = await snap();
  let card = s.progress.find(c => c.key === `desk:${rid}`);
  assert.ok(card); assert.match(card.label, /等待处理/); assert.equal(card.department, "dataops");
  assert.ok(!/已接单|已派出/.test(card.label));
  await inboxCmd("reply", r1.json.noteId, "接单 task=no-such-task");
  s = await snap();
  assert.match(s.progress.find(c => c.key === `desk:${rid}`).label, /查不到/, "unverified binding is not shown as dispatched");
});

test("intake: a reply binds the submission to an existing task card, with a link", async () => {
  const rid = "desk-0000aaaa-1111-4bbb-8ccc-000000000002";
  const r = await post("/api/tasks", { requestId: rid, title: "第二个任务", engine: "auto" });
  await inboxCmd("reply", r.json.noteId, "接单 task=lane-a");
  const s = await snap();
  assert.ok(!s.progress.find(c => c.key === `desk:${rid}`), "no duplicate card once bound");
  const lane = s.progress.find(c => c.id === "lane-a");
  assert.equal(lane.fromDesk, rid); assert.equal(lane.steps[0].step, "网页提交");
  const sub = s.submissions.find(x => x.requestId === rid);
  assert.equal(sub.state, "accepted"); assert.equal(sub.boundTask, "lane-a"); assert.deepEqual(sub.links, { task: "lane-a" });
  assert.equal(sub.department, "dataops");
});

test("answers: worker decision and live hold; answered items leave mine once delivered", async () => {
  assert.equal((await post("/api/answers", { requestId: "desk-lane-answer-01", task: "lane-a", decisionKey: "infra", text: "x" })).status, 409);
  assert.equal((await post("/api/answers", { requestId: "desk-lane-answer-03", task: "ret-root", decisionKey: "calls", text: "x" })).status, 409, "tracked key is answered on the hold card");
  assert.equal((await post("/api/answers", { requestId: "desk-answer-0000001", task: "queued-plain", text: "A" })).status, 409);
  assert.equal((await post("/api/answers", { requestId: "desk-answer-0000002", task: "call-later", text: "A" })).status, 409);
  assert.equal((await post("/api/answers", { requestId: "desk-answer-0000009", task: "old-auth", text: "A" })).status, 409, "old-system item cannot be answered here");
  const w = await post("/api/answers", { requestId: "desk-lane-answer-02", task: "lane-a", decisionKey: "window", text: "按缺口标窗口" });
  assert.equal(w.status, 200);
  assert.match(await readFile(join(home, "state", "inbox", `${w.json.noteId}.note`), "utf8"), /决定键：window/);
  const r = await post("/api/answers", { requestId: "desk-answer-0000003", task: "call-live", text: "选 A" });
  assert.equal(r.status, 200);
  const body = await readFile(join(home, "state", "inbox", `${r.json.noteId}.note`), "utf8");
  assert.match(body, /事项：call-live/); assert.match(body, /本人原话：\n选 A/);
  await inboxCmd("reply", r.json.noteId, "已记录 task=call-live");
  const s = await snap();
  assert.ok(!s.mine.some(c => c.id === "call-live")); assert.ok(!s.mine.some(c => c.key === "lane:lane-a:window"));
  assert.equal(s.answered.find(c => c.id === "call-live").answers[0].state, "recorded");
  assert.ok(!s.alert.items.some(i => i.id === "call-live" || i.key === "lane:lane-a:window"));
});

test("reconcile: only for an evidenced stale call; it is not an answer", async () => {
  assert.equal((await post("/api/reconcile", { requestId: "desk-recon-0000001", task: "call-noevidence" })).status, 409);
  const r = await post("/api/reconcile", { requestId: "desk-recon-0000002", task: "call-moot" });
  assert.equal(r.status, 200);
  assert.match(await readFile(join(home, "state", "inbox", `${r.json.noteId}.note`), "utf8"), /本人没有作答，这不是答复/);
});

// ---------- context, report, artifacts
test("report: registered tasks only, privacy filtered, confined to data/", async () => {
  const r = await req("GET", "/api/report?task=done-a");
  assert.equal(r.status, 200); assert.ok(!r.json.text.includes("someone@example.com"));
  assert.equal((await req("GET", "/api/report?task=unregistered")).status, 404, "a report folder alone is not enough");
  assert.equal((await req("GET", "/api/report?task=arch-a")).status, 200, "archived task");
  assert.equal((await req("GET", "/api/report?task=lane-c")).status, 404);
});

test("context: intent, supplements, events, links, artifacts whitelist; unknown/old-system refused", async () => {
  const r = await req("GET", "/api/context?task=ret-plan");
  assert.equal(r.status, 200);
  const c = r.json;
  assert.equal(c.sourceTask, "ret-root");
  assert.equal(c.intent, "查清备份定时为什么中断，看下游影响");
  assert.equal(c.department, "dataops"); assert.equal(c.parentTaskId, "ret-root");
  assert.ok(c.events.some(e => e.kind === "status:captain-held"));
  assert.ok(c.events.every(e => typeof e.at === "string" && typeof e.text === "string" && typeof e.author === "string"));
  const a = (await req("GET", "/api/context?task=lane-a")).json;
  const sup = a.events.find(e => e.kind === "supplement");
  assert.equal(sup.text, "补充：数据段只写已核实数字。"); assert.equal(sup.at, "2026-12-21T10:00:00Z");
  assert.ok(a.events.some(e => e.author === "本人" && /submission/.test(e.kind)), "page submissions appear as events");
  const live = (await req("GET", "/api/context?task=call-live")).json;
  assert.deepEqual(live.links.map(l => l.url), ["https://docs.example.com/doc/abc"]);
  const d = (await req("GET", "/api/context?task=done-a")).json;
  assert.equal(d.reportAvailable, true);
  const titles = d.artifacts.map(x => x.title).sort();
  assert.deepEqual(titles, ["chart.png", "page.html", "report.md", "sub/data.csv"]);
  assert.ok(d.links.some(l => l.url === "https://example.org/result"));
  for (const t of ["nope", "old-thing", "old-auth"]) assert.equal((await req("GET", `/api/context?task=${t}`)).status, 404, t);
  assert.equal((await req("GET", "/api/context?task=arch-a")).json.state, "archived");
  const html = await req("GET", "/api/artifact?task=done-a&file=page.html");
  assert.equal(html.status, 200); assert.match(html.headers["content-disposition"], /^attachment/);
  assert.match(html.headers["content-security-policy"], /sandbox/); assert.equal(html.headers["content-type"], "application/octet-stream");
  const csv = await req("GET", "/api/artifact?task=done-a&file=sub%2Fdata.csv");
  assert.equal(csv.status, 200); assert.match(csv.headers["content-type"], /^text\/plain/); assert.ok(!csv.text.includes("hunter22"));
  assert.match((await req("GET", "/api/artifact?task=done-a&file=chart.png")).headers["content-disposition"], /^inline/);
  for (const f of ["brief.md", "secret.env", "logs/run.log", "transcript.md", "../ret-root/brief.md", "/etc/passwd", "..%2F..%2Fbacklog.md"])
    assert.equal((await req("GET", `/api/artifact?task=done-a&file=${encodeURIComponent(f)}`)).status, 404, f);
  assert.equal((await req("GET", "/api/artifact?task=unregistered&file=report.md")).status, 404);
});

test("static: only a known ui directory is served", async () => {
  const h = await makeHome(); homes.push(h.home);
  const c2 = sandboxCfg(h);
  assert.equal(c2.ui, "public"); assert.match(c2.uiDir, /public$/);
  assert.equal(sandboxCfg(h, { DESK_UI: "../etc" }).ui !== "../etc", true);
});
