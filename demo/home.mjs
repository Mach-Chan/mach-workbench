// Turn the sample into a temporary folder that looks like a Firstmate home, and play Firstmate's part:
// notes from the page are accepted and answered by a few lines of script. No model is involved.
import { appendFile, cp, mkdir, mkdtemp, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tasks as sample, talks, flows, sent } from "./data.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const FM_ROOT = join(ROOT, "demo", "firstmate");
const pad = n => String(n).padStart(2, "0");
const day = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clock = d => `${day(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const hold = s => "fm-hold-v1:" + Buffer.from(s, "utf8").toString("base64");

export async function makeDemo({ now = Date.now() } = {}) {
  const home = await mkdtemp(join(tmpdir(), "mach-demo-"));
  const ago = min => new Date(now - min * 60000), daysAgo = n => day(new Date(now - n * 86400000));
  const S = join(home, "state"), D = join(home, "data"), claude = join(home, "claude"), codex = join(home, "codex"), ui = join(home, "ui");
  for (const d of [S, D, join(home, "var")]) await mkdir(d, { recursive: true });
  const tasks = sample.map(t => ({ ...t }));

  async function saveBacklog() {
    const head = t => `- [${t.done === undefined ? " " : "x"}] ${t.id} - ${t.title} (kind: scout) (since ${daysAgo(t.since)})`
      + (t.done === undefined ? "" : ` (reported ${daysAgo(t.done)}) (data/${t.id}/report.md)`)
      + (t.question && t.hold !== undefined ? ` (hold: ${hold(t.question)}) (hold-kind: captain)\n  Captain hold set: ${ago(t.hold).toISOString().slice(0, 19)}Z` : "")
      + (t.origin ? `\n  Origin: ${t.origin}` : "");
    const part = (name, f) => [`## ${name}`, ...tasks.filter(f).map(head), ""];
    const text = ["# Backlog", "", ...part("In flight", t => !t.queued && t.done === undefined), ...part("Queued", t => t.queued), ...part("Done", t => t.done !== undefined)].join("\n");
    await writeFile(join(D, "backlog.md.tmp"), text);
    await rename(join(D, "backlog.md.tmp"), join(D, "backlog.md"));
  }
  const stamp = (line, at) => line.replace(/^([a-z-]+(?: \[[^\]]*\])*): /, `$1 [at=${Math.floor(at / 1000)}]: `) + "\n";
  const report = (id, line) => appendFile(join(S, `${id}.status`), stamp(line, Date.now()));

  async function addTask(t) {
    const dir = join(D, t.id), work = join(home, "work", t.id);
    await mkdir(join(S, `${t.id}.inbox`, "handled"), { recursive: true });
    if (t.engine) await writeFile(join(S, `${t.id}.meta`), `harness=${t.engine}\nkind=scout\nworktree=${work}\nspawn_gen=s${Math.floor((now - 86400000) / 1000)}.demo\n`);
    if (t.intent || t.report || t.files) await mkdir(dir, { recursive: true });
    if (t.intent) await writeFile(join(dir, "brief.md"), `# Task\n## Captain's intent\n${t.intent}\n\n# Rules\n`);
    if (t.report) await writeFile(join(dir, "report.md"), t.report);
    for (const [name, body] of Object.entries(t.files || {})) await writeFile(join(dir, name), body);
    if (t.status) await writeFile(join(S, `${t.id}.status`), t.status.map(([min, line]) => stamp(line, ago(min).getTime())).join(""));
  }
  for (const t of tasks) await addTask(t);
  await writeFile(join(D, "done-archive.md"), "## Archived\n");
  await saveBacklog();

  for (const [id, lines] of Object.entries(talks)) {
    const t = tasks.find(x => x.id === id), cwd = join(home, "work", id), sessionId = randomUUID(), start = ago(lines[0][0] + 2);
    const brief = `FIRSTMATE_OP: v1 launch-brief: sample\n\nYour steering inbox is \`${home}/state/${id}.inbox\`; sample.`;
    if (t.engine === "claude") {
      const dir = join(claude, "projects", cwd.replace(/[^A-Za-z0-9]/g, "-"));
      await mkdir(dir, { recursive: true });
      const row = (role, text, at) => JSON.stringify({ type: role, cwd, sessionId, timestamp: at.toISOString(), message: { role, ...(role === "assistant" ? { id: randomUUID() } : {}), content: role === "user" ? text : [{ type: "text", text }] } });
      await writeFile(join(dir, `${sessionId}.jsonl`), [row("user", brief, start), ...lines.map(([min, role, text]) => row(role, text, ago(min)))].join("\n") + "\n");
    } else {
      const dir = join(codex, "sessions", String(start.getFullYear()), pad(start.getMonth() + 1), pad(start.getDate()));
      await mkdir(dir, { recursive: true });
      const row = (type, text, at) => JSON.stringify({ timestamp: at.toISOString(), type: "event_msg", payload: { type: "item_completed", completed_at_ms: at.getTime(), item: { type, content: [{ type: type === "UserMessage" ? "text" : "Text", text }] } } });
      const name = `rollout-${day(start)}T${pad(start.getHours())}-${pad(start.getMinutes())}-${pad(start.getSeconds())}-${sessionId}.jsonl`;
      await writeFile(join(dir, name), [JSON.stringify({ timestamp: start.toISOString(), type: "session_meta", payload: { id: sessionId, timestamp: start.toISOString(), cwd } }),
        row("UserMessage", brief, start), ...lines.map(([min, role, text]) => row(role === "user" ? "UserMessage" : "AgentMessage", text, ago(min)))].join("\n") + "\n");
    }
  }

  // earlier submissions, already read and answered
  const seen = new Set(), bodies = new Map(), box = join(S, "inbox"), results = join(D, "mach-results", "results.jsonl");
  for (const d of [join(box, "handled"), join(box, ".requests"), join(box, ".announced"), join(box, ".replies"), join(D, "mach-results")]) await mkdir(d, { recursive: true });
  const iso = min => ago(min).toISOString().slice(0, 19) + "Z";
  const result = (note, state, text, at = new Date()) => appendFile(results, JSON.stringify({ note, state, text, at: at.toISOString() }) + "\n");
  await writeFile(results, "");
  for (const [i, s] of sent.entries()) {
    const id = `${Math.floor(ago(s.min).getTime() / 1000)}-${randomBytes(3).toString("hex")}`, request = `desk-${randomUUID()}`;
    const body = s.task ? ["【Mach】任务消息", `事项：${s.task}`, `标题：${tasks.find(t => t.id === s.task).title}`, "本人原话：", s.words, "", "—— 示例数据"]
      : ["【Mach】新任务", `标题：${s.title}`, `执行方式：${s.engine}`, "部门：自动（auto）", "说明：", s.detail, "", "—— 示例数据"];
    if (!s.reply) seen.add(`${id}.note`);
    await writeFile(join(box, s.reply ? "handled" : ".", `${id}.note`), [`id=${id}`, `at=${iso(s.min)}`, "source=text", "announce_marker=1", `request_id=${request}`, "--", ...body, ""].join("\n"));
    await writeFile(join(box, ".requests", request), id + "\n");
    await writeFile(join(box, ".announced", id), iso(s.min) + "\n");
    if (!s.reply) { bodies.set(id, body.join("\n") + "\n"); continue; }
    await writeFile(join(box, ".replies", id), [`id=${id}`, `at=${iso(s.reply[0])}`, `seq=${i + 1}`, "--", s.reply[1], ""].join("\n"));
    await result(id, s.result[1], s.result[2], ago(s.result[0]));
  }

  // the page itself, with the recorded handovers of the sample
  await cp(join(ROOT, "public"), ui, { recursive: true });
  await writeFile(join(ui, "flows.js"), "window.MachFlows = " + JSON.stringify(flows.map(f => ({ ...f, made: clock(ago(f.made)), ...(f.got ? { got: clock(ago(f.got)) } : {}) })), null, 2) + ";\n");
  await writeFile(join(S, ".demo-ready"), "");

  // ---------- Firstmate's part
  const inbox = (...args) => new Promise((ok, no) => execFile("/bin/bash", [join(FM_ROOT, "bin", "fm-inbox.sh"), ...args],
    { env: { ...process.env, FM_HOME: home, PATH: `${dirname(process.execPath)}:${process.env.PATH || "/usr/bin:/bin"}` } }, (e, out, err) => (e ? no(new Error(err || e.message)) : ok(out))));
  const timers = new Set(), withdrawn = new Set(), answered = new Set();
  let stopped = false, made = 0;
  const later = (ms, f) => { const t = setTimeout(() => { timers.delete(t); if (!stopped) f().catch(() => {}); }, ms); timers.add(t); };

  async function answer(id, body) {
    const line = k => (new RegExp(`^${k}：(.*)$`, "m").exec(body) || [])[1] || "";
    const kind = body.split("\n", 1)[0].replace("【Mach】", ""), task = line("事项"), about = line("收件");
    if (kind === "新任务" && (withdrawn.has(id) || answered.has(id))) return;
    if (kind === "撤回任务" || kind === "恢复任务") {
      await inbox("reply", id, "已记录"); await inbox("drain", "--ack", id);
      if (kind === "撤回任务") withdrawn.add(about);
      else { withdrawn.delete(about); await answer(about, bodies.get(about) || ""); }
      return;
    }
    if (kind === "重新通知") { await inbox("drain", "--ack", id); return answer(about, bodies.get(about) || ""); }
    answered.add(id);
    if (kind === "新任务") {
      const t = { id: `demo-task-${++made}`, title: line("标题"), engine: line("执行方式") === "Codex" ? "codex" : "claude", since: 0, status: [],
        intent: (/\n说明：\n([\s\S]*)\n\n——/.exec(body) || [])[1] };
      if (!t.intent || t.intent === "（无）") t.intent = t.title;
      tasks.push(t);
      await addTask(t); await saveBacklog();
      await inbox("reply", id, `接单 task=${t.id}`);
      later(4000, async () => { await report(t.id, "working: 已读完说明，开始处理（示例数据，由脚本写入）"); await result(id, "doing", "已读完说明，正在处理"); });
      later(60000, async () => { await report(t.id, "done: 示例任务到此结束，没有真正的执行端参与"); await result(id, "done", "示例任务到此结束，没有真正的执行端参与"); });
    } else {
      await inbox("reply", id, `已记录 task=${task}`);
      const key = line("决定键"), t = tasks.find(x => x.id === task);
      if (kind === "回复待定事项" && t) {
        await result(id, "doing", "已收到答复，正在转达");
        if (key) { await report(task, `resolved [key=${key}]: 已答复`); later(5000, async () => { await report(task, "working: 已收到答复，按所选方案继续"); await result(id, "done", "已按所选方案继续"); }); }
        else if (t.hold !== undefined) { delete t.hold; delete t.queued; t.engine = "claude"; t.intent = t.title; t.status = []; await addTask(t); await saveBacklog(); later(5000, async () => { await report(task, "working: 已收到答复，正在准备公告"); await result(id, "done", "已按所选方案准备公告"); }); }
      } else later(2000, () => result(id, "done", "已转达给执行端"));
    }
    await inbox("drain", "--ack", id);
  }
  async function listen() {
    for (const f of (await readdir(join(S, "inbox")).catch(() => [])).filter(f => f.endsWith(".note") && !seen.has(f))) {
      seen.add(f);
      const text = await readFile(join(S, "inbox", f), "utf8");
      const id = f.slice(0, -5), body = text.slice(text.indexOf("\n--\n") + 4);
      bodies.set(id, body);
      later(/^【Mach】(撤回|恢复)任务/.test(body) ? 0 : 3500, () => answer(id, body));
    }
  }
  const ear = setInterval(() => listen().catch(() => {}), 700);
  // people at work write a new line of progress now and then
  const queue = tasks.flatMap(t => (t.next || []).map((line, i) => [i, t.id, line])).sort((a, b) => a[0] - b[0]);
  const pulse = setInterval(() => { const n = queue.shift(); if (n) report(n[1], n[2]).catch(() => {}); }, 45000);

  return { home, ui, claude, codex, stop() { stopped = true; clearInterval(ear); clearInterval(pulse); for (const t of timers) clearTimeout(t); } };
}
