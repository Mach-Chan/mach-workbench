// Offline tests for the editable org chart, task messages and the conversation endpoint.
// Sandbox home only (stand-in or real bin/fm-inbox.sh pointed at it); never the real home or real cards.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile, writeFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateDepartments, defaultState } from "../lib/orgstate.mjs";
import { createServer, makeConfig } from "../server.mjs";
import { makeHome, ORG } from "./fixtures.mjs";

const FM_ROOT = process.env.DESK_TEST_FM_ROOT || fileURLToPath(new URL("../demo/firstmate", import.meta.url));
const ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const servers = [];
let h, cfg, csrf, base;

async function boot(extra = {}) {
  const c = makeConfig({ DESK_PORT: "0", DESK_FM_HOME: h.home, DESK_FM_ROOT: FM_ROOT, DESK_RULES: h.rules, DESK_ORG: h.org, DESK_UI: "public",
    DESK_VAR: join(h.home, "mach-var"), DESK_CONVERSATION_MODULE: join(h.home, "conversation.mjs"), ...extra });
  const made = createServer(c);
  await new Promise(r => made.server.listen(0, "127.0.0.1", r));
  const port = made.server.address().port;
  c.port = port; c.allowedHosts.add(`127.0.0.1:${port}`); c.allowedOrigins.add(`http://127.0.0.1:${port}`);
  servers.push(made.server);
  return { c, csrf: made.csrf, base: `http://127.0.0.1:${port}` };
}
function req(method, path, { headers = {}, body, b = base, c = cfg } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(b + path);
    const r = http.request({ host: "127.0.0.1", port: u.port, path: u.pathname + u.search, method, headers: { host: `127.0.0.1:${c.port}`, ...headers } }, res => {
      let d = ""; res.on("data", x => d += x); res.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} resolve({ status: res.statusCode, headers: res.headers, json: j }); });
    });
    r.on("error", reject);
    if (body !== undefined) r.write(JSON.stringify(body));
    r.end();
  });
}
const post = (path, body) => req("POST", path, { headers: { "content-type": "application/json", origin: `http://127.0.0.1:${cfg.port}`, "x-desk-csrf": csrf, cookie: `desk_csrf=${csrf}` }, body });

before(async () => { h = await makeHome(); ({ c: cfg, csrf, base } = await boot()); });
after(async () => { for (const s of servers) s.close(); if (h.home.includes("desk-home-")) await rm(h.home, { recursive: true, force: true }); });

test("org validation: duplicates, cycles, missing parent, archived root, removal refused", () => {
  const base0 = defaultState(ORG.departments);
  const deps = base0.departments;
  assert.throws(() => validateDepartments([...deps, { ...deps[1] }], base0), /重复/);
  assert.throws(() => validateDepartments([...deps, { id: "dept-0000000a", name: "产品部", parentId: "ceo", engine: "auto" }], base0), /名称重复/);
  assert.throws(() => validateDepartments(deps.map(d => d.id === "ceo" ? { ...d, parentId: "product" } : d), base0), /循环|根部门/);
  assert.throws(() => validateDepartments(deps.map(d => d.id === "ceo" ? { ...d, archived: true } : d), base0), /根部门不能归档/);
  assert.throws(() => validateDepartments(deps.filter(d => d.id !== "quality"), base0), /不能删除/);
  assert.throws(() => validateDepartments([...deps, { id: "../x", name: "坏", parentId: "ceo" }], base0), /编号无效/);
  assert.throws(() => validateDepartments([...deps, { id: "dept-0000000b", name: "新部门", parentId: "nope" }], base0), /上级部门不存在/);
  assert.throws(() => validateDepartments(deps.map(d => d.id === "product" ? { ...d, engine: "gpt" } : d), base0), /执行方式/);
  const a = validateDepartments([...deps, { id: "dept-0000000c", name: "  安全 组 ", parentId: "quality", engine: "codex" }], base0);
  assert.equal(a.at(-1).name, "安全 组");
});

