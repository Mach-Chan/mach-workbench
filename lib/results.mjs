// What came of each answer, message or submitted task: data/mach-results/results.jsonl, written by
// Firstmate with add.py. One JSON object per line, several lines for one note are allowed and the last
// one counts. Mach only reads this file.
import { readFile, stat } from "node:fs/promises";
import { clean, redact, TASK_ID_RE, NOTE_ID_RE } from "./privacy.mjs";

export const RESULT_WORD = { doing: "处理中", done: "已完成", none: "无须操作", failed: "未完成" };
export const isClosing = state => state === "done" || state === "none";
const MAX_BYTES = 4 * 1024 * 1024;

function parseLine(line) {
  let j;
  try { j = JSON.parse(line); } catch { return null; }
  if (!j || typeof j !== "object" || Array.isArray(j)) return null;
  if (typeof j.note !== "string" || !NOTE_ID_RE.test(j.note) || !Object.hasOwn(RESULT_WORD, j.state) || typeof j.text !== "string") return null;
  const ms = typeof j.at === "string" ? Date.parse(j.at) : NaN;
  if (!Number.isFinite(ms)) return null;
  const text = redact(clean(j.text, 400), 200).replace(/\s+/g, " ").trim();
  if (!text) return null;
  return { note: j.note, task: typeof j.task === "string" && TASK_ID_RE.test(j.task) ? j.task : null, state: j.state, text, at: new Date(ms).toISOString() };
}

// byNote: note id -> newest record. errors: numbers of the lines that could not be read; the others count.
export function parseResults(text) {
  const byNote = new Map(), errors = [];
  String(text).split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    const r = parseLine(line);
    if (r) byNote.set(r.note, r); else errors.push(i + 1);
  });
  return { byNote, errors };
}

export async function readResults(path) {
  let st;
  try { st = await stat(path); }
  catch (e) { throw new Error(e.code === "ENOENT" ? "处理结果文件不存在" : "处理结果文件无法读取"); }
  if (!st.isFile() || st.size > MAX_BYTES) throw new Error("处理结果文件无法读取");
  return parseResults(await readFile(path, "utf8"));
}
