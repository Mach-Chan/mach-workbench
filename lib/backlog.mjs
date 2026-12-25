// Read-only parser for a Firstmate markdown backlog (data/backlog.md).
// It never writes; holds are decoded with the same fm-hold-v1 contract as
// bin/fm-hold-reason-lib.sh (base64 UTF-8, round-trip checked).
import { readFile } from "node:fs/promises";

const SECTION = { "in flight": "in_flight", queued: "queued", done: "done" };

export function decodeHoldReason(value) {
  if (typeof value !== "string" || !value.startsWith("fm-hold-v1:")) return value;
  const payload = value.slice("fm-hold-v1:".length);
  const bytes = Buffer.from(payload, "base64");
  if (bytes.toString("base64") !== payload) return value;
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (text.includes("\uFFFD")) return value;
  return text;
}

function parseHead(line) {
  const m = /^- \[( |x)\] (\S+) - (.*)$/.exec(line);
  if (!m) return null;
  const task = { id: m[2], checked: m[1] === "x", annotations: {}, notes: [], origin: null, holdOrigin: null, holdSetAt: null };
  let rest = m[3];
  // peel "(key: value)" annotations from the right; stop at anything unknown
  for (;;) {
    const a = /\s\(([^()]*)\)$/.exec(rest);
    if (!a) break;
    const inner = a[1];
    let k = null, v = null;
    let mm;
    if ((mm = /^(repo|kind|hold|hold-kind|hold-until): (.*)$/s.exec(inner))) { k = mm[1]; v = mm[2]; }
    else if ((mm = /^(since|reported|done) (.*)$/s.exec(inner))) { k = mm[1]; v = mm[2]; }
    else if (/^[A-Za-z0-9._\/-]+\.(md|html|png|txt|json)$/.test(inner)) { k = "report"; v = inner; }
    else break;
    if (!(k in task.annotations)) task.annotations[k] = v;
    rest = rest.slice(0, a.index);
  }
  task.title = rest.trim();
  return task;
}

export function parseBacklog(text) {
  const tasks = [];
  let section = null;
  let cur = null;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\r$/, "");
    const h = /^## (.+)$/.exec(line);
    if (h) { section = SECTION[h[1].trim().toLowerCase()] || "other"; cur = null; continue; }
    if (line.startsWith("- [")) {
      cur = parseHead(line);
      if (cur) { cur.section = section; tasks.push(cur); }
      continue;
    }
    if (cur && /^  \S/.test(line)) {
      const t = line.slice(2);
      let mm;
      if ((mm = /^Captain hold origin: (\S+)/.exec(t))) cur.holdOrigin = mm[1];
      else if ((mm = /^Origin: (\S+)/.exec(t))) cur.origin = mm[1];
      else if ((mm = /^Captain hold set: (\S+)/.exec(t))) cur.holdSetAt = mm[1];
      else if (cur.notes.length < 12) cur.notes.push(t);
    }
  }
  return tasks.map(normalize);
}

function normalize(t) {
  const a = t.annotations;
  const hold = a.hold !== undefined ? decodeHoldReason(a.hold) : null;
  return {
    id: t.id,
    title: t.title,
    section: t.section,
    state: t.section === "done" || t.checked ? "done" : t.section === "in_flight" ? "in_flight" : "queued",
    repo: a.repo || null,
    kind: a.kind || null,
    since: a.since || null,
    reported: a.reported || null,
    report: a.report || null,
    holdReason: hold,
    holdKind: hold !== null ? (a["hold-kind"] || null) : null,
    holdUntil: a["hold-until"] || null,
    holdSetAt: t.holdSetAt,
    origin: t.holdOrigin || t.origin || null,
    notes: t.notes,
  };
}

export async function readBacklog(path) {
  const text = await readFile(path, "utf8");
  return parseBacklog(text);
}

// A captain call is live when it is held for the captain and not deferred to a later day.
export function holdStatus(task, today) {
  if (!task.holdReason || task.state === "done") return "none";
  if (task.holdKind !== "captain") return "other-hold";
  if (task.holdUntil && /^\d{4}-\d{2}-\d{2}/.test(task.holdUntil) && task.holdUntil.slice(0, 10) > today) return "deferred";
  return "live";
}
