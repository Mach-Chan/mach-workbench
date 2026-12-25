// The desk's only write path into Firstmate: bin/fm-inbox.sh, executed with a
// fixed argv (no shell). `note --request-id` saves a durable note and appends
// exactly one check wake; the same request id replays instead of duplicating.
// `receipts` and `ready` are read-only.
import { execFile } from "node:child_process";
import { join, dirname, delimiter } from "node:path";
import { REQ_ID_RE, NOTE_ID_RE } from "./privacy.mjs";

// bash and python3 are found where this process finds them; the usual folders are a fallback
const PATH = [...new Set([...(process.env.PATH || "").split(delimiter), dirname(process.execPath), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"].filter(p => p.startsWith("/")))].join(delimiter);

function run(fmRoot, fmHome, args, input, timeoutMs = 20000) {
  return new Promise((resolve) => {
    const child = execFile("/bin/bash", [join(fmRoot, "bin", "fm-inbox.sh"), ...args], {
      env: { FM_HOME: fmHome, PATH, HOME: process.env.HOME || "/tmp", LANG: "en_US.UTF-8" },
      timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, cwd: fmHome,
    }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === "number" ? err.code : -1) : 0, stdout: String(stdout || ""), stderr: String(stderr || "").slice(0, 500) });
    });
    if (input !== undefined) child.stdin.end(input); else child.stdin.end();
  });
}

function parseJson(s) { try { return JSON.parse(s); } catch { return null; } }

export function makeInbox({ fmRoot, fmHome }) {
  return {
    async note(requestId, body) {
      if (!REQ_ID_RE.test(requestId)) throw new Error("bad request id");
      const r = await run(fmRoot, fmHome, ["note", "--request-id", requestId, "--json", "-"], body);
      const j = parseJson(r.stdout.trim().split("\n").pop() || "");
      // exit 0: saved + announced (or replay); exit 3: saved but wake not appended; other: not saved
      if (j && j.schema === "fm-inbox-note.v1" && NOTE_ID_RE.test(j.id || "")) {
        return { ok: true, saved: !!j.saved, announced: !!j.announced, acknowledged: !!j.acknowledged, outcome: j.outcome, noteId: j.id, exit: r.code };
      }
      return { ok: false, saved: false, exit: r.code, error: r.code === 3 ? "已保存但未唤醒" : "未保存" };
    },
    async announce(noteId) {
      if (!NOTE_ID_RE.test(noteId)) throw new Error("bad note id");
      const r = await run(fmRoot, fmHome, ["announce", "--json", noteId]);
      return { ok: r.code === 0, exit: r.code, out: parseJson(r.stdout.trim().split("\n").pop() || "") };
    },
    async receipts() {
      const r = await run(fmRoot, fmHome, ["receipts", "--all-pending", "--all-handled", "--all-replies"]);
      const j = parseJson(r.stdout);
      if (r.code !== 0 || !j || j.schema !== "fm-inbox-receipts.v1") throw new Error("receipts unavailable");
      return j;
    },
    async ready() {
      const r = await run(fmRoot, fmHome, ["ready"]);
      const j = parseJson(r.stdout);
      if (!j || j.schema !== "fm-primary-ready.v1") throw new Error("ready unavailable");
      return j;
    },
  };
}

// Interpret firstmate's reply to a desk note. Convention (see docs/firstmate-rules.md):
//   接单 task=<task-id>      accepted and dispatched as that backlog task
//   已记录 task=<task-id>    an answer recorded against that held task
//   拒绝：<reason>           refused
export function interpretReply(body) {
  if (typeof body !== "string") return null;
  const m = /task\s*[=:：]\s*([a-z0-9][a-z0-9._-]{0,79})/i.exec(body);
  if (/^\s*(拒绝|不接|refuse)/i.test(body)) return { kind: "refused", taskId: null };
  if (/^\s*(已记录|已答复|recorded)/i.test(body)) return { kind: "recorded", taskId: m ? m[1] : null };
  if (/^\s*(接单|已接单|accepted)/i.test(body)) return { kind: "accepted", taskId: m ? m[1] : null };
  return { kind: "replied", taskId: m ? m[1] : null };
}
