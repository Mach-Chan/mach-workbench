// Regression tests:
// cross-task leakage through replies, request-id replay with different content,
// silent loss of a tracked-by link, and escaped-quote redaction. Sandbox home only.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readdir, readFile, writeFile, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { redact } from "../lib/privacy.mjs";
import { noteSemantics, sameRequest } from "../lib/model.mjs";
import { createServer, makeConfig } from "../server.mjs";
import { makeHome } from "./fixtures.mjs";

const FM_ROOT = process.env.DESK_TEST_FM_ROOT || fileURLToPath(new URL("../demo/firstmate", import.meta.url));
const cleanup = [];
after(async () => { for (const f of cleanup) await f(); });

async function boot(opts = {}) {
  const h = await makeHome(opts);
  cleanup.push(() => rm(h.home, { recursive: true, force: true }));
  const cfg = makeConfig({ DESK_PORT: "0", DESK_FM_HOME: h.home, DESK_FM_ROOT: FM_ROOT, DESK_RULES: h.rules, DESK_ORG: h.org, DESK_UI: "public",
    DESK_VAR: join(h.home, "mach-var"), DESK_CONVERSATION_MODULE: join(h.home, "none.mjs") });
  const { server, csrf } = createServer(cfg);
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  cleanup.push(async () => server.close());
  const port = server.address().port;
  cfg.allowedHosts.add(`127.0.0.1:${port}`); cfg.allowedOrigins.add(`http://127.0.0.1:${port}`);
  const req = (method, path, body) => new Promise((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port, path, method, headers: { host: `127.0.0.1:${port}`, "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "x-desk-csrf": csrf, cookie: `desk_csrf=${csrf}` } }, res => {
      let d = ""; res.on("data", c => d += c); res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(d) }));
    });
    r.on("error", reject); if (body) r.write(JSON.stringify(body)); r.end();
  });
  const reply = (noteId, text) => new Promise(res => execFile("/bin/bash", [join(FM_ROOT, "bin", "fm-inbox.sh"), "reply", noteId, text], { env: { FM_HOME: h.home, HOME: process.env.HOME, PATH: process.env.PATH } }, () => res()));
  const notes = async () => (await readdir(join(h.home, "state", "inbox")).catch(() => [])).filter(f => f.endsWith(".note"));
  const snap = async () => (await req("GET", "/api/snapshot?fresh=1")).json;
  const ctx = async t => { await snap(); return (await req("GET", `/api/context?task=${t}`)).json; };
  return { h, req, reply, notes, snap, ctx };
}

test("1. a reply naming another task never moves a message, answer or its reply into that task", async () => {
  const s = await boot();
  const m = await s.req("POST", "/api/messages", { requestId: "desk-qa-marker-msg-01", task: "lane-a", text: "MarkerQA 只给 lane-a" });
  assert.equal(m.status, 200);
  const has = c => JSON.stringify(c).includes("MarkerQA");
  assert.equal(has(await s.ctx("lane-a")), true); assert.equal(has(await s.ctx("lane-b")), false);
  await s.reply(m.json.noteId, "已记录 task=lane-b 另附 MarkerReply");
  const a = await s.ctx("lane-a"), b = await s.ctx("lane-b");
  assert.equal(has(b), false, "message body stays out of lane-b"); assert.ok(!JSON.stringify(b).includes("MarkerReply"), "reply stays out of lane-b");
  assert.equal(has(a), true);
  const ev = a.events.find(e => e.kind === "submission:message");
  assert.equal(ev.receipt.state, "reply-mismatch"); assert.match(ev.receipt.label, /不符/);
  const sub = (await s.snap()).submissions.find(x => x.requestId === "desk-qa-marker-msg-01");
  assert.equal(sub.boundTask, null); assert.equal(sub.target, "lane-a"); assert.equal(sub.links, null);
  const laneB = (await s.snap()).progress.find(c => c.id === "lane-b");
  assert.equal(laneB.fromDesk, null, "lane-b progress is not taken over");
  // an answer whose reply names another task is not taken as recorded: the item still alerts
  const an = await s.req("POST", "/api/answers", { requestId: "desk-qa-marker-ans-01", task: "call-live", text: "选 A" });
  assert.equal(an.status, 200);
  await s.reply(an.json.noteId, "已记录 task=lane-b");
  const sn = await s.snap();
  assert.ok(sn.mine.some(c => c.id === "call-live"), "mismatched record does not clear the call");
  assert.equal(sn.submissions.find(x => x.requestId === "desk-qa-marker-ans-01").state, "reply-mismatch");
  // a new task may still be bound by an acceptance
  const t = await s.req("POST", "/api/tasks", { requestId: "desk-qa-marker-task-01", title: "新任务绑定" });
  await s.reply(t.json.noteId, "接单 task=lane-b");
  assert.equal((await s.snap()).progress.find(c => c.id === "lane-b").fromDesk, "desk-qa-marker-task-01");
});

