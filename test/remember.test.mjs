// Offline: the optional rememberActive hook and the per-task submission/reply events.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";
import { execFile } from "node:child_process";
import { startRememberActive, submissionText, createServer, makeConfig } from "../server.mjs";
import { makeHome } from "./fixtures.mjs";

const FM_ROOT = process.env.DESK_TEST_FM_ROOT || fileURLToPath(new URL("../demo/firstmate", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const cleanup = [];
after(async () => { for (const f of cleanup) await f(); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

test("rememberActive: skipped when absent, called at start, never overlapping, errors logged without content", async () => {
  const h = await makeHome(); cleanup.push(() => rm(h.home, { recursive: true, force: true }));
  const mod = join(h.home, "conversation.mjs");
  const logs = [];
  const cfg = { fmHome: h.home, conversationModule: mod };
  const absent = startRememberActive(cfg, { intervalMs: 60000, log: m => logs.push(m) });
  await sleep(50); await absent.tick(); absent.stop();
  assert.deepEqual(logs, [], "missing module is silently skipped");
  const marks = join(h.home, "marks.txt");
  await writeFile(mod, `import { appendFile } from "node:fs/promises";
export async function rememberActive({ home, appDir }) { await appendFile(${JSON.stringify(marks)}, home + "|" + (appDir === ${JSON.stringify(ROOT)}) + "\\n"); await new Promise(r => setTimeout(r, 150)); }
export async function readConversation() { return {}; }
`);
  const r = startRememberActive(cfg, { intervalMs: 60000, log: m => logs.push(m) });
  await sleep(30);
  await Promise.all([r.tick(), r.tick(), r.tick()]); // overlapping calls collapse into the running one
  await sleep(200); r.stop();
  const lines = (await readFile(marks, "utf8")).trim().split("\n");
  assert.equal(lines.length, 1, lines.join(";"));
  assert.equal(lines[0], `${h.home}|true`);
  const bad = join(h.home, "bad.mjs");
  await writeFile(bad, `export async function rememberActive() { throw new Error("secret body text token=abc"); }\n`);
  const r2 = startRememberActive({ fmHome: h.home, conversationModule: bad }, { intervalMs: 60000, log: m => logs.push(m) });
  await sleep(50); r2.stop();
  assert.equal(logs.length, 1); assert.doesNotMatch(logs[0], /secret|token/);
});

test("context events: a task message shows the user's words, its receipt state and the real reply", async () => {
  const h = await makeHome(); cleanup.push(() => rm(h.home, { recursive: true, force: true }));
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
  const m = await req("POST", "/api/messages", { requestId: "desk-remember-msg-01", task: "lane-a", text: "第二段先别动" });
  assert.equal(m.status, 200);
  let c = (await req("GET", "/api/context?task=lane-a")).json;
  let ev = c.events.find(e => e.kind === "submission:message");
  assert.equal(ev.author, "本人"); assert.match(ev.text, /第二段先别动/); assert.equal(ev.receipt.state, "queued"); assert.equal(ev.receipt.noteId, m.json.noteId);
  assert.ok(!c.events.some(e => e.kind === "reply"));
  await new Promise(res => execFile("/bin/bash", [join(FM_ROOT, "bin", "fm-inbox.sh"), "reply", m.json.noteId, "已记录 task=lane-a"], { env: { FM_HOME: h.home, HOME: process.env.HOME, PATH: process.env.PATH } }, () => res()));
  await sleep(3100); // past the 3 s snapshot cache
  c = (await req("GET", "/api/context?task=lane-a")).json;
  ev = c.events.find(e => e.kind === "submission:message");
  assert.equal(ev.receipt.state, "recorded");
  const rep = c.events.find(e => e.kind === "reply");
  assert.equal(rep.author, "Firstmate"); assert.equal(rep.text, "已记录 task=lane-a"); assert.ok(rep.at);
  assert.match(submissionText({ kind: "new-task", title: "标题A", label: "x", body: "【Mach】新任务\n标题：标题A\n说明：\n细节B\n\n—— 来自" }), /标题A\n细节B/);
  assert.match(submissionText({ kind: "answer", label: "x", body: "【Mach】回复待定事项\n本人原话：\n旧答复\n\n—— 来自" }), /旧答复/);
});
