// Mach: a private local workbench on 127.0.0.1 for Firstmate.
// Reads the Firstmate backlog, worker lanes and fm-inbox receipts; writes nothing except
// notes through bin/fm-inbox.sh, its own org chart and the user's marks on submitted tasks in var/.
// Reads nothing else.
import http from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { join, dirname, resolve, sep, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSnapshot, noteSemantics, sameRequest } from "./lib/model.mjs";
import { makeInbox } from "./lib/inbox.mjs";
import { makeContext } from "./lib/context.mjs";
import { loadOrg } from "./lib/org.mjs";
import { makeOrgStore } from "./lib/orgstate.mjs";
import { makeMarkStore } from "./lib/marks.mjs";
import { RESULT_WORD } from "./lib/results.mjs";
import { readBacklog, holdStatus } from "./lib/backlog.mjs";
import { clean, TASK_ID_RE, REQ_ID_RE, NOTE_ID_RE } from "./lib/privacy.mjs";
import { readLocal, expandHome, homeProblem, NO_HOME } from "./lib/setup.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const UI_DIRS = new Set(["public"]);

export function readUiChoice(file = join(HERE, "config", "ui")) {
  try { const v = readFileSync(file, "utf8").trim(); return UI_DIRS.has(v) ? v : "public"; } catch { return "public"; }
}

export function makeConfig(env = process.env) {
  // the environment wins over config/local.json; lib/setup.mjs says what to set when both are empty
  const local = readLocal(env);
  const port = Number(env.DESK_PORT || local.port || 18924);
  const fmHome = resolve(expandHome(env.DESK_FM_HOME || local.firstmate || NO_HOME));
  const ui = UI_DIRS.has(env.DESK_UI || "") ? env.DESK_UI : readUiChoice();
  return {
    port, host: "127.0.0.1",
    fmHome,
    fmRoot: resolve(env.DESK_FM_ROOT || fmHome),
    rulesPath: env.DESK_RULES || join(HERE, "config", "verify-rules.json"),
    orgPath: env.DESK_ORG || join(HERE, "config", "org.json"),
    feedbackPath: env.DESK_FEEDBACK || join(HERE, "config", "feedback.json"),
    uiDir: join(HERE, ui), ui,
    varDir: resolve(env.DESK_VAR || join(HERE, "var")),
    // Firstmate's hand-written reviews follow the home, never HERE
    reviewsDir: env.DESK_VAR ? join(resolve(env.DESK_VAR), "reviews") : join(fmHome, "data", "mach-reviews"),
    conversationModule: env.DESK_CONVERSATION_MODULE || join(HERE, "lib", "conversation.mjs"),
    recentHours: Number(env.DESK_RECENT_HOURS || 48),
    postLimit: Math.max(1, Number(env.DESK_POST_LIMIT || 20)),
    allowedHosts: new Set([`127.0.0.1:${port}`, `localhost:${port}`]),
    allowedOrigins: new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]),
  };
}

const STATIC_TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".json": "application/json; charset=utf-8",
};

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const SEC_HEADERS = {
  "Content-Security-Policy": CSP,
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Cache-Control": "no-store",
};

// The user's own words from a submission note (already redacted), for the task's event list.
export function submissionText(x) {
  const body = String(x.body || "");
  const own = /\n本人原话：\n([\s\S]*)\n\n——/.exec(body);
  const detail = /\n说明：\n([\s\S]*)\n\n——/.exec(body);
  const words = own ? own[1].trim() : x.kind === "new-task" ? `${x.title}${detail && detail[1].trim() !== "（无）" ? `\n${detail[1].trim()}` : ""}` : "";
  const what = { "new-task": "网页发起任务", answer: "网页答复", message: "网页消息", reconcile: "请求核实是否已失效" }[x.kind] || "网页提交";
  return `${what}（${x.label}）${words ? `：${words}` : ""}`;
}