test("2. a reused request id is replayed only for the same request; anything else is a conflict and nothing is delivered", async () => {
  const s = await boot();
  const r1 = await s.req("POST", "/api/messages", { requestId: "desk-qa-replay-0001", task: "lane-a", text: "同一条" });
  assert.equal(r1.status, 200); assert.equal(r1.json.outcome, "created");
  const same = await s.req("POST", "/api/messages", { requestId: "desk-qa-replay-0001", task: "lane-a", text: "同一条" });
  assert.equal(same.status, 200); assert.equal(same.json.outcome, "replay"); assert.equal(same.json.noteId, r1.json.noteId);
  const before = (await s.notes()).length;
  for (const [path, body] of [
    ["/api/messages", { requestId: "desk-qa-replay-0001", task: "lane-b", text: "同一条" }],
    ["/api/messages", { requestId: "desk-qa-replay-0001", task: "lane-a", text: "换了内容" }],
    ["/api/answers", { requestId: "desk-qa-replay-0001", task: "lane-a", decisionKey: "early", text: "同一条" }],
    ["/api/tasks", { requestId: "desk-qa-replay-0001", title: "同一条" }],
    ["/api/reconcile", { requestId: "desk-qa-replay-0001", task: "call-moot" }],
  ]) {
    const r = await s.req("POST", path, body);
    assert.equal(r.status, 409, `${path} ${JSON.stringify(body)}`); assert.equal(r.json.ok, false); assert.equal(r.json.retry, "new-request");
  }
  assert.equal((await s.notes()).length, before, "no note written by a conflicting reuse");
  // a successful answer retried verbatim returns its receipt, not "no longer waiting"
  const a1 = await s.req("POST", "/api/answers", { requestId: "desk-qa-replay-ans-01", task: "lane-a", decisionKey: "early", text: "按 A" });
  assert.equal(a1.status, 200);
  const a2 = await s.req("POST", "/api/answers", { requestId: "desk-qa-replay-ans-01", task: "lane-a", decisionKey: "early", text: "按 A" });
  assert.equal(a2.status, 200); assert.equal(a2.json.outcome, "replay"); assert.equal(a2.json.noteId, a1.json.noteId);
  const a3 = await s.req("POST", "/api/answers", { requestId: "desk-qa-replay-ans-01", task: "lane-a", decisionKey: "window", text: "按 A" });
  assert.equal(a3.status, 409, "different decision key");
  // new task: different engine or department under the same id is a different request
  const t1 = await s.req("POST", "/api/tasks", { requestId: "desk-qa-replay-task-1", title: "建任务", engine: "codex", department: "product" });
  assert.equal(t1.status, 200);
  assert.equal((await s.req("POST", "/api/tasks", { requestId: "desk-qa-replay-task-1", title: "建任务", engine: "codex", department: "product" })).json.outcome, "replay");
  assert.equal((await s.req("POST", "/api/tasks", { requestId: "desk-qa-replay-task-1", title: "建任务", engine: "claude", department: "product" })).status, 409);
  assert.equal((await s.req("POST", "/api/tasks", { requestId: "desk-qa-replay-task-1", title: "建任务", engine: "codex", department: "quality" })).status, 409);
  // historical-format notes compare by meaning too
  const stored = "【Mach】回复待定事项\n事项：call-live\n标题：x\n本人原话：\n选 B\n\n—— 来自本机 Mach";
  assert.ok(sameRequest(noteSemantics(stored), { kind: "answer", target: "call-live", hasKey: false, decisionKey: "", words: "选  B" }));
  assert.ok(!sameRequest(noteSemantics(stored), { kind: "answer", target: "call-live", hasKey: false, decisionKey: "", words: "选 C" }));
});

