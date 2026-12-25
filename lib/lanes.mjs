// Read-only view of Firstmate worker lanes: state/<task>.status and state/<task>.meta.
// The whole status log is folded (not a tail) so an early unresolved key is never missed;
// any file that cannot be read is reported, never silently skipped.
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { TASK_ID_RE } from "./privacy.mjs";

const META_KEYS = new Set(["harness", "model", "effort", "kind", "backend", "dispatch_override"]);
const MAX_STATUS_BYTES = 4 * 1024 * 1024;

export function parseStatusLine(line) {
  const m = /^([a-z][a-z-]*)((?: \[[^\]]*\])*): ?(.*)$/s.exec(line);
  if (!m) return null;
  const tags = {};
  for (const t of m[2].matchAll(/\[([a-z-]+)=([^\]]*)\]/g)) tags[t[1]] = t[2];
  const at = /^\d+$/.test(tags.at || "") ? Number(tags.at) : null;
  return { state: m[1], key: tags.key || null, wait: tags.wait || null, at, text: m[3] };
}

// open: needs-decision / blocked entries whose key has no later `resolved`.
// trackedBy: `captain-held [key=K]: tracked by <task>` names the backlog task that carries K.
export function foldStatus(lines) {
  const entries = lines.map(parseStatusLine).filter(Boolean);
  const open = new Map();
  const tracked = new Map();
  let lastResolved = null;
  for (const e of entries) {
    const k = e.key || "(unkeyed)";
    if (e.state === "needs-decision" || e.state === "blocked") { open.set(k, e); tracked.delete(k); }
    else if (e.state === "resolved") { open.delete(k); tracked.delete(k); lastResolved = e; }
    else if (e.state === "captain-held") {
      const m = /tracked by ([a-z0-9][a-z0-9._-]{0,79})/.exec(e.text);
      if (m) tracked.set(k, m[1]);
    }
  }
  const verdicts = entries.filter(e => !["resolved", "captain-held"].includes(e.state));
  const lastVerdict = verdicts.length ? verdicts[verdicts.length - 1] : null;
  const openList = [...open.entries()].map(([k, e]) => ({ ...e, trackedBy: tracked.get(k) || null }));
  return { last: entries[entries.length - 1] || null, lastVerdict, lastResolved, open: openList, count: entries.length };
}

export function parseMeta(text) {
  const meta = {};
  for (const line of text.split("\n")) {
    const i = line.indexOf("=");
    if (i <= 0) continue;
    const k = line.slice(0, i);
    if (META_KEYS.has(k)) meta[k] = line.slice(i + 1);
  }
  return meta;
}

export async function readLanes(stateDir) {
  const names = await readdir(stateDir);
  const ids = new Set();
  for (const n of names) {
    const m = /^(.+)\.(status|meta)$/.exec(n);
    if (m && TASK_ID_RE.test(m[1])) ids.add(m[1]);
  }
  const lanes = [];
  const errors = [];
  for (const id of ids) {
    const lane = { id, meta: {}, status: null, updatedAt: null };
    if (names.includes(`${id}.meta`)) {
      try { lane.meta = parseMeta(await readFile(join(stateDir, `${id}.meta`), "utf8")); }
      catch (e) { errors.push(`${id}.meta: ${e.code || "unreadable"}`); }
    }
    if (names.includes(`${id}.status`)) {
      try {
        const p = join(stateDir, `${id}.status`);
        const st = await stat(p);
        if (st.size > MAX_STATUS_BYTES) throw Object.assign(new Error("too large"), { code: "TOO_LARGE" });
        lane.status = foldStatus((await readFile(p, "utf8")).split("\n").filter(Boolean));
        lane.updatedAt = st.mtimeMs;
      } catch (e) { errors.push(`${id}.status: ${e.code || "unreadable"}`); lane.error = true; }
    }
    lanes.push(lane);
  }
  lanes.errors = errors;
  return lanes;
}
