// Which submitted tasks the user has taken off the lists: var/marks.json (atomic write, mode 600), every
// change also appended to var/marks-history.jsonl. A mark only changes what Mach lists. The inbox note,
// the backlog line and the report stay as they are.
//   withdrawn: not accepted yet, Firstmate was told not to start it
//   removed:   accepted but not to be found, or refused
//   restored:  one of the two was undone; `was` says which
import { readFile, writeFile, rename, appendFile, mkdir, chmod } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { REQ_ID_RE, NOTE_ID_RE } from "./privacy.mjs";

export const MARK_OF = { withdraw: "withdrawn", remove: "removed", restore: "restored" };
const KINDS = new Set(Object.values(MARK_OF));
const KEEP_OPS = 500;

function bad(msg, status) { return Object.assign(new Error(msg), { status }); }
const isTime = v => typeof v === "string" && Number.isFinite(Date.parse(v));

function check(j) {
  if (!j || typeof j !== "object" || !Number.isInteger(j.version) || j.version < 1 || !j.marks || typeof j.marks !== "object" || Array.isArray(j.marks) || !Array.isArray(j.ops)) throw new Error("撤回与移出记录无法读取");
  const marks = {};
  for (const [id, m] of Object.entries(j.marks)) {
    if (!REQ_ID_RE.test(id) || !m || !KINDS.has(m.kind) || !isTime(m.at)) throw new Error("撤回与移出记录无法读取");
    marks[id] = { kind: m.kind, at: m.at, ...(KINDS.has(m.was) ? { was: m.was } : {}), ...(isTime(m.wasAt) ? { wasAt: m.wasAt } : {}), ...(NOTE_ID_RE.test(m.noteId || "") ? { noteId: m.noteId } : {}) };
  }
  return { version: j.version, marks, ops: j.ops.filter(o => o && REQ_ID_RE.test(o.id || "") && REQ_ID_RE.test(o.target || "") && Object.hasOwn(MARK_OF, o.action)) };
}

// One queue per file, whoever opened the store: two requests at the same time never lose one of the two.
const queues = new Map();

export function makeMarkStore({ varDir }) {
  const file = join(varDir, "marks.json"), hist = join(varDir, "marks-history.jsonl");

  async function read() {
    let raw;
    try { raw = await readFile(file, "utf8"); }
    catch (e) { if (e.code === "ENOENT") return { version: 1, marks: {}, ops: [] }; throw new Error("撤回与移出记录无法读取"); }
    let j;
    try { j = JSON.parse(raw); } catch { throw new Error("撤回与移出记录无法读取"); }
    return check(j);
  }

  // Runs `fn` alone. A file that cannot be read is never replaced: read() throws first.
  function alone(fn) {
    const run = (queues.get(file) || Promise.resolve()).then(fn);
    queues.set(file, run.catch(() => {}));
    return run;
  }

  // The same request id asks for the same thing: done already, nothing is written again.
  function prior(state, op) {
    const o = state.ops.find(x => x.id === op.id);
    if (!o) return null;
    if (o.target !== op.target || o.action !== op.action) throw bad("该请求编号已用于其他操作，本次未执行。请刷新页面后重试。", 409);
    return state.marks[op.target] || null;
  }

  async function write(cur, op, noteId) {
    const at = new Date().toISOString(), old = cur.marks[op.target];
    const mark = { kind: MARK_OF[op.action], at, ...(op.action === "restore" && old ? { was: old.kind, wasAt: old.at } : {}), ...(noteId ? { noteId } : {}) };
    const next = { version: cur.version + 1, savedAt: at, marks: { ...cur.marks, [op.target]: mark }, ops: [...cur.ops, op].slice(-KEEP_OPS) };
    await mkdir(varDir, { recursive: true, mode: 0o700 });
    const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
    await writeFile(tmp, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
    await rename(tmp, file);
    await appendFile(hist, JSON.stringify({ at, ...op, ...(noteId ? { noteId } : {}) }) + "\n", { mode: 0o600 }).catch(() => {});
    await chmod(hist, 0o600).catch(() => {});
    return mark;
  }

  return { read, alone, prior, write, file };
}