test("3. a tracked-by link to nowhere keeps the question and makes the alert incomplete; proven destinations hide it", async () => {
  const s = await boot();
  const status = join(s.h.home, "state", "ret-root.status");
  const base = "working [at=1797849000]: 核查\nneeds-decision [key=calls] [at=1797849100]: 分批补还是一次补？\n";
  await writeFile(status, base + "captain-held [key=calls] [at=1797849150]: tracked by missing-qa\n");
  let sn = await s.snap();
  assert.equal(sn.alert.complete, false); assert.equal(sn.alert.count, null);
  assert.ok(sn.alert.degraded.includes("lanes:ret-root:calls:tracked-by-missing:missing-qa"), sn.alert.degraded.join());
  const kept = sn.mine.find(c => c.key === "lane:ret-root:calls");
  assert.ok(kept, "question kept"); assert.equal(kept.trackedByMissing, "missing-qa");
  for (const [dest, why] of [["done-a", "done"], ["arch-a", "archived"], ["queued-plain", "hold cleared"], ["old-thing", "old system"], ["call-old", "history hold"]]) {
    await writeFile(status, base + `captain-held [key=calls] [at=1797849150]: tracked by ${dest}\n`);
    sn = await s.snap();
    assert.equal(sn.alert.complete, true, `${why}: ${sn.alert.degraded.join()}`);
    assert.ok(!sn.mine.some(c => c.key === "lane:ret-root:calls"), why);
  }
  // a broken archive file degrades too (it decides whether a destination is proven)
  await rm(join(s.h.home, "data", "done-archive.md"));
  await (await import("node:fs/promises")).mkdir(join(s.h.home, "data", "done-archive.md"));
  sn = await s.snap();
  assert.equal(sn.alert.count, null); assert.ok(sn.alert.degraded.includes("archive"));
});

test("rate limit: the default 20 POSTs a minute still applies", async () => {
  const s = await boot();
  const codes = [];
  for (let i = 0; i < 21; i++) codes.push((await s.req("POST", "/api/tasks", { requestId: "bad id" })).status);
  assert.deepEqual(codes.slice(0, 20).filter(c => c === 429), []); assert.equal(codes[20], 429);
});

test("4. redaction masks whole values with escaped quotes, backslashes, truncation and nested JSON", () => {
  const cases = [
    JSON.stringify({ password: 'abc"MarkerQA' }),
    JSON.stringify({ token: 'a\\b"c MarkerB tail' }),
    '{"password":"abc MarkerC',
    JSON.stringify({ cookie: 'sid=1; x="MarkerD"; y=2' }),
    JSON.stringify({ payload: JSON.stringify({ api_key: 'q"MarkerE' }) }),
    "password='it\\'s MarkerF'",
    "Set-Cookie: session=\"abc\\\"MarkerG\"; Path=/",
  ];
  for (const c of cases) assert.ok(!/Marker/.test(redact(c)), `${c} -> ${redact(c)}`);
  const ok = redact(JSON.stringify({ user: "visible", password: "x" }));
  assert.match(ok, /"user":"visible"/);
});
