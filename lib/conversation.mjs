// The full visible conversation of one Firstmate task: the user and assistant messages of the
// Claude Code or Codex sessions that are proven to be that task's worker, plus the follow-up
// messages sent from this page. Read-only, except for a private cache of proven mappings.
//
// A session belongs to a task only when BOTH hold:
//   1. its working directory is the task's worktree (state/<task>.meta), and
//   2. its first visible user message is Firstmate's launch brief for THIS task: the
//      "FIRSTMATE_OP: v1 launch-brief:" envelope, inline (Codex) or in the operational-inbox
//      record its doorbell names (Claude Code), naming `<home>/state/<task>.inbox` as the
//      steering inbox.
// Worktree slots are reused by many tasks, so time or directory alone never counts.
// Proven mappings are kept in <appDir>/var/conversation-map.json because the task record and
// the doorbell record both disappear later (teardown; ~7 day record retention).
//
// Only plain user text and assistant text are returned. Never: system/developer prompts,
// tool calls or tool output, reasoning, sidechains/subagents, command output, other sessions,
// file paths or raw log lines. Every text passes privacy.redact().
import { open, readdir, readFile, stat, writeFile, rename, mkdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join, isAbsolute, basename } from "node:path";
import { redact, TASK_ID_RE } from "./privacy.mjs";
import { parseBacklog } from "./backlog.mjs";
import { loadOrg } from "./org.mjs";

export const SCHEMA = "mach-conversation.v1";
const PAGE_ITEMS = 80;
const PAGE_CHARS = 400_000;
const MSG_MAX = 60_000;
const FILE_MAX = 512 * 1024 * 1024;
const RECORD_MAX = 512 * 1024;
const CHUNK = 8 * 1024 * 1024;

const ENGINE = { claude: "Claude Code", codex: "Codex" };
const OP_PREFIX = "FIRSTMATE_OP: v1 ";
const OP_DOORBELL = /^: Firstmate operational input waiting: read '([^'\n]+)' and handle its contents as Firstmate operational input\.$/;
const STEER_DOORBELL = /^: Firstmate instruction waiting: /;
const OP_KIND_LABEL = {
  "launch-brief": "Firstmate 投递了任务简报",
  "session-start": "Firstmate 会话启动提示",
  watcher: "Firstmate 巡检提示",
  "turn-end-guard": "Firstmate 收尾检查提示",
  "away-supervisor": "Firstmate 离开模式提示",
  "branch-outcome": "Firstmate 分支结果通知",
};
const BEFORE_RE = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z)~(\d{1,15})$/;
const FAR = "9999-12-31T23:59:59.999Z";
const EARLY = "0000-01-01T00:00:00.000Z"; // sort key only, for record items with no timestamp

// ---------------------------------------------------------------- small helpers

function roots(opts = {}) {
  const env = process.env;
  return {
    claude: opts.claude || env.DESK_CLAUDE_ROOT || env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
    codex: opts.codex || env.DESK_CODEX_ROOT || env.CODEX_HOME || join(homedir(), ".codex"),
  };
}

function iso(v) {
  if (typeof v === "number" && Number.isFinite(v)) return new Date(v).toISOString();
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

// Claude Code keeps a project's sessions under projects/<cwd with every non-alphanumeric as "-">
export function claudeProjectDir(claudeRoot, worktree) {
  return join(claudeRoot, "projects", worktree.replace(/[^A-Za-z0-9]/g, "-"));
}

async function readMeta(home, task) {
  let raw;
  try { raw = await readFile(join(home, "state", `${task}.meta`), "utf8"); } catch { return null; }
  const m = {};
  for (const line of raw.split("\n")) {
    const i = line.indexOf("=");
    if (i < 1) continue;
    const k = line.slice(0, i), v = line.slice(i + 1).trim();
    if (["worktree", "harness", "spawn_gen", "busy_gen", "claude_session_id", "model"].includes(k)) m[k] = v;
  }
  const epoch = /^[sg](\d{9,11})\./.exec(m.spawn_gen || "") || /^[sg](\d{9,11})\./.exec(m.busy_gen || "");
  return {
    worktree: m.worktree && isAbsolute(m.worktree) ? m.worktree : null,
    harness: m.harness || null,
    model: m.model || null,
    spawnEpoch: epoch ? Number(epoch[1]) : null,
  };
}

// Yields [line, offsetAfterLine] for every complete line from `start`; a trailing partial line
// (a writer mid-append) is left for the next read.
async function* lines(path, start, end) {
  const fh = await open(path, "r");
  try {
    let pos = start, carry = Buffer.alloc(0);
    while (pos < end) {
      const len = Math.min(CHUNK, end - pos);
      const buf = Buffer.alloc(len);
      const { bytesRead } = await fh.read(buf, 0, len, pos);
      if (!bytesRead) break;
      pos += bytesRead;
      let data = carry.length ? Buffer.concat([carry, buf.subarray(0, bytesRead)]) : buf.subarray(0, bytesRead);
      let from = 0, nl;
      const base = pos - data.length;
      while ((nl = data.indexOf(10, from)) !== -1) {
        yield [data.toString("utf8", from, nl), base + nl + 1];
        from = nl + 1;
      }
      carry = Buffer.from(data.subarray(from));
    }
  } finally { await fh.close(); }
}

async function firstLine(path, max = 4 * 1024 * 1024) {
  for await (const [line] of lines(path, 0, max)) return line;
  return null;
}

function parse(line) {
  if (!line || line.charCodeAt(0) !== 123) return null;
  try { const j = JSON.parse(line); return j && typeof j === "object" ? j : null; } catch { return null; }
}

// ---------------------------------------------------------------- message text hygiene

// What Claude Code shows as the user's own words: drop harness-injected reminders and
// command plumbing; null means "not a visible user message".
function claudeUserText(content) {
  let parts = [];
  if (typeof content === "string") parts = [content];
  else if (Array.isArray(content)) {
    for (const b of content) {
      if (!b || typeof b !== "object") continue;
      if (b.type === "tool_result") return null;
      if (b.type === "text" && typeof b.text === "string") parts.push(b.text);
      else if (b.type === "image") parts.push("［图片］");
    }
  } else return null;
  let t = parts.join("\n\n");
  t = t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "");
  if (/^\s*<(local-command-(stdout|stderr|caveat)|bash-(stdout|stderr)|task-notification|user-prompt-submit-hook)[\s>]/.test(t)) return null;
  if (/^\s*Caveat: The messages below were generated by the user while running local commands/.test(t)) return null;
  const cmd = /<command-name>([^<]{1,200})<\/command-name>/.exec(t);
  if (cmd) {
    const args = /<command-args>([\s\S]{0,2000}?)<\/command-args>/.exec(t);
    t = `${cmd[1].trim()}${args && args[1].trim() ? " " + args[1].trim() : ""}`;
  }
  const bash = /^\s*<bash-input>([\s\S]*?)<\/bash-input>\s*$/.exec(t);
  if (bash) t = `! ${bash[1].trim()}`;
  t = t.trim();
  return t ? t : null;
}

