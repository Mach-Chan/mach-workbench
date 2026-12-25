// Task context for one registered Firstmate task: intent, events, report, links, artifacts.
// Read-only. Only tasks registered in the backlog (or its done archive) are served, and only
// files inside that task's own data folder pass the artifact whitelist.
import { readFile, readdir, stat, realpath, lstat, open } from "node:fs/promises";
import { constants as FS } from "node:fs";
import { join, extname, sep } from "node:path";
import { parseBacklog } from "./backlog.mjs";
import { foldStatus, parseStatusLine } from "./lanes.mjs";
import { redact, clean, TASK_ID_RE } from "./privacy.mjs";
import { loadOrg } from "./org.mjs";

// Sentences that are repeated in every brief or steering message and are never part of the intent.
// Add your own here, one regular expression per sentence.
const SCAFFOLD = [
  /脚本(?:一律)?先用写文件工具落成文件，?再(?:用一条)?单一用途命令执行[^。]*。/g,
  /禁止(?: heredoc、)?内联(?:多行)?脚本、串接多用途。/g,
];
export function stripScaffold(text) {
  let t = text || "";
  for (const re of SCAFFOLD) t = t.replace(re, "");
  return t.replace(/\n{3,}/g, "\n\n").trim();
}

export function briefIntent(text) {
  const m = /^## Captain's intent\s*\n([\s\S]*?)(?=^#{1,2} )/m.exec(text || "");
  return m ? m[1].trim() : "";
}

const ART_EXT = {
  ".md": ["text/plain; charset=utf-8", "inline", "text"], ".txt": ["text/plain; charset=utf-8", "inline", "text"],
  ".csv": ["text/plain; charset=utf-8", "inline", "text"],
  ".png": ["image/png", "inline", "image"], ".jpg": ["image/jpeg", "inline", "image"], ".jpeg": ["image/jpeg", "inline", "image"],
  ".gif": ["image/gif", "inline", "image"], ".webp": ["image/webp", "inline", "image"],
  ".pdf": ["application/pdf", "inline", "pdf"],
  ".html": ["application/octet-stream", "attachment", "html"], ".svg": ["application/octet-stream", "attachment", "svg"],
  ".xlsx": ["application/octet-stream", "attachment", "file"], ".docx": ["application/octet-stream", "attachment", "file"],
  ".pptx": ["application/octet-stream", "attachment", "file"],
};
// Internal plumbing, logs, raw conversation, model reasoning and credentials never qualify.
const DENY_NAME = /^(brief|launch-brief)\.md$|^dispatch-resolution\.json$|\.(log|jsonl|env|pem|key|p12|sqlite|db)$|transcript|conversation|reasoning|thinking|prompt|secret|token|cookie|credential|password|passwd|session|\.bak|~$/i;
const DENY_DIR = new Set(["logs", "log", "node_modules", ".git", "home", "app", "bin", "scripts", "state", "tmp", "cache", "var", ".lavish", "lab", "userhome", "instances", "pilot", "worktree", "sessions", "work", "scratch", "test", "tests", "fixtures", "probe", "probes"]);
const MAX_ART = 20 * 1024 * 1024;