// Optional hook from lib/conversation.mjs: remember the active conversation
// mapping without anyone opening a task. Non-blocking, never overlapping, errors reduced to a
// fixed line (no content is logged).
export function startRememberActive(cfg, { intervalMs = 90000, log = console.error } = {}) {
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      await stat(cfg.conversationModule);
      const m = await import(pathToFileURL(cfg.conversationModule).href);
      if (typeof m.rememberActive === "function") await m.rememberActive({ home: cfg.fmHome, appDir: HERE });
    } catch (e) {
      if (!e || e.code !== "ENOENT") log("rememberActive skipped: " + clean(String(e && e.name || "error"), 40));
    } finally { busy = false; }
  }
  setImmediate(tick);
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return { tick, stop: () => clearInterval(timer) };
}

const ENGINES = { auto: "自动（由 Firstmate 按任务选择）", claude: "Claude Code", codex: "Codex" };

export function createServer(cfg, deps = {}) {
  const inbox = deps.inbox || makeInbox({ fmRoot: cfg.fmRoot, fmHome: cfg.fmHome });
  const csrf = deps.csrf || randomBytes(32).toString("hex");
  let cache = null, cacheAt = 0, inflight = null;
  const posts = [];

  async function snapshot(force = false) {
    if (!force && cache && Date.now() - cacheAt < 3000) return cache;
    if (!inflight) inflight = buildSnapshot(cfg, inbox).then(s => { cache = s; cacheAt = Date.now(); return s; }).finally(() => { inflight = null; });
    return inflight;
  }

  async function orgStore() {
    const o = await loadOrg(cfg.orgPath);
    return makeOrgStore({ varDir: cfg.varDir, names: o.names });
  }

  async function loadConversation() {
    try {
      await stat(cfg.conversationModule);
      const m = await import(pathToFileURL(cfg.conversationModule).href);
      return typeof m.readConversation === "function" ? m.readConversation : null;
    } catch { return null; }
  }

  const ctx = makeContext({
    ...cfg,
    deptName: id => { const d = cache && cache.org && cache.org.departments.find(x => x.id === id); return d ? d.name : null; },
    requestedDepartment: id => { const s = cache && cache.submissions.find(x => x.boundTask === id); return s ? s.requestedDepartment : null; },
    submissionsFor: async id => {
      const s = await snapshot(false);
      const out = [];
      for (const x of (s.allSubmissions || s.submissions).filter(x => x.target === id || x.boundTask === id)) {
        out.push({ at: x.at || "", author: x.kind === "reconcile" ? "Mach" : "本人", kind: `submission:${x.kind}`,
          text: submissionText(x), label: x.label, reply: x.reply ? { at: x.reply.at || "", body: x.reply.body } : null, receipt: { requestId: x.requestId, noteId: x.noteId, state: x.state, label: x.label, result: x.result } });
        if (x.reply) out.push({ at: x.reply.at || "", author: "Firstmate", kind: "reply", text: x.reply.body, receipt: { requestId: x.requestId, noteId: x.noteId, state: x.state, label: x.label } });
        if (x.result) out.push({ at: x.result.at, author: "Firstmate", kind: `result:${x.result.state}`, about: x.kind, text: `处理结果（${RESULT_WORD[x.result.state]}）：${x.result.text}` });
      }
      return out;
    },
  });

  function send(res, status, body, type = "application/json; charset=utf-8", extra = {}) {
    const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, { ...SEC_HEADERS, "Content-Type": type, ...extra });
    res.end(data);
  }

  function csrfOk(req) {
    const h = String(req.headers["x-desk-csrf"] || "");
    const cookie = /(?:^|;\s*)desk_csrf=([a-f0-9]{64})/.exec(String(req.headers.cookie || ""));
    if (h.length !== csrf.length || !cookie) return false;
    const a = Buffer.from(h), b = Buffer.from(csrf), c = Buffer.from(cookie[1]);
    return timingSafeEqual(a, b) && timingSafeEqual(c, b);
  }

  async function readJson(req) {
    const type = String(req.headers["content-type"] || "");
    if (!/^application\/json(;|$)/.test(type)) throw Object.assign(new Error("需要 JSON"), { status: 415 });
    let size = 0; const chunks = [];
    for await (const ch of req) { size += ch.length; if (size > 32 * 1024) throw Object.assign(new Error("内容过长"), { status: 413 }); chunks.push(ch); }
    try { const j = JSON.parse(Buffer.concat(chunks).toString("utf8")); if (!j || typeof j !== "object" || Array.isArray(j)) throw 0; return j; }
    catch { throw Object.assign(new Error("JSON 无法解析"), { status: 400 }); }
  }

  function field(j, k, max, { required = true, min = 1 } = {}) {
    const v = j[k];
    if (v === undefined || v === null || v === "") { if (required) throw Object.assign(new Error(`缺少 ${k}`), { status: 422 }); return ""; }
    if (typeof v !== "string") throw Object.assign(new Error(`${k} 格式不正确`), { status: 422 });
    const t = clean(v, max + 1).trim();
    if (t.length < min || t.length > max) throw Object.assign(new Error(`${k} 长度应在 ${min}–${max} 字`), { status: 422 });
    return t;
  }

  function single(text) { return text.replace(/\s*\n\s*/g, " "); }

  async function liveHold(taskId) {
    const org = await loadOrg(cfg.orgPath);
    if (org.isExcluded(taskId)) return null;
    const tasks = await readBacklog(join(cfg.fmHome, "data", "backlog.md"));
    const t = tasks.find(x => x.id === taskId);
    if (!t) return null;
    const p = n => String(n).padStart(2, "0"); const d = new Date();
    return holdStatus(t, `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`) === "live" ? t : null;
  }

  // A request id already used: reuse its receipt only when it asked for the same thing
  // (kind, task, decision key, content); anything else is refused, nothing is delivered.
  async function priorReceipt(requestId, want, extra = {}) {
    let r;
    try { r = await inbox.receipts(); }
    catch { return [503, { ok: false, error: "暂时无法核对本次提交是否送达，请稍后重试（不会重复投递）", retry: "resubmit" }]; }
    const n = [...(r.pending || []), ...(r.handled || [])].find(x => x && x.request_id === requestId);
    if (!n) return null;
    if (!sameRequest(noteSemantics(n.body), want))
      return [409, { ok: false, error: "该请求编号已用于其他提交，本次未投递。请刷新页面后重新提交。", retry: "new-request" }];
    if (n.announced === false) return [202, { ok: true, saved: true, announced: false, noteId: n.id, outcome: "replay", ...extra, message: "这次提交之前已保存，但还没有唤醒 Firstmate，请点“重新唤醒”", retry: "announce" }];
    return [200, { ok: true, saved: true, announced: true, noteId: n.id, outcome: "replay", ...extra, message: "这次提交之前已送达（未重复投递）" }];
  }

  async function submit(requestId, body, extra = {}) {
    const r = await inbox.note(requestId, body);
    cache = null;
    if (!r.ok) return [502, { ok: false, saved: false, error: `提交保存失败（${r.error}），请重试`, retry: "resubmit" }];
    if (!r.announced) return [202, { ok: true, saved: true, announced: false, noteId: r.noteId, outcome: r.outcome, ...extra, message: "已保存到 Firstmate 收件箱，但唤醒没有发出，请点“重新唤醒”", retry: "announce" }];
    return [200, { ok: true, saved: true, announced: true, acknowledged: r.acknowledged, noteId: r.noteId, outcome: r.outcome, ...extra,
      message: r.outcome === "replay" ? "这次提交之前已送达（未重复投递）" : "已送达 Firstmate 收件箱并已唤醒" }];
  }

  // Take a submitted task off the lists, or put it back. The mark is Mach's own. Only a withdrawal (and
  // undoing one) also tells Firstmate, and that note goes first: without it nothing is marked.
  async function mark(requestId, target, action) {
    const store = makeMarkStore({ varDir: cfg.varDir }), op = { id: requestId, target, action };
    const said = { withdraw: "已撤回", remove: "已移出清单", restore: "已恢复" }[action];
    const done = (m, x) => [x && !x.announced ? 202 : 200, { ok: true, saved: true, announced: x ? x.announced : true, noteId: x ? x.noteId : null, outcome: x && x.outcome || "created", mark: m,
      message: x && !x.announced ? `${said}，但尚未通知 Firstmate` : said, ...(x && !x.announced ? { retry: "announce" } : {}) }];
    return store.alone(async () => {
      let cur;
      try { cur = await store.read(); } catch (e) { return [503, { ok: false, error: e.message, retry: "resubmit" }]; }
      const old = store.prior(cur, op);
      if (old) return [200, { ok: true, saved: true, announced: true, noteId: old.noteId || null, outcome: "replay", mark: old, message: said }];
      const snap = await buildSnapshot(cfg, inbox); // as things stand now, not from the cache
      const s = snap.allSubmissions.find(x => x.requestId === target && x.kind === "new-task");
      if (!s) return snap.sources.inbox.ok ? [404, { ok: false, error: "未找到该提交" }] : [503, { ok: false, error: "提交回执暂时无法读取，请稍后重试", retry: "resubmit" }];
      if (s.can !== action) return [409, { ok: false, error: s.state === "accepted" ? "该任务已接单，不能撤回或移出" : "该提交的状态已变化，本次未执行", retry: "refresh" }];
      let sent = null;
      if (action === "withdraw" || action === "restore" && s.mark.kind === "withdrawn") {
        const kind = action, prior = await priorReceipt(requestId, { kind, note: s.noteId });
        if (prior && !prior[1].noteId) return prior;
        const head = [`【Mach】${kind === "withdraw" ? "撤回任务" : "恢复任务"}`, `收件：${s.noteId}`, `标题：${single(clean(s.title, 200))}`, "",
          kind === "withdraw" ? "—— 来自本机 Mach，本人已撤回上述收件中的新任务。尚未派工的，请勿再派工；已派工的，请照常回复接单，页面会重新列出该任务。处理后回复 \"已记录\"。"
            : "—— 来自本机 Mach，本人已恢复此前撤回的任务。请按原收件派工，并在原收件上回复接单或拒绝。处理后回复 \"已记录\"。"].join("\n");
        sent = prior ? { announced: prior[1].announced, noteId: prior[1].noteId, outcome: "replay" } : await inbox.note(requestId, head);
        if (!prior && !sent.ok) return [502, { ok: false, saved: false, error: "通知未能送达 Firstmate，任务保持原状，请重试", retry: "resubmit" }];
      }
      const m = await store.write(cur, op, sent && sent.noteId);
      cache = null;
      return done(m, sent);
    });
  }

  async function serveStatic(res, path) {
    const rel = path === "/" ? "index.html" : decodeURIComponent(path.slice(1));
    if (!rel || rel.length > 200 || rel.split("/").some(s => !s || s.startsWith(".")) || /[\u0000-\u001f\\]/.test(rel)) return false;
    const type = STATIC_TYPES[extname(rel).toLowerCase()];
    if (!type) return false;
    let real, root;
    try { root = await realpath(cfg.uiDir); real = await realpath(join(root, rel)); } catch { return false; }
    if (!real.startsWith(root + sep)) return false;
    const st = await stat(real);
    if (!st.isFile() || st.size > 5 * 1024 * 1024) return false;
    const extra = rel === "index.html" ? { "Set-Cookie": `desk_csrf=${csrf}; Path=/; HttpOnly; SameSite=Strict` } : {};
    send(res, 200, await readFile(real), type, extra);
    return true;
  }

  async function handle(req, res) {
    const host = String(req.headers.host || "");
    if (!cfg.allowedHosts.has(host)) return send(res, 421, { error: "host not allowed" });
    const url = new URL(req.url, `http://${host}`);
    const path = url.pathname;

    if (req.method === "GET" || req.method === "HEAD") {
      if (path === "/api/session") return send(res, 200, { csrf, ui: cfg.ui }, undefined, { "Set-Cookie": `desk_csrf=${csrf}; Path=/; HttpOnly; SameSite=Strict` });
      if (path === "/api/snapshot") return send(res, 200, await snapshot(url.searchParams.get("fresh") === "1"));
      if (path === "/api/alerts") { const s = await snapshot(false); return send(res, 200, { generatedAt: s.generatedAt, sources: s.sources, ...s.alert }); }
      if (path === "/api/org") { const st = await (await orgStore()).read(); return send(res, 200, { version: st.version, departments: st.departments }); }
      if (path === "/api/conversation") {
        const task = url.searchParams.get("task") || "";
        if (!TASK_ID_RE.test(task)) return send(res, 400, { error: "任务编号无效" });
        const beforeRaw = url.searchParams.get("before");
        if (beforeRaw !== null && (beforeRaw.length < 1 || beforeRaw.length > 200 || /[\u0000-\u001f]/.test(beforeRaw))) return send(res, 400, { error: "分页参数无效" });
        const context = await ctx.context(task);
        if (!context) return send(res, 404, { error: "未找到该登记任务" });
        const readConversation = await loadConversation();
        if (!readConversation) return send(res, 503, { error: "完整对话模块尚未就绪", retry: "later" });
        let out;
        try { out = await readConversation({ home: cfg.fmHome, appDir: HERE, task, context, before: beforeRaw }); }
        catch { return send(res, 500, { error: "完整对话读取失败" }); }
        if (!out || typeof out !== "object" || Array.isArray(out)) return send(res, 500, { error: "完整对话读取失败" });
        return send(res, 200, out);
      }
      if (path === "/api/context" || path === "/api/report" || path === "/api/artifact") {
        const task = url.searchParams.get("task") || "";
        if (!TASK_ID_RE.test(task)) return send(res, 400, { error: "任务编号无效" });
        if (path === "/api/context") { const c = await ctx.context(task); return c ? send(res, 200, c) : send(res, 404, { error: "未找到该登记任务" }); }
        if (path === "/api/report") { const r = await ctx.report(task); return r ? send(res, 200, r) : send(res, 404, { error: "未找到报告" }); }
        const a = await ctx.artifact(task, url.searchParams.get("file") || "");
        if (!a) return send(res, 404, { error: "未找到该登记交付文件" });
        const fname = encodeURIComponent(a.name);
        return send(res, 200, a.body, a.type, {
          "Content-Disposition": `${a.disposition}; filename*=UTF-8''${fname}`,
          "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
        });
      }
      if (!path.startsWith("/api/") && await serveStatic(res, path)) return;
      return send(res, 404, { error: "not found" });
    }

    if (req.method !== "POST") return send(res, 405, { error: "method not allowed" });
    const origin = String(req.headers.origin || "");
    if (!cfg.allowedOrigins.has(origin)) return send(res, 403, { error: "origin not allowed" });
    const sfs = req.headers["sec-fetch-site"];
    if (sfs && sfs !== "same-origin") return send(res, 403, { error: "cross-site request refused" });
    if (!csrfOk(req)) return send(res, 403, { error: "页面已过期，请刷新后再提交", retry: "reload" });
    const now = Date.now();
    while (posts.length && now - posts[0] > 60000) posts.shift();
    if (posts.length >= (cfg.postLimit || 20)) return send(res, 429, { error: "提交太频繁，请稍后再试" });
    posts.push(now);

    try {
      const j = await readJson(req);
      const requestIdOf = () => { const r = field(j, "requestId", 70); if (!REQ_ID_RE.test(r)) throw Object.assign(new Error("requestId 无效"), { status: 422 }); return r; };
      const taskOf = () => { const t = field(j, "task", 80); if (!TASK_ID_RE.test(t)) throw Object.assign(new Error("事项编号无效"), { status: 422 }); return t; };
      if (path === "/api/tasks") {
        const requestId = requestIdOf();
        const title = single(field(j, "title", 80, { min: 2 }));
        const detail = field(j, "detail", 4000, { required: false, min: 0 });
        const department = String(j.department || "auto");
        let dept = null;
        if (department !== "auto") {
          const st = await (await orgStore()).read();
          dept = st.departments.find(d => d.id === department && !d.archived);
          if (!dept) throw Object.assign(new Error("部门无效或已归档"), { status: 422 });
        }
        // no engine given -> the department's default engine
        const engine = j.engine === undefined || j.engine === null || j.engine === "" ? (dept ? dept.engine : "auto") : String(j.engine);
        if (!ENGINES[engine]) throw Object.assign(new Error("执行方式无效"), { status: 422 });
        const deptLabel = dept ? dept.name : "自动（由 Firstmate 按任务判断）";
        const prior = await priorReceipt(requestId, { kind: "new-task", title, detail: detail || "（无）", engine: ENGINES[engine], department }, { department, departmentName: deptLabel, engine });
        if (prior) return send(res, prior[0], prior[1]);
        const body = ["【Mach】新任务", `标题：${title}`, `执行方式：${ENGINES[engine]}`, `部门：${single(deptLabel)}（${department}）`, "说明：", detail || "（无）", "",
          "—— 来自本机 Mach。请按原工作流派工" + (dept ? `，按指定部门「${single(deptLabel)}」执行` : "") + "；接单后回复 fm-inbox.sh reply <note-id> \"接单 task=<task-id>\"，不接回复 \"拒绝：原因\"。"].join("\n");
        const [st, out] = await submit(requestId, body, { department, departmentName: deptLabel, engine });
        return send(res, st, out);
      }
      if (path === "/api/messages") {
        const requestId = requestIdOf();
        const task = taskOf();
        const text = field(j, "text", 4000);
        const prior = await priorReceipt(requestId, { kind: "message", target: task, words: text });
        if (prior) return send(res, prior[0], prior[1]);
        const context = await ctx.context(task);
        if (!context) return send(res, 404, { ok: false, error: "未找到该登记任务" });
        const body = ["【Mach】任务消息", `事项：${task}`, `标题：${single(clean(context.title, 200))}`, "本人原话：", text, "",
          "—— 来自本机 Mach 任务对话，这是本人对该任务的普通后续消息：不是审批，不是对待定事项的答复，也不授权自动执行。请按原工作流转达或记录；处理后回复 \"已记录 task=" + task + "\"。"].join("\n");
        const [st, out] = await submit(requestId, body); return send(res, st, out);
      }
      if (path === "/api/org") {
        const version = j.version;
        if (!Number.isInteger(version) || version < 1) throw Object.assign(new Error("version 无效"), { status: 422 });
        const saved = await (await orgStore()).save(version, j.departments);
        cache = null;
        return send(res, 200, { ok: true, version: saved.version, departments: saved.departments, message: "组织已保存（只影响 Mach 的分组与显示，不改权限、角色或正在执行的任务）" });
      }
      if (path === "/api/answers") {
        const requestId = requestIdOf();
        const task = taskOf();
        const text = field(j, "text", 4000);
        const dkey = j.decisionKey === undefined || j.decisionKey === null ? null : String(j.decisionKey);
        if (dkey && !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(dkey)) throw Object.assign(new Error("决定键无效"), { status: 422 });
        // a retry of an answer that already went through is answered from its receipt,
        // before checking whether the item is still waiting
        const prior = await priorReceipt(requestId, { kind: "answer", target: task, hasKey: dkey !== null, decisionKey: dkey || "", words: text });
        if (prior) return send(res, prior[0], prior[1]);
        let body;
        if (dkey !== null) {
          const snap = await snapshot(true);
          const card = [...snap.mine, ...snap.answered].find(c => c.key === `lane:${task}:${dkey}`);
          if (!card) return send(res, 409, { ok: false, error: "工人的这个提问已不再等待（可能已答复），刷新看看" });
          body = ["【Mach】回复待定事项", `事项：${task}`, dkey ? `决定键：${dkey}` : "决定键：（无）", `标题：${single(clean(card.title, 200))}`, "本人原话：", text, "",
            "—— 来自本机 Mach，这是本人对工人 needs-decision 的答复。请按原流程转达并写 resolved；处理后回复 \"已记录 task=" + task + "\"。"].join("\n");
        } else {
          const t = await liveHold(task);
          if (!t) return send(res, 409, { ok: false, error: "这件事已不在待你定的列表里（可能已处理），刷新看看" });
          body = ["【Mach】回复待定事项", `事项：${task}`, `标题：${single(clean(t.title, 200))}`, "本人原话：", text, "",
            "—— 来自本机 Mach，这是本人的答复。请按 captain-hold 流程原样记录；记录后回复 \"已记录 task=" + task + "\"。"].join("\n");
        }
        const [st, out] = await submit(requestId, body); return send(res, st, out);
      }
      if (path === "/api/reconcile") {
        const requestId = requestIdOf();
        const task = taskOf();
        const prior = await priorReceipt(requestId, { kind: "reconcile", target: task });
        if (prior) return send(res, prior[0], prior[1]);
        const snap = await snapshot(true);
        const card = snap.stale.find(c => c.id === task);
        if (!card) return send(res, 409, { ok: false, error: "这件事不再显示为疑似已失效，未提交" });
        const body = ["【Mach】请核实是否已失效", `事项：${task}`, `标题：${single(card.title)}`, `失效依据：${single(card.verify.text)}`,
          card.verify.evidence ? `证据：${card.verify.evidence}` : "证据：（无）", "",
          "—— 本人没有作答，这不是答复。请核实后按 captain-hold 流程处理（证据成立用 reconcile，否则保留）；处理后回复 \"已记录 task=" + task + "\"。"].join("\n");
        const [st, out] = await submit(requestId, body); return send(res, st, out);
      }
      if (path === "/api/marks") {
        const requestId = requestIdOf();
        const target = field(j, "submission", 70); if (!REQ_ID_RE.test(target)) throw Object.assign(new Error("提交编号无效"), { status: 422 });
        if (!["withdraw", "remove", "restore"].includes(j.action)) throw Object.assign(new Error("操作无效"), { status: 422 });
        const [st, out] = await mark(requestId, target, j.action); return send(res, st, out);
      }
      // Nobody has read a note for some minutes. A note that was announced once is never announced again by
      // the inbox, so this sends a short note of its own that points to it.
      if (path === "/api/remind") {
        const requestId = requestIdOf();
        const noteId = field(j, "noteId", 40); if (!NOTE_ID_RE.test(noteId)) throw Object.assign(new Error("noteId 无效"), { status: 422 });
        const prior = await priorReceipt(requestId, { kind: "remind", note: noteId });
        if (prior) return send(res, prior[0], prior[1]);
        const s = (await buildSnapshot(cfg, inbox)).allSubmissions.find(x => x.noteId === noteId);
        if (!s) return send(res, 404, { ok: false, error: "未找到该提交" });
        if (s.state !== "queued" || s.off) return send(res, 409, { ok: false, error: "该提交已读取或已撤回，无须再次通知", retry: "refresh" });
        const waited = Math.floor((Date.now() - Date.parse(s.at)) / 60000), since = (Date.now() - Date.parse(s.remindedAt || s.at)) / 1000;
        if (since < s.remindAfter - 5) return send(res, 409, { ok: false, error: "刚刚已通知，请稍候", retry: "refresh" });
        const body = ["【Mach】重新通知", `收件：${noteId}`, `标题：${single(clean(s.title, 200))}`, `已等待：${waited} 分钟`, "",
          "—— 来自本机 Mach。上述收件尚未读取，请处理该收件，并在该收件上回复。本条仅为提醒，不是新的答复，无须回复。"].join("\n");
        const [st, out] = await submit(requestId, body); return send(res, st, out);
      }
      if (path === "/api/announce") {
        const noteId = field(j, "noteId", 40); if (!NOTE_ID_RE.test(noteId)) throw Object.assign(new Error("noteId 无效"), { status: 422 });
        const r = await inbox.announce(noteId); cache = null;
        return send(res, r.ok ? 200 : 502, r.ok ? { ok: true, message: "已重新唤醒 Firstmate" } : { ok: false, error: "唤醒仍未成功，请稍后再试" });
      }
      return send(res, 404, { error: "not found" });
    } catch (e) {
      return send(res, e.status || 500, { ok: false, error: e.status ? e.message : "服务内部错误" });
    }
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => { try { send(res, 500, { error: "服务内部错误" }); } catch {} });
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  return { server, csrf, snapshot };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cfg = makeConfig();
  const problem = homeProblem(cfg.fmHome, cfg.fmRoot);
  if (problem) { console.error(problem); process.exit(1); }
  const { server } = createServer(cfg);
  server.on("error", e => {
    console.error(e.code === "EADDRINUSE" ? `端口 ${cfg.port} 已被占用。请关闭占用它的程序，或换一个端口：DESK_PORT=18925 node server.mjs` : `无法启动：${e.message}`);
    process.exit(1);
  });
  server.listen(cfg.port, cfg.host, () => {
    console.log(`Mach listening on http://${cfg.host}:${cfg.port} ui=${cfg.ui} (FM_HOME=${cfg.fmHome})`);
    startRememberActive(cfg);
  });
}