const CODEX_INJECTED = /^\s*(<environment_context>|<user_instructions>|<permissions|<INSTRUCTIONS>|<user_shell_command>|<turn_aborted>|# AGENTS\.md instructions for |<collaboration_mode>|<skill>)/;

function codexUserText(blocks) {
  if (typeof blocks === "string") return CODEX_INJECTED.test(blocks) ? null : blocks.trim() || null;
  if (!Array.isArray(blocks)) return null;
  const parts = [];
  for (const b of blocks) {
    if (!b || typeof b !== "object") continue;
    const t = typeof b.text === "string" ? b.text : null;
    if (t !== null && (b.type === "text" || b.type === "Text" || b.type === "input_text")) { if (!CODEX_INJECTED.test(t)) parts.push(t); }
    else if (/image/i.test(String(b.type || ""))) parts.push("［图片］");
  }
  const t = parts.join("\n\n").trim();
  return t || null;
}

function codexAgentText(blocks) {
  if (typeof blocks === "string") return blocks.trim() || null;
  if (!Array.isArray(blocks)) return null;
  const t = blocks.filter(b => b && typeof b.text === "string" && /^(text|Text|output_text)$/.test(b.type)).map(b => b.text).join("\n\n").trim();
  return t || null;
}

// A user-side message written by Firstmate rather than typed: shown as a labelled marker,
// never with the brief or record body.
// Firstmate input and its operational kind (a doorbell's kind comes from the record it names).
async function opKind(text, home) {
  const fm = firstmateInput(text);
  if (!fm) return { fm: null, kind: null };
  if (fm.via !== "record") return { fm, kind: fm.kind };
  const rec = await recordBody(home, fm.record);
  const k = rec && /^\u2063?FIRSTMATE_OP: v1 ([a-z-]+):/.exec(rec.text);
  // a doorbell whose record is gone may have been a brief: treat it as one, so it can only cut
  return { fm, kind: k ? k[1] : "launch-brief", unconfirmed: !k };
}

// Decide every Firstmate input after the session's first user message that is, or might be, a
// launch brief: "mine" only when it names this task's steering inbox, "other" for another task
// or when it cannot be confirmed, "pass" for a doorbell whose record shows a routine kind (so it
// stays harmless after the record expires). Known decisions are kept as they are.
async function briefDecisions(items, home, task, known) {
  const decisions = cleanBriefs(known), fresh = {};
  let first = true;
  for (const it of items) {
    if (it.role !== "user") continue;
    if (first) { first = false; continue; }
    if (decisions[it.line]) continue;
    const { fm, kind, unconfirmed } = await opKind(it.text, home);
    if (!fm) continue;
    let d;
    if (kind === "launch-brief") d = (await proveLaunch(it.text, home, task)) ? "mine" : "other";
    else if (fm.via === "record" && !unconfirmed) d = "pass";
    else continue;
    decisions[it.line] = d; fresh[it.line] = d;
  }
  return { decisions, fresh };
}

function firstmateInput(text) {
  const t = text.replace(/^\u2063/, "").trimStart();
  if (t.startsWith(OP_PREFIX)) {
    const kind = /^FIRSTMATE_OP: v1 ([a-z-]+):/.exec(t);
    return { kind: kind ? kind[1] : "operational", via: "inline" };
  }
  const bell = OP_DOORBELL.exec(text.trim());
  if (bell) return { kind: null, via: "record", record: bell[1] };
  if (STEER_DOORBELL.test(text.trim())) return { kind: "steering", via: "doorbell" };
  if (text.startsWith("[fm-from-firstmate]")) return { kind: "from-firstmate", via: "inline" };
  return null;
}

// ---------------------------------------------------------------- proof of ownership

async function recordBody(home, path) {
  const dir = join(home, "state", "operational-inbox");
  const name = basename(path);
  if (!/^[0-9a-z-]+\.msg$/.test(name)) return null;
  const okDirs = new Set([dir]);
  try { okDirs.add(join(await realpath(home), "state", "operational-inbox")); } catch {}
  if (!okDirs.has(path.slice(0, -(name.length + 1)))) return null;
  try {
    const st = await stat(join(dir, name));
    if (!st.isFile() || st.size > RECORD_MAX) return null;
    return { name, text: await readFile(join(dir, name), "utf8") };
  } catch { return null; }
}

async function inboxPaths(home, task) {
  const out = new Set([`${home}/state/${task}.inbox`]);
  try { out.add(`${await realpath(home)}/state/${task}.inbox`); } catch {}
  return out;
}

// The first visible user message must be Firstmate's launch brief naming this task's inbox.
async function proveLaunch(text, home, task) {
  if (!text) return null;
  let envelope = null, via = null;
  const t = text.replace(/^\u2063/, "").trimStart();
  if (t.startsWith(`${OP_PREFIX}launch-brief: `)) { envelope = t; via = "内联任务简报"; }
  else {
    const bell = OP_DOORBELL.exec(text.trim());
    if (!bell) return null;
    const rec = await recordBody(home, bell[1]);
    if (!rec) return null;
    const body = rec.text.replace(/^\u2063/, "");
    if (!body.startsWith(`${OP_PREFIX}launch-brief: `)) return null;
    envelope = body; via = `任务简报记录 ${rec.name.replace(/\.msg$/, "")}`;
  }
  const m = /Your steering inbox is `([^`\n]+)`/.exec(envelope);
  if (!m || !(await inboxPaths(home, task)).has(m[1])) return null;
  return via;
}

async function claudeIdentity(path, worktree) {
  let cwd = null, sessionId = null, firstUser = null;
  const st = await stat(path);
  for await (const [line] of lines(path, 0, Math.min(st.size, 64 * 1024 * 1024))) {
    const j = parse(line);
    if (!j) continue;
    if (!cwd && typeof j.cwd === "string") { cwd = j.cwd; sessionId = typeof j.sessionId === "string" ? j.sessionId : null; if (cwd !== worktree) return { mismatch: true }; }
    if (j.type === "user" && !j.isMeta && !j.isSidechain && !j.isCompactSummary && j.message) {
      const t = claudeUserText(j.message.content);
      if (t) { firstUser = t; break; }
    }
  }
  return cwd === worktree && firstUser ? { cwd, sessionId: sessionId || basename(path, ".jsonl"), firstUser } : null;
}

async function codexIdentity(path, worktree) {
  const head = parse(await firstLine(path));
  if (!head || head.type !== "session_meta" || !head.payload) return null;
  if (head.payload.cwd !== worktree) return { mismatch: true };
  const sessionId = String(head.payload.id || head.payload.session_id || basename(path, ".jsonl"));
  const st = await stat(path);
  let firstUser = null, fromItem = null, fromEvent = null;
  for await (const [line] of lines(path, 0, Math.min(st.size, 64 * 1024 * 1024))) {
    if (!line.includes("UserMessage") && !line.includes("user_message") && !line.includes('"role":"user"')) continue;
    const j = parse(line), p = j && j.payload;
    if (!p) continue;
    if (j.type === "event_msg" && p.type === "item_completed" && p.item && p.item.type === "UserMessage") { fromItem = codexUserText(p.item.content); if (fromItem) break; }
    if (j.type === "event_msg" && p.type === "user_message" && !fromEvent) fromEvent = codexUserText(p.message);
    if (j.type === "response_item" && p.type === "message" && p.role === "user" && !firstUser) firstUser = codexUserText(p.content);
  }
  const t = fromItem || fromEvent || firstUser;
  return t ? { cwd: worktree, sessionId, firstUser: t } : null;
}

// ---------------------------------------------------------------- transcript parsing (incremental)

const parsed = new Map(); // path -> { size, mtimeMs, offset, state }

function newState(engine) {
  return { engine, items: [], startedAt: null, model: null, lastAssistantId: null, codex: { item: [], event: [], resp: [] } };
}

function pushClaude(s, lineNo, j, home) {
  const at = iso(j.timestamp);
  if (at && !s.startedAt) s.startedAt = at;
  if (j.isSidechain || j.isMeta) return;
  if (j.isCompactSummary) { s.items.push({ line: lineNo, at, role: "marker", text: "上下文在此处压缩，此前原文保留在上方" }); s.lastAssistantId = null; return; }
  // input typed while the worker was busy reaches the transcript as a queued_command attachment
  const a = j.attachment;
  if (j.type === "attachment" && a && a.type === "queued_command" && typeof a.prompt === "string") {
    let t = claudeUserText(a.prompt);
    if (!t) return;
    if (a.commandMode === "bash") t = `! ${t}`;
    s.lastAssistantId = null;
    s.items.push({ line: lineNo, at, role: "user", text: t, queued: true });
    return;
  }
  const m = j.message;
  if (!m || typeof m !== "object") return;
  if (j.type === "user" && m.role === "user") {
    const t = claudeUserText(m.content);
    if (!t) return;
    s.lastAssistantId = null;
    if (/^\[Request interrupted by user/.test(t)) { s.items.push({ line: lineNo, at, role: "marker", text: "本轮已中断" }); return; }
    s.items.push({ line: lineNo, at, role: "user", text: t });
    return;
  }
  if (j.type === "assistant" && m.role === "assistant" && Array.isArray(m.content)) {
    if (m.model === "<synthetic>" || j.isApiErrorMessage) return;
    const t = m.content.filter(b => b && b.type === "text" && typeof b.text === "string").map(b => b.text).join("\n\n").trim();
    if (typeof m.model === "string") s.model = m.model;
    if (!t) return;
    const last = s.items[s.items.length - 1];
    if (m.id && s.lastAssistantId === m.id && last && last.role === "assistant") { last.text += `\n\n${t}`; return; }
    s.lastAssistantId = m.id || null;
    s.items.push({ line: lineNo, at, role: "assistant", text: t, model: typeof m.model === "string" ? m.model : null });
  }
}

function pushCodex(s, lineNo, j) {
  const p = j.payload;
  const at = iso(j.timestamp);
  if (!p || typeof p !== "object") return;
  if (j.type === "session_meta") { s.startedAt = iso(p.timestamp) || at; return; }
  if (j.type === "turn_context") { if (typeof p.model === "string") s.model = p.model; return; }
  if (j.type === "event_msg" && p.type === "item_completed" && p.item) {
    const it = p.item, when = iso(p.completed_at_ms) || at;
    if (it.type === "UserMessage") { const t = codexUserText(it.content); if (t) s.codex.item.push({ line: lineNo, at: when, role: "user", text: t }); }
    else if (it.type === "AgentMessage") { const t = codexAgentText(it.content); if (t) s.codex.item.push({ line: lineNo, at: when, role: "assistant", text: t, phase: it.phase || null }); }
    return;
  }
  if (j.type === "event_msg" && (p.type === "user_message" || p.type === "agent_message")) {
    const t = p.type === "user_message" ? codexUserText(p.message) : codexAgentText(p.message);
    if (t) s.codex.event.push({ line: lineNo, at, role: p.type === "user_message" ? "user" : "assistant", text: t });
    return;
  }
  if (j.type === "response_item" && p.type === "message" && (p.role === "user" || p.role === "assistant")) {
    const t = p.role === "user" ? codexUserText(p.content) : codexAgentText(p.content);
    if (t) s.codex.resp.push({ line: lineNo, at, role: p.role, text: t, phase: p.phase || null });
  }
}

async function readSession(path, engine) {
  const st = await stat(path);
  if (!st.isFile()) return null;
  let rec = parsed.get(path);
  if (!rec || st.size < rec.size || st.size > FILE_MAX) rec = { size: 0, mtimeMs: 0, offset: 0, lineNo: 0, state: newState(engine) };
  if (st.size > rec.offset && st.size <= FILE_MAX) {
    for await (const [line, end] of lines(path, rec.offset, st.size)) {
      rec.lineNo++;
      rec.offset = end;
      if (engine === "claude" && !/"type":"(user|assistant|queued_command)"/.test(line.slice(0, 4000)) && !line.includes('"isCompactSummary":true')) continue;
      const j = parse(line);
      if (!j) continue;
      if (engine === "claude") pushClaude(rec.state, rec.lineNo, j); else pushCodex(rec.state, rec.lineNo, j);
    }
  }
  rec.size = st.size; rec.mtimeMs = st.mtimeMs;
  parsed.set(path, rec);
  if (parsed.size > 40) parsed.delete(parsed.keys().next().value);
  const s = rec.state;
  const items = engine === "claude" ? s.items : (s.codex.item.length ? s.codex.item : s.codex.event.length ? s.codex.event : s.codex.resp);
  return { items, startedAt: s.startedAt || (items[0] && items[0].at) || iso(st.birthtimeMs) || null, model: s.model, tooBig: st.size > FILE_MAX };
}

// ---------------------------------------------------------------- discovery

async function listClaude(claudeRoot, worktree, sinceEpoch) {
  const dir = claudeProjectDir(claudeRoot, worktree);
  let names;
  try { names = await readdir(dir); } catch { return []; }
  const out = [];
  for (const n of names) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jsonl$/.test(n)) continue;
    const p = join(dir, n);
    try { const st = await stat(p); if (!st.isFile() || (sinceEpoch && st.mtimeMs / 1000 < sinceEpoch - 120)) continue; } catch { continue; }
    out.push(p);
  }
  return out;
}

async function listCodex(codexRoot, sinceEpoch) {
  const out = [];
  const start = sinceEpoch ? new Date((sinceEpoch - 86400) * 1000) : new Date(Date.now() - 30 * 86400000);
  const pad = n => String(n).padStart(2, "0");
  for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()); d.getTime() <= Date.now() + 86400000; d.setDate(d.getDate() + 1)) {
    const dir = join(codexRoot, "sessions", String(d.getFullYear()), pad(d.getMonth() + 1), pad(d.getDate()));
    let names; try { names = await readdir(dir); } catch { continue; }
    for (const n of names) if (/^rollout-[0-9T:-]+-[0-9a-f-]{36}\.jsonl$/.test(n)) out.push(join(dir, n));
  }
  try {
    const sinceName = `rollout-${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
    for (const n of await readdir(join(codexRoot, "archived_sessions"))) {
      if (/^rollout-[0-9T:-]+-[0-9a-f-]{36}\.jsonl$/.test(n) && n >= sinceName) out.push(join(codexRoot, "archived_sessions", n));
    }
  } catch {}
  const fresh = [];
  for (const p of out) {
    try { const st = await stat(p); if (st.isFile() && !(sinceEpoch && st.mtimeMs / 1000 < sinceEpoch - 120)) fresh.push(p); } catch {}
  }
  return fresh;
}