async function walk(root, rel, depth, out) {
  if (depth > 3 || out.length >= 200) return;
  let ents;
  try { ents = await readdir(join(root, rel), { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (e.name.startsWith(".")) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!DENY_DIR.has(e.name.toLowerCase())) await walk(root, r, depth + 1, out); continue; }
    if (!e.isFile()) continue;
    const ext = extname(e.name).toLowerCase();
    if (!ART_EXT[ext] || DENY_NAME.test(e.name)) continue;
    if (!/^[^\u0000-\u001f\\:*?"<>|]+$/.test(r)) continue;
    let st; try { st = await lstat(join(root, r)); } catch { continue; }
    // no symlinks, no hard links (a second name for another task's file), no oversize
    if (!st.isFile() || st.nlink !== 1 || st.size > MAX_ART) continue;
    out.push({ rel: r, size: st.size, ext });
  }
}

// Firstmate's hand-written review of a task. The only trusted place is the desk's own
// operator folder: cfg.reviewsDir (makeConfig: <DESK_VAR>/reviews, else <fmHome>/data/mach-reviews);
// without it <cfg.varDir>/reviews, else the home's data/mach-reviews. Worker reports, task data folders and uploads are never
// read as a review.
export function reviewsDirFor(cfg) {
  if (cfg.reviewsDir) return cfg.reviewsDir;
  return cfg.varDir ? join(cfg.varDir, "reviews") : join(cfg.fmHome, "data", "mach-reviews");
}
const REVIEW_KEYS = new Set(["task", "summary", "decision", "primary"]);
const MAX_REVIEW_BYTES = 16 * 1024;
const MAX_SUMMARY = 800, MAX_DECISION = 800, MAX_PRIMARY = 300;
const REVIEW_CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u001b]/;

export async function readReviewFile(reviewsDir, task) {
  if (!TASK_ID_RE.test(task)) return null;
  let fh;
  try {
    const dst = await lstat(reviewsDir);
    if (!dst.isDirectory() || dst.isSymbolicLink()) return null;
    const realDir = await realpath(reviewsDir);
    const file = join(realDir, `${task}.json`);
    const lst = await lstat(file);
    if (!lst.isFile() || lst.isSymbolicLink()) return null;
    fh = await open(file, FS.O_RDONLY | (FS.O_NOFOLLOW || 0));
    const st = await fh.stat();
    if (!st.isFile() || st.nlink !== 1 || st.size === 0 || st.size > MAX_REVIEW_BYTES) return null;
    if (st.dev !== lst.dev || st.ino !== lst.ino) return null;
    if (typeof process.getuid === "function" && st.uid !== process.getuid()) return null;
    const raw = (await fh.readFile()).toString("utf8");
    const j = JSON.parse(raw);
    if (!j || typeof j !== "object" || Array.isArray(j)) return null;
    for (const k of Object.keys(j)) if (!REVIEW_KEYS.has(k)) return null;
    if (j.task !== task) return null;
    if (typeof j.summary !== "string" || !j.summary.trim() || j.summary.length > MAX_SUMMARY) return null;
    for (const [k, max] of [["decision", MAX_DECISION], ["primary", MAX_PRIMARY]]) {
      if (j[k] !== undefined && (typeof j[k] !== "string" || j[k].length > max)) return null;
    }
    for (const k of ["summary", "decision", "primary"]) if (typeof j[k] === "string" && REVIEW_CTRL.test(j[k])) return null;
    return { summary: j.summary.trim(), decision: (j.decision || "").trim(), primary: (j.primary || "").trim() };
  } catch { return null; } finally { if (fh) await fh.close().catch(() => {}); }
}

// Automatic excerpt of the worker report, used only when there is no hand-written review.
const SUMMARY_HEAD = /^#{1,4}\s*(?:\d+[.、]\s*)?(?:TL;?DR|(?:短|核心|最终|主要)?结论|摘要|总结|概要|一句话|Summary|Conclusion|Findings|Bottom line)/i;
export function reportExcerpt(text, max = 300) {
  // fenced code is dropped first, so a heading or text inside a fence is never used
  const lines = [];
  let fence = false;
  for (const raw of String(text || "").replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; continue; }
    if (!fence) lines.push(raw);
  }
  let start = lines.findIndex(l => SUMMARY_HEAD.test(l.trim()));
  start = start >= 0 ? start + 1 : 0;
  const out = [];
  for (let i = start; i < lines.length; i++) {
    const l = lines[i].trim();
    if (/^#{1,6}\s/.test(l)) { if (out.length) break; continue; }
    if (!l) { if (out.length) break; continue; }
    if (/^(\|[\s:|-]*\|?|[-*_]{3,}|<!--.*-->)$/.test(l)) continue;
    out.push(l.replace(/^[-*+]\s+|^\d+[.)]\s+|^>\s?/, "").replace(/\*\*|__|`/g, ""));
    if (out.join(" ").length >= max) break;
  }
  const s = out.join(" ").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max) + "…" : s;
}

export function makeContext(cfg) {
  const data = join(cfg.fmHome, "data");
  const reviewsDir = reviewsDirFor(cfg);

  async function registry() {
    const live = parseBacklog(await readFile(join(data, "backlog.md"), "utf8"));
    let archived = [];
    try { archived = parseBacklog((await readFile(join(data, "done-archive.md"), "utf8")).replace(/^## Archived.*$/gm, "## Done")); } catch {}
    const map = new Map();
    for (const t of archived) map.set(t.id, { ...t, state: "archived" });
    for (const t of live) map.set(t.id, t);
    return map;
  }

  // org.json is required: without it the exclusion list is unknown, so nothing is served
  let org = null;
  function excluded(id) { return !org || org.isExcluded(id); }

  async function lookup(task) {
    if (!TASK_ID_RE.test(task)) return null;
    org = await loadOrg(cfg.orgPath);
    if (excluded(task)) return null;
    const reg = await registry();
    const t = reg.get(task);
    return t ? { t, reg } : null;
  }

  function orgFields(t, reg) {
    const tasks = [...reg.values()].filter(x => !excluded(x.id));
    const rel = org.relate(tasks);
    const c = org.classify({ id: t.id, title: t.title, department: cfg.requestedDepartment ? cfg.requestedDepartment(t.id) : null });
    const parentTaskId = rel.parent.get(t.id) || null;
    const related = new Set(rel.kids.get(t.id) || []);
    if (parentTaskId) related.add(parentTaskId);
    return { department: c.department, departmentName: (cfg.deptName && cfg.deptName(c.department)) || org.names[c.department] || c.department, assignmentBasis: c.assignmentBasis, parentTaskId, relatedTaskIds: [...related] };
  }

  // the task's own data folder, else its registered source (origin) when that has one
  async function sourceDir(t, reg) {
    for (const id of [t.id, t.origin]) {
      if (!id || !TASK_ID_RE.test(id) || excluded(id) || (id !== t.id && !reg.has(id))) continue;
      // lstat: a symlinked task folder (data/a -> data/b) is never this task's folder
      try { const st = await lstat(join(data, id)); if (st.isDirectory() && !st.isSymbolicLink()) return id; } catch {}
    }
    return null;
  }

  // a regular file at <real fmHome>/<rel> with no symlink anywhere on the way (folders or file)
  async function noLinkFile(rel, maxBytes) {
    const base = await realpath(cfg.fmHome);
    let cur = base;
    const parts = rel.split("/");
    for (const [i, p] of parts.entries()) {
      if (!p || p === "." || p === "..") return null;
      cur = join(cur, p);
      const st = await lstat(cur);
      if (st.isSymbolicLink()) return null;
      // the file itself must have one link: a hard link to another task's file is refused
      if (i < parts.length - 1 ? !st.isDirectory() : (!st.isFile() || st.nlink !== 1 || st.size > maxBytes)) return null;
    }
    return { real: cur, rel };
  }

  async function artifacts(dirTask) {
    if (!dirTask) return [];
    const root = join(data, dirTask);
    const out = [];
    await walk(root, "", 0, out);
    return out;
  }

  async function reportPath(t, reg) {
    // candidates: the report path registered in the backlog (as written there), then the
    // task's own / registered source folder's report.md. No symlinks anywhere on the path, so
    // the file read is exactly the one named; a registered path inside an excluded task's
    // folder is refused.
    const cands = [];
    if (t.report && /^(data|homes\/[A-Za-z0-9._-]+\/data)\/[A-Za-z0-9._\/\u4e00-\u9fff-]+\.md$/.test(t.report) && !t.report.includes("..")) {
      const owner = /^(?:data|homes\/[^/]+\/data)\/([^/]+)\//.exec(t.report);
      if (!owner || !TASK_ID_RE.test(owner[1]) || !excluded(owner[1])) cands.push(t.report);
    }
    const dir = await sourceDir(t, reg);
    if (dir) cands.push(`data/${dir}/report.md`);
    for (const rel of cands) {
      try { const hit = await noLinkFile(rel, 2 * 1024 * 1024); if (hit) return hit; } catch {}
    }
    return null;
  }

  async function report(task) {
    const hit = await lookup(task);
    if (!hit) return null;
    const p = await reportPath(hit.t, hit.reg);
    if (!p) return null;
    return { task, path: p.rel, text: redact(await readFile(p.real, "utf8"), 200000) };
  }

  async function context(task) {
    const hit = await lookup(task);
    if (!hit) return null;
    const { t, reg } = hit;
    const dir = await sourceDir(t, reg);
    const events = [];
    let intent = "";
    if (dir) {
      try {
        const bhit = await noLinkFile(`data/${dir}/brief.md`, 2 * 1024 * 1024);
        if (!bhit) throw new Error("no brief");
        const bpath = bhit.real;
        const btext = await readFile(bpath, "utf8");
        intent = redact(stripScaffold(briefIntent(btext)), 3000);
        const st = await stat(bpath);
        if (intent) events.push({ at: new Date(st.birthtimeMs || st.mtimeMs).toISOString(), author: "本人", kind: "intent", text: intent });
      } catch {}
    }
    if (!intent && t.holdReason) intent = redact(t.holdReason, 3000);
    if (t.holdReason) events.push({ at: t.holdSetAt || "", author: "Firstmate", kind: "call", text: `待你定：${redact(t.holdReason, 3000)}` });
    for (const n of t.notes || []) {
      const txt = redact(n, 1200).trim();
      if (!txt || /^(Decision digest|Decision key|Resolution mode|State):/.test(txt)) continue;
      events.push({ at: "", author: /^本人/.test(txt) || /Selected answer|Captain answer/i.test(txt) ? "本人" : "记录", kind: "note", text: txt });
    }
    // steering messages to the worker (supplements), oldest first
    for (const id of [...new Set([t.id, dir].filter(Boolean))]) {
      const inboxDir = join(cfg.fmHome, "state", `${id}.inbox`);
      const files = [];
      for (const sub of ["", "handled"]) {
        try { for (const f of await readdir(join(inboxDir, sub))) if (/^\d+\.msg$/.test(f)) files.push(join(inboxDir, sub, f)); } catch {}
      }
      for (const f of files) {
        try {
          const raw = await readFile(f, "utf8");
          const i = raw.indexOf("\n--\n");
          if (i < 0) continue;
          const at = /^at=(\S+)$/m.exec(raw.slice(0, i));
          const body = redact(stripScaffold(raw.slice(i + 4)), 3000);
          if (body) events.push({ at: at ? at[1] : "", author: "Firstmate", kind: "supplement", text: body });
        } catch {}
      }
      try {
        const lines = (await readFile(join(cfg.fmHome, "state", `${id}.status`), "utf8")).split("\n").filter(Boolean);
        for (const l of lines) {
          const e = parseStatusLine(l);
          if (!e) continue;
          const author = e.state === "resolved" ? "Firstmate" : "工人";
          const label = { working: "进展", "needs-decision": "待定", blocked: "受阻", resolved: "已答复", done: "完成", failed: "失败", paused: "等待", "captain-held": "登记待定" }[e.state] || e.state;
          events.push({ at: e.at ? new Date(e.at * 1000).toISOString() : "", author, kind: `status:${e.state}`, text: `${label}${e.key ? `（${e.key}）` : ""}：${redact(e.text, 1500)}` });
        }
      } catch {}
    }
    for (const s of cfg.submissionsFor ? await cfg.submissionsFor(t.id) : []) events.push(s);
    events.sort((a, b) => (a.at || "9999").localeCompare(b.at || "9999"));
    // over the cap, routine progress lines go first (oldest first); intent, supplements,
    // decisions, answers and submissions are kept
    let extra = events.length - 300;
    for (let i = 0; i < events.length && extra > 0; i++) if (events[i].kind === "status:working") { events.splice(i, 1); i--; extra--; }

    // links: from the user's own words, the held question, notes and the report
    const linkSrc = [intent, t.holdReason || "", ...(t.notes || [])];
    const rp = await reportPath(t, reg);
    let reportText = "";
    if (rp) { try { reportText = await readFile(rp.real, "utf8"); linkSrc.push(reportText); } catch {} }
    const links = [];
    const seen = new Set();
    for (const txt of linkSrc) for (const m of String(txt).matchAll(/https?:\/\/[^\s<>"'）)\]】，。；、]+/g)) {
      const raw = m[0].replace(/[.,;:]+$/, "");
      let u; try { u = new URL(raw); } catch { continue; }
      if (u.username || u.password || !/^https?:$/.test(u.protocol)) continue;
      const url = redact(u.toString(), 500);
      if (url.includes("［") || seen.has(url)) continue;
      seen.add(url);
      links.push({ title: clean(u.hostname + (u.pathname.length > 1 ? u.pathname.slice(0, 60) : ""), 120), url });
      if (links.length >= 30) break;
    }

    const arts = (await artifacts(dir)).map(a => {
      const [, disposition, type] = ART_EXT[a.ext];
      return { title: a.rel, url: `/api/artifact?task=${encodeURIComponent(t.id)}&file=${encodeURIComponent(a.rel)}`, type, size: a.size, disposition };
    });

    // review: only Firstmate's own record for exactly this task; primary must name one of
    // this task's listed Markdown artifacts, else "" (the client then opens /api/report)
    let review = null;
    const rv = await readReviewFile(reviewsDir, t.id);
    if (rv) {
      const summary = redact(rv.summary, 600).trim();
      if (summary) {
        const primary = arts.some(a => a.title === rv.primary && /\.md$/i.test(a.title)) ? rv.primary : "";
        review = { summary, decision: redact(rv.decision, 600).trim(), primary };
      }
    }
    // without a review, an automatic excerpt of the worker report, labelled as such
    let reportSummary = null;
    if (!review && rp && reportText) {
      // redacted before and again after markup is stripped (`**token**: x` → `token: x`)
      const text = redact(reportExcerpt(redact(reportText, 200000), 300), 400).trim();
      if (text) reportSummary = { label: "报告摘要", source: "report", path: rp.rel, text };
    }
    return {
      task: t.id, title: redact(t.title, 200), state: t.state, intent, sourceTask: dir && dir !== t.id ? dir : null, ...orgFields(t, reg),
      events: events.slice(-300), reportAvailable: !!rp, links, artifacts: arts, review, reportSummary,
    };
  }

  async function artifact(task, file) {
    const hit = await lookup(task);
    if (!hit || typeof file !== "string" || file.length > 300 || file.includes("..") || file.startsWith("/") || /[\u0000-\u001f\\]/.test(file)) return null;
    const dir = await sourceDir(hit.t, hit.reg);
    const list = await artifacts(dir);
    const a = list.find(x => x.rel === file);
    if (!a) return null;
    const root = await realpath(join(data, dir));
    const real = await realpath(join(root, a.rel));
    if (!real.startsWith(root + sep)) return null;
    const [type, disposition, kind] = ART_EXT[a.ext];
    let body = await readFile(real);
    if (kind === "text") body = Buffer.from(redact(body.toString("utf8"), 2_000_000), "utf8");
    return { type, disposition, body, name: a.rel.split("/").pop() };
  }

  return { context, report, artifact, registry, excluded };
}