test("org api: read default, save with version, 409 on stale version, persisted privately, names flow to cards", async () => {
  const g = await req("GET", "/api/org");
  assert.equal(g.status, 200); assert.equal(g.json.version, 1);
  assert.deepEqual(g.json.departments.map(d => d.id), ["ceo", "product", "dataops", "quality", "personal"]);
  assert.equal(g.json.departments[0].parentId, null);
  const deps = g.json.departments.map(d => d.id === "dataops" ? { ...d, name: "数据中台" } : d);
  deps.splice(1, 0, { id: "dept-1a2b3c4d", name: "增长组", parentId: "product", engine: "codex", archived: false });
  const s1 = await post("/api/org", { version: 1, departments: deps });
  assert.equal(s1.status, 200, JSON.stringify(s1.json)); assert.equal(s1.json.version, 2);
  assert.equal(s1.json.departments[1].id, "dept-1a2b3c4d", "array order is the sort order");
  const stale = await post("/api/org", { version: 1, departments: deps });
  assert.equal(stale.status, 409);
  assert.equal((await post("/api/org", { version: 2, departments: deps.filter(d => d.id !== "personal") })).status, 422);
  const st = await stat(join(h.home, "mach-var", "org-state.json"));
  assert.equal(st.mode & 0o077, 0, "private file");
  const hist = (await readFile(join(h.home, "mach-var", "org-history.jsonl"), "utf8")).trim().split("\n");
  assert.equal(hist.length, 1);
  const snap = (await req("GET", "/api/snapshot?fresh=1")).json;
  assert.equal(snap.progress.find(c => c.id === "lane-a").departmentName, "数据中台", "rename shows on existing task, id unchanged");
  assert.equal(snap.progress.find(c => c.id === "lane-a").department, "dataops");
  assert.ok(snap.org.departments.some(d => d.id === "dept-1a2b3c4d" && d.engine === "codex" && d.parentId === "product"));
  // archive: allowed for a leaf, new tasks can no longer pick it
  const arch = s1.json.departments.map(d => d.id === "dept-1a2b3c4d" ? { ...d, archived: true } : d);
  assert.equal((await post("/api/org", { version: 2, departments: arch })).status, 200);
  assert.equal((await post("/api/tasks", { requestId: "desk-org-archived-01", title: "归档部门的任务", department: "dept-1a2b3c4d" })).status, 422);
  // restore, then a new task in the custom department takes its default engine
  const restored = arch.map(d => d.id === "dept-1a2b3c4d" ? { ...d, archived: false } : d);
  assert.equal((await post("/api/org", { version: 3, departments: restored })).status, 200);
  const t = await post("/api/tasks", { requestId: "desk-org-custom-0001", title: "增长实验整理", department: "dept-1a2b3c4d" });
  assert.equal(t.status, 200); assert.equal(t.json.engine, "codex"); assert.equal(t.json.departmentName, "增长组");
  const body = await readFile(join(h.home, "state", "inbox", `${t.json.noteId}.note`), "utf8");
  assert.match(body, /部门：增长组（dept-1a2b3c4d）/); assert.match(body, /执行方式：Codex/);
  const s2 = (await req("GET", "/api/snapshot?fresh=1")).json;
  const card = s2.progress.find(c => c.key === "desk:desk-org-custom-0001");
  assert.equal(card.department, "dept-1a2b3c4d"); assert.equal(card.departmentName, "增长组");
  // POST guards apply
  assert.equal((await req("POST", "/api/org", { headers: { "content-type": "application/json", origin: "http://evil.example" }, body: { version: 4, departments: restored } })).status, 403);
});

test("messages: plain follow-up note for a registered task only; never an answer or approval", async () => {
  assert.equal((await post("/api/messages", { requestId: "desk-msg-000000001", task: "nope", text: "x" })).status, 404);
  assert.equal((await post("/api/messages", { requestId: "desk-msg-000000002", task: "old-thing", text: "x" })).status, 404);
  assert.equal((await post("/api/messages", { requestId: "desk-msg-000000003", task: "lane-a", text: "" })).status, 422);
  const r = await post("/api/messages", { requestId: "desk-msg-000000004", task: "call-live", text: "顺便看下附件 password=hunter2" });
  assert.equal(r.status, 200); assert.equal(r.json.saved, true); assert.equal(r.json.announced, true);
  const again = await post("/api/messages", { requestId: "desk-msg-000000004", task: "call-live", text: "顺便看下附件 password=hunter2" });
  assert.equal(again.json.outcome, "replay"); assert.equal(again.json.noteId, r.json.noteId);
  const body = await readFile(join(h.home, "state", "inbox", `${r.json.noteId}.note`), "utf8");
  assert.match(body, /【Mach】任务消息/); assert.match(body, /不是审批，不是对待定事项的答复，也不授权自动执行/);
  const s = (await req("GET", "/api/snapshot?fresh=1")).json;
  assert.ok(s.mine.some(c => c.id === "call-live"), "a message does not answer the call");
  const sub = s.submissions.find(x => x.requestId === "desk-msg-000000004");
  assert.equal(sub.kind, "message"); assert.equal(sub.state, "queued"); assert.ok(!sub.body.includes("hunter2"));
});

test("conversation: 404 for unknown task, 503 until the module exists, then served with the checked context", async () => {
  assert.equal((await req("GET", "/api/conversation?task=nope")).status, 404);
  assert.equal((await req("GET", "/api/conversation?task=../x")).status, 400);
  const miss = await req("GET", "/api/conversation?task=lane-a");
  assert.equal(miss.status, 503); assert.equal(miss.headers["cache-control"], "no-store");
  await writeFile(join(h.home, "conversation.mjs"),
    "export async function readConversation({ home, appDir, task, context, before }) { return { task, title: context.title, before, homeOk: typeof home === 'string', appDirOk: appDir === " + JSON.stringify(ROOT) + ", items: [] }; }\n");
  const ok = await req("GET", "/api/conversation?task=lane-a&before=p2");
  assert.equal(ok.status, 200); assert.equal(ok.json.task, "lane-a"); assert.equal(ok.json.before, "p2");
  assert.equal(ok.json.title, "月度小结（含括号 (测试)）"); assert.ok(ok.json.homeOk && ok.json.appDirOk);
  assert.equal((await req("GET", "/api/conversation?task=lane-a&before=" + "x".repeat(300))).status, 400);
  assert.equal((await req("GET", "/api/conversation?task=old-thing")).status, 404, "old-system task refused before the module runs");
});