// `${task}\0${worktree}\0${path}` -> { size, result, final }. A session's directory and first user
// message never change, so a proof or a refusal on them is final; only "no first user message
// yet" is re-checked, and only when the file has grown.
const proofMemo = new Map();

async function prove(engine, path, worktree, home, task) {
  const key = `${task}\0${worktree}\0${path}`;
  let st; try { st = await stat(path); } catch { return null; }
  const memo = proofMemo.get(key);
  if (memo && (memo.final || memo.size === st.size)) return memo.result;
  let result = null, final = false;
  try {
    const id = engine === "claude" ? await claudeIdentity(path, worktree) : await codexIdentity(path, worktree);
    if (id && id.mismatch) final = true;
    else if (id) {
      final = true;
      const via = await proveLaunch(id.firstUser, home, task);
      if (via) result = { engine, path, sessionId: id.sessionId, cwd: worktree, via };
    }
  } catch { result = null; final = false; }
  proofMemo.set(key, { size: st.size, result, final });
  if (proofMemo.size > 5000) proofMemo.delete(proofMemo.keys().next().value);
  return result;
}

// Sessions of one task that can be proven now from its live task record (no message bodies read
// beyond each session's first user message).
async function discover(home, task, meta, r) {
  const out = [];
  if (!meta || !meta.worktree) return out;
  const engine = meta.harness === "claude" ? "claude" : meta.harness === "codex" ? "codex" : null;
  if (!engine) return out;
  const files = engine === "claude" ? await listClaude(r.claude, meta.worktree, meta.spawnEpoch) : await listCodex(r.codex, meta.spawnEpoch);
  for (const f of files) {
    const p = await prove(engine, f, meta.worktree, home, task);
    if (p) out.push(p);
  }
  return out;
}

