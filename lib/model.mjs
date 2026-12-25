// Assemble one snapshot of everything Mach shows, from read-only Firstmate sources.
// Every source reports ok/error; a failed or degraded
// source yields "unknown" (null), never zero.
import { join } from "node:path";
import { readFile, stat } from "node:fs/promises";
import { readBacklog, holdStatus, parseBacklog } from "./backlog.mjs";
import { readLanes } from "./lanes.mjs";
import { loadOrg, DEPARTMENTS } from "./org.mjs";
import { makeOrgStore } from "./orgstate.mjs";
import { interpretReply } from "./inbox.mjs";
import { readResults, isClosing, RESULT_WORD } from "./results.mjs";
import { makeMarkStore } from "./marks.mjs";
import { redact, clean, TASK_ID_RE } from "./privacy.mjs";

const ENGINE = { claude: "Claude Code", codex: "Codex" };

function localDate(d = new Date()) {
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function settle(name, fn) {
  const at = new Date().toISOString();
  try { return { name, ok: true, at, value: await fn() }; }
  catch (e) { return { name, ok: false, at, error: clean(String(e && e.message || e), 200) }; }
}

export function laneView(lane) {
  if (!lane) return null;
  const st = lane.status;
  const engine = ENGINE[lane.meta.harness] || lane.meta.harness || null;
  const base = { engine, model: lane.meta.model || null, kind: lane.meta.kind || null };
  if (!st || !st.lastVerdict) return { ...base, state: "dispatched", label: lane.error ? "进度读取失败" : "已派工，等工人首条进度", text: "", at: null, open: [] };
  const v = st.lastVerdict;
  const open = st.open.map(o => ({ state: o.state, key: o.key, text: redact(o.text, 400), at: o.at, trackedBy: o.trackedBy }));
  const map = { working: "执行中", paused: "等待中", done: "已交付，待收尾", failed: "失败" };
  let label = map[v.state] || v.state;
  if (open.some(o => o.state === "needs-decision" && !o.trackedBy)) label = "等你定";
  else if (open.some(o => o.state === "needs-decision")) label = "等你定（已登记为待定事项）";
  else if (open.some(o => o.state === "blocked")) label = "受阻，Firstmate 处理中";
  else if (v.state === "needs-decision" || v.state === "blocked") label = "已答复，等工人继续";
  return { ...base, state: v.state, label, text: redact(v.text, 600), at: v.at, open };
}

// Parse a submission note back into its kind and target.
const HEAD = "【Mach】";
export function noteKind(body) {
  const first = (body || "").split("\n", 1)[0];
  if (!first.startsWith(HEAD)) return null;
  const rest = first.slice(HEAD.length);
  const target = /^事项：([a-z0-9][a-z0-9._-]{0,79})$/m.exec(body || "");
  const about = /^收件：([0-9]{6,12}-[A-Za-z0-9]{3,16})$/m.exec(body || "");
  const title = /^标题：(.*)$/m.exec(body || "");
  const dkey = /^决定键：([a-z0-9][a-z0-9._-]{0,63})$/m.exec(body || "");
  const dept = /^部门：.*（(ceo|product|dataops|quality|personal|dept-[0-9a-f]{8}|auto)）$/m.exec(body || "");
  const department = dept && dept[1] !== "auto" ? dept[1] : null;
  if (rest.startsWith("新任务")) return { kind: "new-task", title: title ? title[1] : "", department };
  if (rest.startsWith("回复待定事项")) return { kind: "answer", target: target && target[1], decisionKey: dkey ? dkey[1] : "", title: title ? title[1] : "" };
  if (rest.startsWith("任务消息")) return { kind: "message", target: target && target[1], title: title ? title[1] : "" };
  if (rest.startsWith("请核实是否已失效")) return { kind: "reconcile", target: target && target[1], title: title ? title[1] : "" };
  // These three are about an earlier note, not requests of their own.
  for (const [words, kind] of [["撤回任务", "withdraw"], ["恢复任务", "restore"], ["重新通知", "remind"]])
    if (rest.startsWith(words)) return { kind, note: about ? about[1] : null, title: title ? title[1] : "" };
  return null;
}

// What a stored note asks for, reduced to the fields that make two requests "the same":
// kind, task, decision key, and the user's own words (or the new task's title/detail/engine/department).
const squash = t => String(t || "").replace(/\s+/g, " ").trim();
function block(body, label) {
  const m = new RegExp(`\\n${label}：\\n([\\s\\S]*)\\n\\n——`).exec(body);
  return m ? m[1] : null;
}
export function noteSemantics(body) {
  const k = noteKind(body);
  if (!k) return null;
  const b = String(body || "");
  const line = (re) => { const m = re.exec(b); return m ? m[1] : ""; };
  if (k.kind === "new-task") return { kind: k.kind, title: squash(k.title), detail: squash(block(b, "说明") ?? ""),
    engine: line(/^执行方式：(.*)$/m), department: line(/^部门：.*（([a-z0-9-]+)）$/m) || "auto" };
  if (["withdraw", "restore", "remind"].includes(k.kind)) return { kind: k.kind, note: k.note || "" };
  const dkeyLine = /^决定键：(.*)$/m.exec(b);
  const words = block(b, "本人原话") ?? "";
  return { kind: k.kind, target: k.target || "", hasKey: !!dkeyLine, decisionKey: dkeyLine && dkeyLine[1] !== "（无）" ? dkeyLine[1] : "", words: squash(words) };
}
export function sameRequest(stored, want) {
  if (!stored || !want || stored.kind !== want.kind) return false;
  const keys = want.kind === "new-task" ? ["title", "detail", "engine", "department"]
    : want.kind === "reconcile" ? ["target"]
    : ["withdraw", "restore", "remind"].includes(want.kind) ? ["note"]
    : want.kind === "answer" ? ["target", "hasKey", "decisionKey", "words"] : ["target", "words"];
  return keys.every(f => (typeof want[f] === "string" ? squash(want[f]) : want[f]) === stored[f]);
}

async function evalRule(rule, fmHome) {
  if (rule.fact === "evidence-file" && typeof rule.evidence === "string" && /^data\/[A-Za-z0-9._\/-]+\.md$/.test(rule.evidence) && !rule.evidence.includes("..")) {
    try {
      const st = await stat(join(fmHome, rule.evidence));
      if (st.isFile() && st.size > 0) return { verdict: "moot", text: clean(rule.text || "已有失效证据", 200), evidence: rule.evidence };
    } catch {}
    return { verdict: "unknown", text: "证据文件不存在，无法判定", evidence: rule.evidence };
  }
  return { verdict: "unknown", text: "未知核实规则", evidence: null };
}

// submission states that count as "the user has answered this round"
const EFFECTIVE = new Set(["queued", "read", "replied", "recorded", "accepted"]);

// Settings of config/feedback.json. How long a note may lie unread before the page says so and offers to
// notify again, and where the results are. A value that is missing or makes no sense counts as the default.
const REMIND_MINUTES = { "new-task": 10, answer: 5, message: 5, reconcile: 5 };
async function feedbackSettings(path) {
  let j = null;
  try { j = JSON.parse(await readFile(path, "utf8")); } catch {}
  const file = typeof j?.resultsFile === "string" && !j.resultsFile.startsWith("/") && !j.resultsFile.split("/").includes("..") && j.resultsFile || "data/mach-results/results.jsonl";
  const minutes = k => { const v = j?.remindAfterMinutes?.[k]; return Number.isFinite(v) && v > 0 ? v : REMIND_MINUTES[k]; };
  return { file, remindAfter: Object.fromEntries(Object.keys(REMIND_MINUTES).map(k => [k, minutes(k) * 60])) };
}
const DAY = 24 * 3600 * 1000;
const ms = v => Date.parse(v || "") || 0;

export async function buildSnapshot(cfg, inbox) {
  const settings = await feedbackSettings(cfg.feedbackPath);
  const [bl, ln, rc, rd, rules, og, ar, rs, mk] = await Promise.all([
    settle("backlog", () => readBacklog(join(cfg.fmHome, "data", "backlog.md"))),
    settle("lanes", () => readLanes(join(cfg.fmHome, "state"))),
    settle("inbox", () => inbox.receipts()),
    settle("ready", () => inbox.ready()),
    settle("rules", async () => JSON.parse(await readFile(cfg.rulesPath, "utf8")).rules || []),
    settle("org", async () => {
      const o = await loadOrg(cfg.orgPath);
      const st = await makeOrgStore({ varDir: cfg.varDir, names: o.names }).read();
      return { o, st };
    }),
    // archived tasks by id (a missing archive file just means none yet)
    settle("archive", async () => {
      let text;
      try { text = await readFile(join(cfg.fmHome, "data", "done-archive.md"), "utf8"); }
      catch (e) { if (e.code === "ENOENT") return new Map(); throw e; }
      return new Map(parseBacklog(text.replace(/^## Archived.*$/gm, "## Done")).map(t => [t.id, { ...t, state: "done" }]));
    }),
    settle("results", () => readResults(join(cfg.fmHome, settings.file))),
    settle("marks", async () => (await makeMarkStore({ varDir: cfg.varDir }).read()).marks),
  ]);
  const archiveIds = ar.ok ? ar.value : new Map();
  const results = rs.ok ? rs.value.byNote : new Map(), resultErrors = rs.ok ? rs.value.errors : [];
  const marks = mk.ok ? mk.value : {};
  const trackedLost = [];
  const today = localDate();
  const org = og.ok ? og.value.o : null;
  const orgState = og.ok ? og.value.st : null;
  const stateName = new Map((orgState ? orgState.departments : []).map(d => [d.id, d.name]));
  const excluded = id => !!(org && org.isExcluded(id));
  const allTasks = bl.ok ? bl.value : [];
  const tasks = allTasks.filter(t => !excluded(t.id));
  const excludedCount = allTasks.length - tasks.length;
  const byId = new Map(allTasks.map(t => [t.id, t]));
  const nowMs = Date.now();
  // Completed tasks move from the backlog to the archive after a while. They are the same tasks.
  const taskOf = id => byId.get(id) || (archiveIds.get(id) && !excluded(id) ? archiveIds.get(id) : null);
  const laneErrors = ln.ok ? (ln.value.errors || []) : [];
  const lanes = new Map((ln.ok ? ln.value : []).filter(l => !excluded(l.id)).map(l => [l.id, l]));
  const rel = org ? org.relate(tasks) : { parent: new Map(), kids: new Map(), basis: new Map() };
  const deptName = d => stateName.get(d) || (org ? org.names[d] : null) || d;

  // submissions (from fm-inbox receipts)
  const subs = [];
  const subsByTarget = new Map();
  const subsByTask = new Map();
  if (rc.ok) {
    const all = [...(rc.value.pending || []).map(n => ({ ...n, handled: false })), ...(rc.value.handled || []).map(n => ({ ...n, handled: true }))]
      .filter(n => n.request_id && String(n.request_id).startsWith("desk-")).map(n => ({ ...n, asks: noteKind(n.body) })).filter(n => n.asks);
    // Notes about another note belong to that one and are no entries of their own.
    const reminded = new Map(), notices = new Map();
    for (const n of all) {
      if (n.asks.kind === "remind" && n.asks.note) { const old = reminded.get(n.asks.note); if (!old || String(n.at) > old) reminded.set(n.asks.note, String(n.at)); }
      if (n.asks.kind === "withdraw" || n.asks.kind === "restore")
        notices.set(n.id, { noteId: n.id, state: n.handled || n.acknowledged || n.reply ? "read" : n.announced === false ? "unannounced" : "queued" });
    }
    for (const n of all) {
      const k = n.asks;
      if (["withdraw", "restore", "remind"].includes(k.kind)) continue;
      const rep = n.reply ? interpretReply(n.reply.body) : null;
      const replyTask = rep && rep.taskId && TASK_ID_RE.test(rep.taskId) ? rep.taskId : null;
      // Only an acceptance of a NEW task may bind it to a backlog id. Answers, messages and
      // reconcile requests stay locked to the task they were sent for; a reply naming another
      // task is flagged and never moves the note (or its reply) into that task.
      const mayBind = k.kind === "new-task";
      const bound = mayBind ? replyTask : null;
      const boundExists = bound ? !!taskOf(bound) : false;
      const boundDone = boundExists && taskOf(bound).state === "done";
      const mismatch = !mayBind && replyTask && k.target && replyTask !== k.target;
      let state, label;
      if (rep && rep.kind === "refused") { state = "refused"; label = "Firstmate 未接受"; }
      else if (mismatch) { state = "reply-mismatch"; label = `Firstmate 的回复写的是 ${replyTask}，与投递的 ${k.target} 不符，未采信，请 Firstmate 重新确认`; }
      else if (rep && rep.kind === "accepted" && mayBind && bound && boundExists) { state = "accepted"; label = `${boundDone ? "已完成" : "已接单"} · ${bound}`; }
      else if (rep && rep.kind === "accepted" && mayBind && bound) { state = "accepted-unverified"; label = `回复接单 ${bound}，但待办里还查不到`; }
      else if (rep && rep.kind === "recorded") { state = "recorded"; label = k.kind === "message" ? "Firstmate 已记录这条消息" : k.kind === "reconcile" ? "Firstmate 已处理核实请求" : "已记录你的答复"; }
      else if (rep) { state = "replied"; label = "Firstmate 已回复"; }
      else if (n.handled || n.acknowledged) { state = "read"; label = "Firstmate 已读取，尚未回复"; }
      else if (n.announced === false) { state = "unannounced"; label = "已保存，但还没有唤醒 Firstmate"; }
      else { state = "queued"; label = "已送达 Firstmate 收件箱，等待处理"; }
      if (k.target && excluded(k.target)) continue;
      const s = { requestId: n.request_id, noteId: n.id, at: n.at, kind: k.kind, target: k.target || null, decisionKey: k.decisionKey || "",
        title: redact(k.title || "", 120), body: redact(n.body, 1200), state, label,
        reply: n.reply ? { at: n.reply.at, body: redact(n.reply.body, 600) } : null, boundTask: boundExists ? bound : null,
        links: boundExists ? { task: bound } : null, requestedDepartment: k.department || null };
      const r = results.get(n.id);
      s.result = r ? { state: r.state, text: r.text, at: r.at } : null;
      s.remindAfter = settings.remindAfter[k.kind]; s.remindedAt = reminded.get(n.id) || null;
      const m = Object.hasOwn(marks, n.request_id) && k.kind === "new-task" ? marks[n.request_id] : null;
      s.mark = m ? { ...m, notice: notices.get(m.noteId) || null } : null;
      // Taken up after all: a task that exists always shows, and so does an acceptance younger than the withdrawal.
      const late = m && m.kind === "withdrawn" && state === "accepted-unverified" && ms(n.reply && n.reply.at) >= Math.floor(ms(m.at) / 1000) * 1000;
      s.off = !!m && m.kind !== "restored" && state !== "accepted" && !late;
      s.takenUp = !!m && m.kind === "withdrawn" && (state === "accepted" || !!late);
      // Nothing is taken off a list while the backlog or the archive cannot tell whether somebody works on it.
      s.can = k.kind !== "new-task" || !mk.ok ? null : s.off ? "restore" : !bl.ok || !ar.ok ? null
        : ["queued", "unannounced", "read", "replied"].includes(state) ? "withdraw" : ["accepted-unverified", "refused"].includes(state) ? "remove" : null;
      subs.push(s);
      if (s.target) { if (!subsByTarget.has(s.target)) subsByTarget.set(s.target, []); subsByTarget.get(s.target).push(s); }
      if (s.boundTask && !subsByTask.has(s.boundTask)) subsByTask.set(s.boundTask, s);
    }
    subs.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }

  // department: explicit choice on the page that created the task, else the mapping
  function orgFields(t) {
    const origin = subsByTask.get(t.id);
    const c = org ? org.classify({ id: t.id, title: t.title, department: origin && origin.requestedDepartment }) : { department: null, assignmentBasis: "组织映射读取失败" };
    const parentTaskId = rel.parent.get(t.id) || null;
    const related = new Set([...(rel.kids.get(t.id) || [])]);
    if (parentTaskId) related.add(parentTaskId);
    return { department: c.department, departmentName: c.department ? deptName(c.department) : null, assignmentBasis: c.assignmentBasis,
      parentTaskId, parentBasis: parentTaskId ? clean(rel.basis.get(t.id) || "", 200) : null, relatedTaskIds: [...related] };
  }
  for (const s of subs) {
    const t = s.boundTask ? taskOf(s.boundTask) : null;
    const o = t ? orgFields(t) : (org ? org.classify({ id: "", title: s.title, department: s.requestedDepartment }) : { department: null, assignmentBasis: "" });
    s.department = o.department; s.departmentName = o.department ? deptName(o.department) : null; s.assignmentBasis = o.assignmentBasis;
    s.parentTaskId = o.parentTaskId || null; s.relatedTaskIds = o.relatedTaskIds || (s.target ? [s.target] : []);
  }

  // Where each submission stands, in one word, with the time and the sentence that goes with it.
  // Only records move it on; what nobody wrote down stays "recorded".
  function standOf(s) {
    if (s.off) return { step: s.mark.kind, at: s.mark.at, text: "" };
    if (s.result) return { step: s.result.state, at: s.result.at, text: s.result.text };
    const replied = s.reply ? s.reply.at : null;
    if (s.state === "refused") return { step: "refused", at: replied, text: clean(s.reply.body, 200).replace(/^\s*(拒绝|不接|refuse)\s*[：:，,]?\s*/i, "").split("\n")[0] };
    if (["unannounced", "accepted-unverified", "reply-mismatch"].includes(s.state)) return { step: s.state, at: replied || s.at, text: "" };
    if (s.state === "queued") return { step: "queued", at: s.at, text: "" };
    if (s.state === "accepted") {
      const t = taskOf(s.boundTask);
      return t.state === "done" ? { step: "done", at: t.reported || replied, text: "" } : { step: t.state === "in_flight" ? "doing" : "accepted", at: replied, text: "" };
    }
    if (s.kind !== "new-task") {
      const lane = lanes.get(s.target), v = lane && lane.status && lane.status.lastVerdict, t = byId.get(s.target);
      if (s.kind === "answer" && t && t.state === "in_flight" && v && ["working", "done"].includes(v.state) && v.at * 1000 >= Math.floor(ms(s.at) / 1000) * 1000)
        return { step: "resumed", at: new Date(v.at * 1000).toISOString(), text: "" };
      if (s.state !== "read" && (nowMs - ms(s.at) > DAY || !t || t.state === "done")) return { step: s.state, at: replied, text: "" };
    } else if (s.state === "replied") return { step: "replied", at: replied, text: "" };
    return { step: "doing", at: replied, text: "" };
  }
  for (const s of subs) s.stand = standOf(s);

  // The newest result among what was sent for a task (or for one of its questions). `older`: the worker
  // wrote something since, so the result is history and the worker's own state is what counts.
  function outcomeFor(list, laneAt) {
    const s = list.filter(x => x.result).sort((a, b) => ms(b.result.at) - ms(a.result.at) || String(b.noteId).localeCompare(String(a.noteId)))[0];
    return s ? { ...s.result, noteId: s.noteId, requestId: s.requestId, kind: s.kind, sentAt: s.at, older: !!laneAt && laneAt * 1000 > ms(s.result.at) } : null;
  }
  // Answers come first: a message that was dealt with does not settle the question beside it.
  const sentFor = id => {
    const all = [...(subsByTarget.get(id) || []), ...(subsByTask.get(id) ? [subsByTask.get(id)] : [])], ans = all.filter(s => s.kind === "answer" && s.result);
    return ans.length ? ans : all;
  };
  const answersTo = (target, decisionKey, openedAt) => {
    const since = openedAt ? Date.parse(openedAt) : 0;
    return (subsByTarget.get(target) || []).filter(s => s.kind === "answer" && s.decisionKey === decisionKey && (!since || Date.parse(s.at) >= since - 1000));
  };

  function answersFor(target, decisionKey, openedAt) {
    return answersTo(target, decisionKey, openedAt)
      .map(s => ({ requestId: s.requestId, noteId: s.noteId, kind: s.kind, label: s.label, state: s.state, at: s.at, stand: s.stand }));
  }

  const rulesByTask = new Map((rules.ok ? rules.value : []).filter(r => r && TASK_ID_RE.test(r.task || "")).map(r => [r.task, r]));
  const labelOf = c => c.state === "done" ? "已完成" : holdStatus(c, today) === "live" ? "待你定" : c.state === "in_flight" ? "进行中" : "排队";

  function fmCard(t) {
    const lane = laneView(lanes.get(t.id));
    const hs = holdStatus(t, today);
    const kids = (rel.kids.get(t.id) || []).map(id => byId.get(id)).filter(Boolean).map(c => ({ id: c.id, title: redact(c.title, 120), label: labelOf(c) }));
    const origin = subsByTask.get(t.id) || null;
    const steps = [];
    if (origin) steps.push({ step: "网页提交", state: "done", text: origin.at });
    steps.push({ step: "已接单", state: "done", text: t.since ? `自 ${t.since}` : "" });
    if (lane) steps.push({ step: "执行", state: lane.state === "done" ? "done" : lane.state === "failed" ? "fail" : "current", text: lane.label });
    const setAt = t.holdSetAt || (t.since ? `${t.since}T00:00:00` : null);
    const outcome = outcomeFor(hs === "live" ? answersTo(t.id, "", setAt) : sentFor(t.id), lane && lane.at);
    if (hs === "live") steps.push({ step: "你来定", state: "current", text: "等你答复" });
    steps.push({ step: "完成", state: t.state === "done" ? "done" : "todo", text: t.reported ? `交付 ${t.reported}` : "" });
    return {
      key: `fm:${t.id}`, source: "firstmate", id: t.id, title: redact(t.title, 200),
      kind: t.kind, since: t.since, holdSetAt: t.holdSetAt, holdUntil: t.holdUntil,
      reason: t.holdReason ? redact(t.holdReason, 3000) : null,
      lane, steps, children: kids, ...orgFields(t), report: !!(t.report || t.state === "done"),
      answers: t.holdReason ? answersFor(t.id, "", setAt) : [],
      outcome, takenUp: origin && origin.takenUp ? origin.mark.at : null,
      fromDesk: origin ? origin.requestId : null,
    };
  }

  const mine = [], stale = [], deferred = [], progress = [], done = [], history = [];
  const holdCardsAll = new Map();
  const recentMs = (cfg.recentHours || 48) * 3600 * 1000;
  for (const t of tasks) {
    const hs = holdStatus(t, today);
    if (hs === "live") {
      const card = fmCard(t);
      holdCardsAll.set(t.id, card);
      const rule = rulesByTask.get(t.id);
      if (rule) {
        card.verify = await evalRule(rule, cfg.fmHome);
        if (card.verify.verdict === "moot") { card.label = "疑似已失效（有证据）"; stale.push(card); continue; }
      }
      const setAt = Date.parse(t.holdSetAt || "") || Date.parse(`${t.since || ""}T00:00:00`) || 0;
      if (nowMs - setAt > recentMs) { card.label = "历史待核实"; history.push(card); continue; }
      card.label = "待你定";
      mine.push(card);
    } else if (hs === "deferred") {
      const card = fmCard(t); card.label = `暂缓到 ${t.holdUntil}`; deferred.push(card); holdCardsAll.set(t.id, card);
    } else if (t.state === "in_flight") {
      const card = fmCard(t); card.label = card.lane ? card.lane.label : "已接单"; progress.push(card);
    } else if (t.state === "done") {
      const card = fmCard(t); card.label = "已完成"; done.push(card);
    }
  }

  // Worker decisions. One event, one card:
  //  1. `captain-held [key=K]: tracked by <task>` names the backlog task carrying K -> shown on that card only;
  //  2. otherwise its own card. `blocked:` lines are internal and never become calls.
  const laneCalls = [];
  for (const card of progress) {
    if (!card.lane) continue;
    // A question whose answer has been dealt with is over, also while the worker has not written so yet.
    const over = new Set();
    for (const o of card.lane.open) {
      if (o.state !== "needs-decision") continue;
      const asked = o.at ? new Date(o.at * 1000).toISOString() : null;
      const settled = outcomeFor(o.trackedBy ? answersTo(o.trackedBy, "", asked) : answersTo(card.id, o.key || "", asked), null);
      if (settled && isClosing(settled.state)) { over.add(o); if (!o.trackedBy) continue; }
      let lost = null;
      if (o.trackedBy) {
        // Where did the question go? Only a proven destination may hide it:
        //  held (any bucket) -> shown on that card; done / hold already cleared / archived /
        //  excluded -> handled there. Otherwise the link is lost: keep the question and
        //  mark the alert incomplete.
        const hold = holdCardsAll.get(o.trackedBy);
        const t = byId.get(o.trackedBy);
        const handled = !hold && ((t && (t.state === "done" || holdStatus(t, today) !== "live")) || archiveIds.has(o.trackedBy) || excluded(o.trackedBy));
        if (hold || handled) {
          if (hold) {
            (hold.related = hold.related || []).push({ task: card.id, key: o.key, text: o.text, at: o.at });
            if (!hold.relatedTaskIds.includes(card.id)) hold.relatedTaskIds.push(card.id);
          }
          if (!card.relatedTaskIds.includes(o.trackedBy)) card.relatedTaskIds.push(o.trackedBy);
          (card.mergedInto = card.mergedInto || []).push(o.trackedBy);
          continue;
        }
        lost = o.trackedBy;
        trackedLost.push(`lanes:${card.id}:${o.key || "(unkeyed)"}:tracked-by-missing:${o.trackedBy}`);
      }
      const openedAt = o.at ? new Date(o.at * 1000).toISOString() : null;
      laneCalls.push({
        key: `lane:${card.id}:${o.key || ""}`, source: "firstmate", id: card.id, decisionKey: o.key || "", title: card.title,
        label: lost ? `待你定 / 补充（工人提问；登记的待定事项 ${lost} 找不到）` : "待你定 / 补充（工人提问）", reason: o.text, holdSetAt: openedAt,
        ...(lost ? { trackedByMissing: lost } : {}),
        lane: card.lane, steps: card.steps, children: [], department: card.department, departmentName: card.departmentName,
        assignmentBasis: card.assignmentBasis, parentTaskId: card.parentTaskId, relatedTaskIds: [...card.relatedTaskIds],
        answers: answersFor(card.id, o.key || "", openedAt), outcome: outcomeFor(answersTo(card.id, o.key || "", openedAt), null), report: false,
      });
      (card.mergedInto = card.mergedInto || []).push("待你处理");
    }
    if (over.size) {
      const L = card.lane;
      L.open = L.open.filter(o => !over.has(o));
      if (!L.open.length && ["needs-decision", "blocked"].includes(L.state)) {
        for (const st of card.steps) if (st.step === "执行" && st.text === L.label) st.text = "已答复，等工人继续";
        L.label = card.label = "已答复，等工人继续";
      } else if (!L.open.some(o => o.state === "needs-decision") && L.state === "working") L.label = card.label = L.open.length ? "受阻，Firstmate 处理中" : "执行中";
    }
  }
  mine.push(...laneCalls);

  // submissions not bound to a task yet
  for (const s of subs) {
    if (s.kind !== "new-task" || s.boundTask || s.state === "refused" || s.off) continue;
    progress.unshift({ key: `desk:${s.requestId}`, source: "desk", id: s.noteId, title: s.title || "（无标题）", label: s.label, submission: s,
      department: s.department, departmentName: s.departmentName, assignmentBasis: s.assignmentBasis, parentTaskId: null, relatedTaskIds: [],
      steps: [
        { step: "网页提交", state: "done", text: s.at },
        { step: "接单", state: "current", text: s.label },
        { step: "执行", state: "todo", text: "" },
        { step: "完成", state: "todo", text: "" },
      ] });
  }

  // Tasks submitted here stay among the completed ones after they moved to the archive.
  const kept = subs.filter(s => s.boundTask && !byId.has(s.boundTask)).map(s => archiveIds.get(s.boundTask))
    .sort((a, b) => String(b.reported || b.since || "").localeCompare(String(a.reported || a.since || ""))).slice(0, 20);
  const doneOut = done.slice(0, 30);
  for (const t of kept) if (!doneOut.some(c => c.id === t.id)) doneOut.push({ ...fmCard(t), label: "已完成", archived: true });

  // a call answered from this page this round waits for Firstmate to record it; it leaves "mine"
  const answered = [];
  for (let i = mine.length - 1; i >= 0; i--) {
    const c = mine[i];
    if ((c.answers || []).some(a => EFFECTIVE.has(a.state))) { c.label = c.outcome ? `已答复，${RESULT_WORD[c.outcome.state]}` : "已答复，等 Firstmate 记录"; answered.unshift(c); mine.splice(i, 1); }
    else if ((c.answers || []).some(a => a.state === "unannounced")) c.pendingDelivery = true;
  }

  const byTime = (a, b) => String(b.holdSetAt || b.updatedAt || b.since || "").localeCompare(String(a.holdSetAt || a.updatedAt || a.since || ""));
  mine.sort(byTime); stale.sort(byTime); history.sort(byTime); answered.sort(byTime);

  const degraded = [];
  if (!bl.ok) degraded.push("backlog");
  if (!ln.ok) degraded.push("lanes");
  for (const e of laneErrors) degraded.push(`lanes:${e}`);
  if (!rc.ok) degraded.push("inbox");
  if (!rules.ok) degraded.push("rules");
  if (!og.ok) degraded.push("org");
  if (!ar.ok) degraded.push("archive");
  degraded.push(...trackedLost);
  const complete = degraded.length === 0;
  // Results and marks say what became of something sent. How many questions wait does not depend on
  // them, so they are reported but leave the count alone.
  const aside = [...(rs.ok ? resultErrors.map(n => `results:line ${n}`) : ["results"]), ...(mk.ok ? [] : ["marks"])];

  const departments = (orgState ? orgState.departments : DEPARTMENTS.map(id => ({ id, name: deptName(id), parentId: id === "ceo" ? null : "ceo", engine: "auto", archived: false }))).map(d => ({ ...d,
    mine: complete ? mine.filter(c => c.department === d.id).length : null,
    progress: bl.ok ? progress.filter(c => c.department === d.id).length : null }));

  const src = x => ({ ok: x.ok, at: x.at, error: x.ok ? null : x.error });
  const snapshotOut = {
    schema: "mach-snapshot.v2",
    generatedAt: new Date().toISOString(),
    today,
    sources: { backlog: src(bl), lanes: { ...src(ln), errors: laneErrors }, inbox: src(rc), ready: src(rd), rules: src(rules), org: src(og), archive: src(ar), results: { ...src(rs), errors: resultErrors }, marks: src(mk) },
    degraded: [...degraded, ...aside],
    firstmate: rd.ok ? { canReceive: !!rd.value.can_receive, consumer: rd.value.wake_consumer && rd.value.wake_consumer.state, lock: rd.value.lock && rd.value.lock.state } : null,
    org: { departments },
    alert: {
      schema: "fm-desk-alert.v2",
      complete,
      degraded,
      count: complete ? mine.length : null,
      knownCount: mine.length,
      items: mine.map(c => ({ key: c.key, source: c.source, id: c.id, decisionKey: c.decisionKey ?? null, department: c.department, label: c.label, title: c.title, since: c.holdSetAt || c.updatedAt || c.since || null, pendingDelivery: !!c.pendingDelivery })),
      rule: "只含当前未处理、可提醒的事：Firstmate 工人未 resolved、也没有登记为待定事项的 needs-decision；48 小时内设立、没有失效证据、未暂缓的待定事项（工人以 captain-held tracked by 关联的提问并入该事项，只算一条）。不含：历史待核实、疑似已失效、暂缓、普通 blocked、已排除的事项、本轮已从本页答复并送达的事项（列在 answered）。任一来源读取失败或降级时 count 为 null。",
    },
    counts: {
      mine: complete ? mine.length : null,
      answered: rc.ok ? answered.length : null,
      history: bl.ok ? history.length : null,
      holdsTotal: bl.ok ? holdCardsAll.size : null,
      stale: bl.ok ? stale.length : null, deferred: bl.ok ? deferred.length : null,
      progress: bl.ok ? progress.length : null,
      excluded: bl.ok && og.ok ? excludedCount : null,
    },
    mine, answered, history, stale, deferred, progress, done: doneOut, submissions: subs.slice(0, 50),
  };
  // every submission, for per-task events; not serialised (the JSON list stays ≤50)
  Object.defineProperty(snapshotOut, "allSubmissions", { value: subs, enumerable: false });
  return snapshotOut;
}