// ---------------------------------------------------------------- proven-mapping cache

async function loadMap(appDir) {
  try {
    const j = JSON.parse(await readFile(join(appDir, "var", "conversation-map.json"), "utf8"));
    return j && j.version === 1 && j.tasks && typeof j.tasks === "object" ? j : { version: 1, tasks: {} };
  } catch { return { version: 1, tasks: {} }; }
}

async function saveMap(appDir, map) {
  const dir = join(appDir, "var");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = join(dir, `.conversation-map.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
  await writeFile(tmp, JSON.stringify(map, null, 1), { mode: 0o600 });
  await rename(tmp, join(dir, "conversation-map.json"));
}

// Every write goes through this one queue and re-reads the file first, so concurrent requests
// and the background pass merge instead of overwriting each other. Entries are only ever added
// (deduplicated by path) and a brief decision, once stored, is never changed; the file holds
// metadata only (paths, ids, line numbers, "mine"/"other"), never message text.
let mapQueue = Promise.resolve();
const BRIEF_LINE = /^\d{1,9}$/;
function cleanBriefs(b) {
  const out = {};
  if (b && typeof b === "object") for (const k of Object.keys(b)) if (BRIEF_LINE.test(k) && (b[k] === "mine" || b[k] === "other" || b[k] === "pass")) out[k] = b[k];
  return out;
}
function rememberProven(appDir, byTask, at) {
  const run = mapQueue.then(async () => {
    const map = await loadMap(appDir);
    let changed = 0;
    for (const [task, list] of byTask) {
      const cur = Array.isArray(map.tasks[task]) ? map.tasks[task] : [];
      const byPath = new Map(cur.map(e => [e && e.path, e]));
      for (const e of list) {
        const add = cleanBriefs(e.briefs);
        const old = byPath.get(e.path);
        if (old) {
          const merged = { ...add, ...cleanBriefs(old.briefs) };
          if (Object.keys(merged).length !== Object.keys(cleanBriefs(old.briefs)).length) { old.briefs = merged; changed++; }
          continue;
        }
        const entry = { engine: e.engine, path: e.path, sessionId: String(e.sessionId || ""), cwd: e.cwd || null, via: e.via || null, provenAt: e.provenAt || at };
        if (Object.keys(add).length) entry.briefs = add;
        cur.push(entry); byPath.set(e.path, entry); changed++;
      }
      if (cur.length) map.tasks[task] = cur;
    }
    if (changed) await saveMap(appDir, map);
    return changed;
  });
  mapQueue = run.catch(() => {});
  return run;
}

function cachedOk(e, r) {
  if (!e || typeof e !== "object" || typeof e.path !== "string" || !ENGINE[e.engine]) return false;
  const base = e.engine === "claude" ? join(r.claude, "projects") + "/" : join(r.codex) + "/";
  return e.path.startsWith(base) && !e.path.includes("/../") && e.path.endsWith(".jsonl");
}

// ---------------------------------------------------------------- page assembly

// The user's own words for this task from the already-authorized /api/context object: the
// original request (intent), answers recorded in the task record, the question they answered,
// submissions from this page and Firstmate's inbox replies to them. Not Firstmate's steering
// bodies, not the brief/envelope, not worker status lines. Items without a real timestamp keep
// at=null (never invented) and sit at the top, in record order.
const DESK_SOURCE = { message: "网页续聊", answer: "网页答复", "new-task": "网页发起任务", reconcile: "网页请求核实" };
const ROLE_NOTE = "captain = 本人原话；firstmate = Firstmate；assistant = 工人引擎；user = 工人终端里的直接输入；desk = Mach 代发；marker = 会话标记";
const REPLY_SPLIT = /；Firstmate 回复：/;
function contextItems(context) {
  const out = [];
  const seen = new Set();
  const norm = t => t.replace(/\s+/g, " ").trim();
  // record items repeat the same words (intent vs notes) and collapse by text; a page submission
  // is its own delivery even when its words repeat, so it collapses only by its request id
  const add = (it, rid) => {
    if (!it.text) return;
    const key = rid ? `rid|${rid}|${it.role}` : `${it.role}|${norm(it.text)}`;
    if (seen.has(key) || (!rid && seen.has(`*|${norm(it.text)}`))) return;
    seen.add(key); if (!rid) seen.add(`*|${norm(it.text)}`);
    out.push({ id: `k-${hash(`${it.source}|${rid || ""}|${it.at || ""}|${it.text}`)}`, ...it, ...(rid && it.role !== "firstmate" ? { requestId: rid } : {}) });
  };
  const ridOf = e => e && e.receipt && typeof e.receipt.requestId === "string" && /^desk-[a-z0-9-]{8,64}$/.test(e.receipt.requestId) ? e.receipt.requestId : null;
  const intent = typeof context.intent === "string" ? redact(context.intent, 8000).trim() : "";
  if (intent) add({ at: null, role: "captain", author: "本人", source: "需求原文", note: "取自任务记录中的本人原文，记录未注明时间", text: intent });
  for (const e of Array.isArray(context.events) ? context.events : []) {
    if (!e || typeof e.kind !== "string") continue;
    const at = iso(e.at);
    if (e.kind === "intent") continue; // same words as context.intent
    if (e.kind === "call" && e.author === "Firstmate") {
      add({ at, role: "firstmate", author: "Firstmate", source: "待你定的问题", text: redact(String(e.text || ""), 8000).trim() });
      continue;
    }
    if (e.kind === "note" && e.author === "本人") {
      add({ at, role: "captain", author: "本人", source: "本人答复（任务记录）", text: redact(String(e.text || ""), 8000).trim() });
      continue;
    }
    if (e.kind === "reply" && e.author === "Firstmate") {
      add({ at, role: "firstmate", author: "Firstmate", source: "收件回复", text: redact(String(e.text || ""), 8000).trim() }, ridOf(e));
      continue;
    }
    if (!e.kind.startsWith("submission:")) continue;
    const kind = e.kind.slice("submission:".length);
    const raw = typeof e.body === "string" && e.body.trim() ? e.body : String(e.text || "");
    let [mine, reply] = raw.split(REPLY_SPLIT);
    // "网页消息（已送达，等待处理）：原话" -> the user's own words; the label is the receipt
    const words = /^[^（\n]{2,16}（[^）\n]{0,60}）：([\s\S]+)$/.exec(mine);
    if (words) mine = words[1];
    if (typeof e.reply === "string" && e.reply.trim()) reply = e.reply;
    else if (e.reply && typeof e.reply.body === "string") reply = e.reply.body;
    add({ at, role: kind === "reconcile" ? "desk" : "captain", author: kind === "reconcile" ? "Mach" : "本人", source: DESK_SOURCE[kind] || "网页提交",
      delivery: receiptOf(e), text: redact(mine, 8000).trim() }, ridOf(e));
    if (reply && reply.trim()) add({ at, role: "firstmate", author: "Firstmate", source: "收件回复", text: redact(reply, 8000).trim() }, ridOf(e));
  }
  return out;
}

// The real receipt as Firstmate's inbox reports it; never upgraded here.
function receiptOf(e) {
  const r = e && e.receipt && typeof e.receipt === "object" ? e.receipt : null;
  // What came of it, once Firstmate has recorded that.
  if (r && r.result && /^(doing|done|none|failed)$/.test(r.result.state) && typeof r.result.text === "string") return { state: "result-" + r.result.state, label: redact(r.result.text, 200) };
  const state = r && typeof r.state === "string" && /^[a-z-]{1,24}$/.test(r.state) ? r.state : null;
  const label = r && typeof r.label === "string" ? redact(r.label, 80) : typeof e.label === "string" ? redact(e.label, 80) : null;
  return state || label ? { state, label } : null;
}

function label(item, engine, session) {
  const base = { id: item.id, at: item.at || null, role: item.role, session };
  if (item.role === "assistant") return { ...base, author: ENGINE[engine], model: item.model || null, phase: item.phase === "commentary" ? "过程说明" : item.phase === "final_answer" ? "最终回复" : null };
  if (item.role === "marker") return { ...base, author: null };
  return base;
}

// Background pass, for the server to call on a timer: for every task that is still live in THIS
// home (a state/<task>.meta exists, the task is in data/backlog.md and org.json does not exclude
// it), prove and remember its sessions so the conversation stays readable after teardown even if
// nobody opened it. Reads no secondmate homes, stores metadata only, never message text.
// Overlapping calls share one run; calls closer than `minIntervalMs` apart are skipped.
let activeRun = null, activeAt = 0;
export function rememberActive({ home, appDir, roots: rootOpts, minIntervalMs = 60_000 } = {}) {
  if (activeRun) return activeRun;
  if (Date.now() - activeAt < minIntervalMs) return Promise.resolve({ ok: true, skipped: true });
  activeRun = (async () => {
    const at = new Date().toISOString();
    if (typeof home !== "string" || !isAbsolute(home) || typeof appDir !== "string" || !isAbsolute(appDir)) return { ok: false, error: "服务配置无效" };
    const r = roots(rootOpts);
    let live;
    try { live = new Set(parseBacklog(await readFile(join(home, "data", "backlog.md"), "utf8")).map(t => t.id)); }
    catch { return { ok: false, error: "待办无法读取" }; }
    let org;
    try { org = await loadOrg(join(appDir, "config", "org.json")); } catch { return { ok: false, error: "org.json 无法读取，排除名单未知" }; }
    let names = [];
    try { names = await readdir(join(home, "state")); } catch { return { ok: false, error: "state 无法读取" }; }
    const byTask = [];
    const map = await loadMap(appDir);
    let tasks = 0;
    for (const n of names) {
      if (!n.endsWith(".meta")) continue;
      const task = n.slice(0, -5);
      if (!TASK_ID_RE.test(task) || !live.has(task) || org.isExcluded(task)) continue;
      const meta = await readMeta(home, task);
      if (!meta || !meta.worktree || !ENGINE[meta.harness]) continue;
      tasks++;
      try {
        const known = new Map((Array.isArray(map.tasks[task]) ? map.tasks[task] : []).filter(e => cachedOk(e, r)).map(e => [e.path, e]));
        const out = [];
        for (const p of await discover(home, task, meta, r)) if (!known.has(p.path)) { known.set(p.path, p); out.push(p); }
        // settle hand-off verdicts now, while the doorbell records can still be read
        for (const e of known.values()) {
          const s = await readSession(e.path, e.engine).catch(() => null);
          if (!s) continue;
          const { fresh } = await briefDecisions(s.items, home, task, e.briefs);
          if (Object.keys(fresh).length) out.push({ ...e, briefs: fresh });
        }
        if (out.length) byTask.push([task, out]);
      } catch {}
    }
    const added = byTask.length ? await rememberProven(appDir, byTask, at) : 0;
    return { ok: true, at, tasks, added };
  })().catch(() => ({ ok: false, error: "后台整理失败" })).finally(() => { activeRun = null; activeAt = Date.now(); });
  return activeRun;
}

export async function readConversation({ home, appDir, task, context, before = null, roots: rootOpts } = {}) {
  const generatedAt = new Date().toISOString();
  const fail = (httpStatus, error) => ({ schema: SCHEMA, ok: false, httpStatus, error, task: typeof task === "string" ? task : null, generatedAt });
  if (typeof task !== "string" || !TASK_ID_RE.test(task)) return fail(400, "任务编号无效");
  if (typeof home !== "string" || !isAbsolute(home) || typeof appDir !== "string" || !isAbsolute(appDir)) return fail(500, "服务配置无效");
  if (!context || context.task !== task) return fail(404, "没有这个已登记任务");
  let cursor = null;
  if (before !== null && before !== undefined && before !== "") {
    const m = typeof before === "string" && BEFORE_RE.exec(before);
    if (!m) return fail(400, "分页参数无效");
    cursor = { at: m[1], seq: Number(m[2]) };
  }
  const r = roots(rootOpts);
  const meta = await readMeta(home, task);
  const map = await loadMap(appDir);
  const gaps = [];

  // 1) proven sessions: remembered ones plus whatever the live task record lets us prove now
  const proven = new Map();
  for (const e of Array.isArray(map.tasks[task]) ? map.tasks[task] : []) if (cachedOk(e, r)) proven.set(e.path, e);
  const unsupported = meta && meta.harness && !ENGINE[meta.harness] ? meta.harness : null;
  const fresh = (await discover(home, task, meta, r)).filter(p => !proven.has(p.path));
  for (const p of fresh) proven.set(p.path, p);
  if (fresh.length) {
    try { await rememberProven(appDir, [[task, fresh]], generatedAt); }
    catch { gaps.push({ code: "cache-unsaved", text: "本次确认的会话对应关系未能保存，任务结束后可能无法恢复。" }); }
  }

  // 2) read each proven session
  const sessions = [];
  const decided = [];
  const items = [];
  let si = 0;
  const ordered = [];
  for (const e of proven.values()) {
    let s = null;
    try { s = await readSession(e.path, e.engine); } catch { s = null; }
    if (!s) { gaps.push({ code: "session-missing", text: `${ENGINE[e.engine]} 会话 ${String(e.sessionId).slice(0, 8)} 曾证实属于本任务，但记录文件已不在本机。` }); continue; }
    ordered.push({ e, s });
  }
  ordered.sort((a, b) => (a.s.startedAt || FAR).localeCompare(b.s.startedAt || FAR));
  for (const { e, s } of ordered) {
    si++;
    const short = String(e.sessionId || "").replace(/[^0-9a-f-]/gi, "").slice(0, 8) || `s${si}`;
    if (s.tooBig) gaps.push({ code: "session-too-big", text: `会话 ${short} 超过 ${FILE_MAX / 1048576} MB，仅显示可读取的部分。` });
    // every later launch brief in the session is a hand-off point: only one that names this
    // task's inbox keeps the thread visible; another task's, or one that can no longer be
    // confirmed, hides everything after it (decisions are remembered, so they never flip later)
    const { decisions, fresh } = await briefDecisions(s.items, home, task, e.briefs);
    if (Object.keys(fresh).length) decided.push([task, [{ ...e, briefs: fresh }]]);
    let firstUserSeen = false, mine = true, last = null, count = 0, cut = 0;
    for (const it of s.items) {
      const id = `${e.engine === "claude" ? "c" : "x"}${short}-${it.line}`;
      const seq = si * 1e9 + it.line;
      const at = it.at || s.startedAt || FAR;
      let out;
      if (it.role === "user") {
        const op = await opKind(it.text, home);
        const fm = op.fm;
        const later = firstUserSeen;
        firstUserSeen = true;
        const verdict = later && fm ? decisions[it.line] || (op.kind === "launch-brief" ? "other" : "pass") : null;
        const kind = verdict === "pass" && op.unconfirmed ? "operational" : op.kind;
        if (verdict === "mine" || verdict === "other") {
          if (verdict === "other") {
            if (mine) {
              cut++;
              items.push({ id: `${id}-cut`, role: "marker", session: short, at: it.at || null, text: "该会话在此处收到另一份任务简报（或无法确认归属的简报），后续内容不属于本任务，未显示", _at: at, _seq: seq });
            }
            mine = false;
            continue;
          }
          if (!mine) items.push({ id: `${id}-resume`, role: "marker", session: short, at: it.at || null, text: "本任务的简报再次出现，从此处继续显示", _at: at, _seq: seq - 0.5 });
          mine = true;
        }
        if (!mine) continue;
        if (fm) {
          const text = kind === "steering" ? "Firstmate 提示：收件箱中有本任务的新指令（正文见“任务记录”）。"
            : kind === "launch-brief" ? (later ? "Firstmate 重新投递了本任务的简报（原文见“任务记录”）。" : "Firstmate 投递了任务简报，本次会话由此开始（原文见“任务记录”）。")
            : `${OP_KIND_LABEL[kind] || "Firstmate 运行提示"}（内容不在此显示）。`;
          out = { ...label({ ...it, id }, e.engine, short), role: "firstmate", author: "Firstmate", kind, text };
        } else {
          out = { ...label({ ...it, id }, e.engine, short), author: "终端输入", note: "在执行端终端直接输入，来自本人或由 Firstmate 转发", text: redact(it.text, MSG_MAX) };
        }
      } else {
        if (!mine) continue;
        out = { ...label({ ...it, id }, e.engine, short), text: it.role === "marker" ? it.text : redact(it.text, MSG_MAX) };
      }
      if (out.text && out.text.length >= MSG_MAX) out.truncated = true;
      items.push({ ...out, _at: at, _seq: seq });
      last = it.at || last; count++;
    }
    if (cut) gaps.push({ code: "foreign-brief", text: `${ENGINE[e.engine]} 会话 ${short} 中途收到不属于本任务（或无法确认归属）的任务简报，其后内容未显示。` });
    sessions.push({ id: short, engine: ENGINE[e.engine], model: s.model || null, startedAt: s.startedAt, lastAt: last, messages: count, proof: e.via || "已证实", cut: cut > 0 });
  }
  if (decided.length) { try { await rememberProven(appDir, decided, generatedAt); } catch {} }

  // 3) the user's own words from the task record and this page; untimed ones open the thread
  let d = 0;
  for (const it of contextItems(context)) items.push({ ...it, _at: it.at || EARLY, _seq: 9e14 + d++ });
  items.sort((a, b) => a._at === b._at ? a._seq - b._seq : a._at < b._at ? -1 : 1);

  // 4) gaps the page must state plainly
  const engineName = sessions[0] ? sessions[0].engine : meta && ENGINE[meta.harness] || null;
  if (unsupported) gaps.push({ code: "unsupported-engine", text: `该任务的执行端为 ${redact(unsupported, 40)}，目前仅支持读取 Claude Code 和 Codex 的对话。` });
  if (!sessions.length && !unsupported) {
    if (!meta) gaps.push({ code: "no-mapping", text: "该任务已结束或尚未派工，Firstmate 未保留其与执行端会话的对应记录，本页也未读取过相关会话，因此无法确认哪段对话属于该任务。原始任务记录仍可查看。" });
    else if (!meta.worktree) gaps.push({ code: "no-worktree", text: "任务记录未注明工作目录，无法找到相应会话。" });
    else gaps.push({ code: "no-proven-session", text: "在该任务的工作目录中未找到以本任务简报开头的会话（执行端可能尚未启动，或会话记录不在本机）。" });
  } else if (meta === null && sessions.length) {
    gaps.push({ code: "from-cache", text: "任务已结束，以下为本页此前确认过的会话。结束后如有新会话，此处不显示。" });
  }

  // 5) page: newest first window, returned oldest-first
  let end = items.length;
  if (cursor) {
    end = 0;
    while (end < items.length && (items[end]._at < cursor.at || (items[end]._at === cursor.at && items[end]._seq < cursor.seq))) end++;
  }
  let start = end, chars = 0;
  while (start > 0 && end - start < PAGE_ITEMS) {
    const len = (items[start - 1].text || "").length;
    if (end - start >= 1 && chars + len > PAGE_CHARS) break;
    chars += len; start--;
  }
  const page = items.slice(start, end);
  const nextBefore = start > 0 ? `${items[start]._at}~${items[start]._seq}` : null;
  const status = sessions.length ? (gaps.some(g => ["session-missing", "session-too-big", "foreign-brief"].includes(g.code)) ? "partial" : "ok") : "none";
  return {
    schema: SCHEMA, ok: true, task, title: typeof context.title === "string" ? context.title : task, generatedAt,
    status, engine: engineName, live: !!meta,
    scope: "顶部为任务记录中的本人原文与答复，其后为可确认属于本任务的会话中的用户消息与助手回复，以及本页发出的消息和 Firstmate 的收件回复。工具调用与输出、推理过程、系统与开发者提示、子代理和其他会话均不显示，文本已脱敏。",
    roles: ROLE_NOTE,
    sessions, gaps,
    messages: page.map(({ _at, _seq, ...m }) => m),
    page: { total: items.length, from: start, to: end, before: cursor ? before : null, nextBefore, hasMore: start > 0 },
  };
}
