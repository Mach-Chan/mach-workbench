"use strict";
// Mach — local work inbox front end.
// Every piece of data is rendered with textContent / DOM nodes; no HTML from data is ever parsed.
// Only presentation preferences go into localStorage. Unsent text and its retry ids stay in this
// tab (memory + sessionStorage, 24 hours at most): no other tab, window or person can read them.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const SVGNS = "http://www.w3.org/2000/svg";

  // ---------------------------------------------------------------- constants
  // Built-in departments (CEO → four departments). The live list comes from
  // GET /api/org when the server offers it; these only fill in until then.
  const BUILTIN = [
    { id: "ceo", name: "CEO 统筹", parentId: null, engine: "auto", archived: false },
    { id: "product", name: "产品部", parentId: "ceo", engine: "auto", archived: false },
    { id: "dataops", name: "数据与运营部", parentId: "ceo", engine: "auto", archived: false },
    { id: "quality", name: "质量管理部", parentId: "ceo", engine: "auto", archived: false },
    { id: "personal", name: "个人事务组", parentId: "ceo", engine: "auto", archived: false },
  ];
  const DEPT_ICON = { ceo: "i-ceo", product: "i-product", dataops: "i-dataops", quality: "i-quality", personal: "i-personal" };
  const DEPT_DESC = { ceo: "跨部门统筹，暂存归属未明确的事项", product: "原型、需求与界面", dataops: "报表、看板与日常数据", quality: "独立复核与验收", personal: "个人工具与杂项" };
  let DEPTS = [], DEPT = {};
  function setOrg(list) {
    const clean = (Array.isArray(list) ? list : []).filter(d => d && typeof d.id === "string" && /^[a-z0-9][a-z0-9-]{0,40}$/.test(d.id))
      .map(d => ({ id: d.id, name: String(d.name || d.id).slice(0, 40), parentId: typeof d.parentId === "string" ? d.parentId : null, engine: ENGINES[d.engine] ? d.engine : "auto", archived: !!d.archived }));
    const src = clean.length ? clean : BUILTIN.map(d => ({ ...d }));
    const ids = new Set(src.map(d => d.id));
    // depth-first order, children after their parent, array order among siblings
    const out = [];
    const walk = (pid, depth, seen) => src.filter(d => (d.parentId && ids.has(d.parentId) ? d.parentId : null) === pid).forEach(d => {
      if (seen.has(d.id)) return; seen.add(d.id); out.push({ ...d, depth });
      walk(d.id, depth + 1, seen);
    });
    walk(null, 0, new Set());
    DEPTS = out.map(d => ({ ...d, full: d.name, icon: DEPT_ICON[d.id] || "i-team", desc: DEPT_DESC[d.id] || "" }));
    DEPT = Object.fromEntries(DEPTS.map(d => [d.id, d]));
  }
  const deptOf = (id) => DEPT[id] || { id, name: "未归档部门", full: "未归档部门", icon: "i-team", desc: "", depth: 1, archived: true };
  const activeDepts = () => DEPTS.filter(d => !d.archived);
  // Fallback only when the server does not send `department` yet: a small, explicit keyword map
  // on the task's own title. Never derived from the host repository name.
  const DEPT_RULES = [
    { dept: "quality", re: /复核|审查|独立验收|^验收/, word: "复核/验收" },
    { dept: "product", re: /原型|PRD|需求|界面/i, word: "原型/PRD/需求/界面" },
    { dept: "dataops", re: /报表|看板|统计|数据/, word: "报表/看板/统计" },
    { dept: "personal", re: /个人/, word: "个人" },
  ];
  const ACTIONS = {
    approve: { label: window.MachWords.ASK.approve, icon: "i-approve" },
    supply: { label: window.MachWords.ASK.supply, icon: "i-supply" },
    decide: { label: window.MachWords.ASK.decide, icon: "i-decide" },
  };
  const ACTION_ORDER = ["approve", "supply", "decide"];
  const RE_APPROVE = /(请|需|待)(你|本人)?(审批|批准|同意|放行)|是否(批准|同意|授权|放行)|(请|需|待)(你|本人)授权/;
  const RE_SUPPLY = /(请|需|待)(你|本人)?(补充|提供|告知|登录)|缺少.{0,6}(信息|材料|资料)/;
  const ANSWERED = new Set(["queued", "unannounced", "read", "replied", "recorded", "accepted", "accepted-unverified"]);
  const SOURCES = { backlog: "任务清单", lanes: "执行进度", inbox: "提交回执", ready: "在线状态", rules: "核实规则", org: "组织架构", archive: "历史归档", results: "处理结果", marks: "撤回与移出记录" };
  // How each state looks. What it is called is in words.js, the same for every page.
  const LOOK = {
    ask: ["i-reply", "supply"], answered: ["i-reply", ""], unannounced: ["i-alert", "bad"], queued: ["i-queue", ""], handed: ["i-queue", ""],
    settled: ["i-reply", ""], run: ["i-progress", "run"], paused: ["i-pause", ""], confirm: ["i-supply", "supply"], registered: ["i-clock", ""],
    stale: ["i-hourglass", ""], unread: ["i-alert", ""], blocked: ["i-blocked", "bad"], failed: ["i-alert", "bad"], delivered: ["i-done", "okc"], done: ["i-done", "okc"],
    handling: ["i-reply", ""], finished: ["i-done", "okc"], closed: ["i-check", "okc"], undone: ["i-alert", "bad"],
  };
  const STEP = { "网页提交": "提交", "已接单": "已接单", "执行": "执行", "你来定": "待决定", "完成": "完成", "排队": "排队" };
  const ENGINES = { auto: "自动分配", claude: "Claude Code", codex: "Codex" };
  const SUB_KIND = { "new-task": ["新任务", "i-send"], answer: ["答复", "i-reply"], message: ["消息", "i-chat"], reconcile: ["请求核实", "i-hourglass"] };
  const SENT_LOOK = { queued: "plain", unannounced: "warn", read: "plain", replied: "ok", recorded: "ok", accepted: "ok", "accepted-unverified": "warn", refused: "bad", "reply-mismatch": "warn",
    doing: "plain", resumed: "ok", done: "ok", none: "ok", failed: "bad", withdrawn: "plain", removed: "plain" };
  const SUB_STATE = Object.fromEntries(Object.entries(SENT_LOOK).map(([k, cls]) => [k, [window.MachWords.SENT[k][0], cls, window.MachWords.SENT[k][1]]]));
  const VIEWS = {
    inbox: { title: "待我处理", icon: "i-inbox" },
    work: { title: "工作总览", icon: "i-overview" },
    office: { title: "像素办公室", icon: "i-product" },
    progress: { title: "进行中", icon: "i-progress" },
    done: { title: "已完成", icon: "i-done" },
    submissions: { title: "提交记录", icon: "i-send" },
    dept: { title: "部门", icon: "i-ceo" },
  };

  // ---------------------------------------------------------------- state (memory only)
  const S = {
    raw: null, data: null, fetchErr: null, loading: false, syncedAt: null,
    route: { view: "inbox", dept: null, key: null },
    q: "", f: "all",
    folds: new Set(), showAll: new Set(), orgClosed: new Set(),
    org: { version: null, editable: false, status: 0 },
    mode: "overview", wd: null,
    ctx: new Map(), csrf: null,
    docs: new Map(),       // deliverable url -> { pending, at, ok, status, text } (report / Markdown artifacts)
    docSel: new Map(),     // selected deliverable per question or task
    docOpen: new Set(),    // full document for this reader
    docSpot: null,         // the section to go to in the document that was just opened from a question
    askOpen: new Set(),    // card keys whose folded raw requests the person opened
    attempts: new Map(),   // key -> { fp, requestId } : a retry of the same content reuses the same request id
    drafts: new Map(),     // key -> text
    picks: new Map(),      // key -> the option chosen for a question that offers some, kept like a draft
    sent: null,            // the answer that went out last, so the page can show how far it has come
    given: new Map(),      // question -> an answer of the last minutes, with the question as it stood then
    news: [],              // note ids whose result is on show at the top of the pages until it has been seen
    calm: new Set(),       // results seen by the last time the page was entered: they no longer stand out
    rowOps: null,          // the list whose action column is in use, so that it keeps its width
    answerFocus: new Map(), // last linked question with a local draft, per row
    readingPlaces: new Map(), // document anchors, never written to the URL, storage or history
    unsent: new Map(),     // requestId -> payload (new tasks that did not reach the server)
    sending: new Map(),    // draft key -> how many tries are on their way to the server right now
    tries: new Map(),      // draft key -> number of the newest try, so that an older one ending late says nothing
    strayTold: new Set(),  // drafts whose question is gone and whose writer has been told so
    orgDraft: null,        // { base, rows } : changes to the organisation that are not saved yet
    kept: {},              // what sessionStorage holds: "kind|key" -> { at, v }
    back: 0,               // entries between this detail and the list it was opened from
    closing: null,         // the list address a closing detail is on its way to
    heldSince: 0,          // a refresh left selected text alone since then
    scroll: new Map(),
    navFolded: $("#app").classList.contains("nav-folded"),
    detailFolded: $("#app").classList.contains("detail-folded"),
    visible: [], composeDraft: null, detailKey: null, lastFocus: null,
  };

  // ---------------------------------------------------------------- unsent text survives a reload of this tab
  const KEEP = "mach.drafts.v1", KEEP_MS = 24 * 3600e3;
  const RID = /^desk-[a-z0-9-]{8,64}$/;
  const sameFields = (a, b, keys) => !!a && !!b && keys.every(k => a[k] === b[k]);
  function keepDrafts() {
    const next = {}, now = Date.now();
    const put = (kind, key, v) => {
      const id = kind + "|" + key, old = S.kept[id];
      next[id] = old && JSON.stringify(old.v) === JSON.stringify(v) ? old : { at: now, v };
    };
    for (const [k, v] of S.drafts) if (v.trim()) put("draft", k, v);
    for (const [k, v] of S.picks) put("pick", k, v);
    for (const [k, v] of S.answerFocus) put("focus", k, v);
    for (const [k, v] of S.attempts) put("try", k, v);
    for (const [k, v] of S.unsent) put("task", k, v);
    const d = S.composeDraft;
    if (d && (d.title.trim() || d.detail.trim())) put("new", "", { title: d.title, detail: d.detail, engine: d.engine, dept: d.dept, engineTouched: !!d.engineTouched, failed: d.failed || null });
    if (S.orgDraft) put("org", "", { base: plainOrg(S.orgDraft.base), rows: plainOrg(S.orgDraft.rows) });
    S.kept = next;
    try {
      if (Object.keys(next).length) sessionStorage.setItem(KEEP, JSON.stringify(next)); else sessionStorage.removeItem(KEEP);
      return true;
    } catch { return false; }
  }
  function restoreDrafts() {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEEP) || "null"); } catch {}
    if (!saved || typeof saved !== "object") return;
    const str = (v, max) => typeof v === "string" && v.length <= max;
    const now = Date.now();
    for (const [id, rec] of Object.entries(saved)) {
      const i = id.indexOf("|"), kind = id.slice(0, i), key = id.slice(i + 1), v = rec && rec.v;
      if (!v || !(rec.at > now - KEEP_MS && rec.at < now + 60000)) continue;
      if (kind === "draft" && str(v, 4000)) S.drafts.set(key, v);
      else if (kind === "pick" && /^[A-D]$/.test(v.id || "") && str(v.label, 1000)) S.picks.set(key, { id: v.id, label: v.label });
      else if (kind === "focus" && str(v, 6000)) S.answerFocus.set(key, v);
      else if (kind === "try" && str(v.fp, 9000) && RID.test(v.requestId || "")) S.attempts.set(key, { fp: v.fp, requestId: v.requestId });
      else if (kind === "task" && RID.test(key) && v.requestId === key && str(v.title, 80) && str(v.detail, 4000) && ENGINES[v.engine] && str(v.department, 41))
        S.unsent.set(key, { title: v.title, detail: v.detail, engine: v.engine, department: v.department, requestId: key });
      else if (kind === "new" && str(v.title, 80) && str(v.detail, 4000) && ENGINES[v.engine] && str(v.dept, 41))
        S.composeDraft = { title: v.title, detail: v.detail, engine: v.engine, dept: v.dept, engineTouched: !!v.engineTouched, failed: RID.test(v.failed || "") ? v.failed : null };
      else if (kind === "org" && [v.base, v.rows].every(l => Array.isArray(l) && l.length > 0 && l.length <= 200 &&
        l.every(r => r && str(r.id, 41) && str(r.name, 60) && (r.parentId === null || str(r.parentId, 41)) && ENGINES[r.engine])))
        S.orgDraft = { base: plainOrg(v.base), rows: plainOrg(v.rows) };
      else continue;
      S.kept[id] = { at: rec.at, v };
    }
    keepDrafts();
  }
  // The record already holds a submission whose answer never arrived here (reload or lost connection
  // in between): that text is delivered, so it must not come back as something still to be sent.
  function settleDelivered() {
    const got = new Set(S.data.submissions.map(s => s.requestId).filter(Boolean));
    let changed = false;
    for (const rid of [...S.unsent.keys()]) if (got.has(rid)) { S.unsent.delete(rid); changed = true; }
    for (const [key, a] of [...S.attempts]) {
      if (!got.has(a.requestId)) continue;
      const same = key === "task" && S.composeDraft && taskPrint(taskOf(S.composeDraft)) === a.fp;
      if (same && !$("#compose").hidden) continue; // still on screen: sending it again must reuse this id
      S.attempts.delete(key); changed = true;
      if (same) S.composeDraft = null;
      if (written(key) === a.fp) { S.drafts.delete(key); S.picks.delete(key); }
    }
    if (changed) keepDrafts();
  }

  // ---------------------------------------------------------------- tiny DOM helpers
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === "href") setHref(el, v);
      else if (k === "text") el.textContent = String(v);
      else el.setAttribute(k, v === true ? "" : String(v));
    }
    append(el, kids);
    return el;
  }
  function fill(el, ...kids) { el.replaceChildren(); return append(el, kids); }
  function append(el, kids) {
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false && kid !== "") el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }
  function icon(name, cls) {
    const s = document.createElementNS(SVGNS, "svg");
    s.setAttribute("class", "i" + (cls ? " " + cls : ""));
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
    const u = document.createElementNS(SVGNS, "use");
    u.setAttribute("href", "#" + name);
    s.append(u);
    return s;
  }
  // ---------------------------------------------------------------- refresh without disturbing the reader
  const selectedIn = (node) => { const s = getSelection(); return !!node && s.rangeCount > 0 && !s.isCollapsed && s.getRangeAt(0).intersectsNode(node); };
  // Changed text waits while it is being selected, but for a minute at most: nothing stays outdated for long.
  function mayHold() {
    if (S.heldSince && Date.now() - S.heldSince > 60000) { S.heldSince = 0; return false; }
    return true;
  }
  // What a part says. Relative times move on in place, and a disclosure is the reader's own business.
  const partSig = (node, key) => key + "\n" + (node.outerHTML ?? node.data)
    .replace(/(<time\b[^>]*>)[^<]*(<\/time>)/g, "$1$2").replace(/(<details\b[^>]*?) open=""/g, "$1");
  // Put freshly built parts into a host, leaving every part that says the same as before in place. A refresh
  // therefore keeps the text selection, expanded passages, focus and scroll position.
  function settle(host, key, kids, hold) {
    const next = [...append(document.createElement("div"), [kids]).childNodes];
    for (const node of next) node.sig = partSig(node, key);
    if (hold) for (const old of [...host.children].filter(selectedIn)) {
      if (next.some(n => n.sig === old.sig)) continue;
      const twin = next.find(n => n.nodeType === 1 && n.tagName === old.tagName && n.className === old.className && n.id === old.id && ![...host.childNodes].some(x => x.sig === n.sig));
      if (twin) { twin.sig = old.sig; S.heldSince ||= Date.now(); }
    }
    let at = host.firstChild;
    const drop = (until) => { while (at !== until) { const gone = at; at = at.nextSibling; gone.remove(); } };
    for (const node of next) {
      let old = at;
      while (old && old.sig !== node.sig) old = old.nextSibling;
      if (!old) { host.insertBefore(node, at); continue; }
      drop(old);
      if (old.nodeType === 1) {
        const now = node.querySelectorAll("time");
        old.querySelectorAll("time").forEach((t, i) => { if (now[i] && t.dateTime === now[i].dateTime && t.firstChild && t.textContent !== now[i].textContent) t.firstChild.data = now[i].textContent; });
      }
      at = old.nextSibling;
    }
    drop(null);
  }
  // Only in-app hash routes, same-origin API paths and plain http(s) links are ever linked.
  function setHref(el, v) {
    const u = String(v || "");
    if (u.startsWith("#/")) { el.setAttribute("href", u); return; }
    if (/^\/api\/(artifact|report)\?/.test(u)) { el.setAttribute("href", u); el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); return; }
    if (externalUrl(u)) { el.setAttribute("href", u); el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); }
  }
  function externalUrl(u) { try { const x = new URL(u); return (x.protocol === "https:" || x.protocol === "http:") && !x.username && !x.password; } catch { return false; } }
  const enc = encodeURIComponent;

  // ---------------------------------------------------------------- text helpers
  const dejargon = (s) => String(s || "").replace(/\bfirstmate\b/gi, "Firstmate").replace(/\bcaptain\b(?!-)/gi, "你").replace(/工人/g, "执行端");
  function toDate(v) {
    if (v === null || v === undefined || v === "") return null;
    const d = typeof v === "number" ? new Date(v > 1e11 ? v : v * 1000) : new Date(String(v).length === 10 ? v + "T00:00:00" : v);
    return isNaN(d) ? null : d;
  }
  const p2 = (n) => String(n).padStart(2, "0");
  function fmtFull(v) { const d = toDate(v); return d ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}` : ""; }
  function fmtRel(v, dateOnly) {
    const d = toDate(v); if (!d) return "";
    const now = new Date();
    const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    const yest = new Date(now); yest.setDate(now.getDate() - 1);
    if (dateOnly) return sameDay(d, now) ? "今天" : sameDay(d, yest) ? "昨天" : `${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    const diff = (now - d) / 1000;
    if (diff >= -60 && diff < 60) return "刚刚";
    if (diff > 0 && diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
    if (sameDay(d, now)) return `今天 ${p2(d.getHours())}:${p2(d.getMinutes())}`;
    if (sameDay(d, yest)) return `昨天 ${p2(d.getHours())}:${p2(d.getMinutes())}`;
    return `${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  }
  function timeEl(v, dateOnly) { const t = fmtRel(v, dateOnly); if (!t) return null; const full = fmtFull(v); return h("time", { datetime: toDate(v).toISOString(), title: full }, t); }
  function stripRefs(text) {
    return String(text || "")
      .replace(/[（(][^（）()]{0,80}?(?:data\/|\.md|\.txt|detail-)[^（）()]*[)）]/g, "")
      .replace(/见\s*(?:homes\/[\w.-]+\/)?data\/[\w./*-]+[。；，,;]?/g, "")
      .replace(/(?:homes\/[\w.-]+\/)?data\/[\w./*-]+/g, "")
      .replace(/^\s*\d{2,4}\s+(?=\S)/, "")
      .replace(/[ \t]+/g, " ").trim();
  }
  // A short business summary: the sentence that actually asks something, else the first one.
  function summarize(text, max = 90) {
    const t = stripRefs(text); if (!t) return "";
    const parts = t.split(/[。；;！？!?\n]+/).map(s => s.trim()).filter(s => s.length > 1);
    if (!parts.length) return t.slice(0, max);
    const pick = parts.find(s => /选|是否|能否|或|还是/.test(s) && s.length >= 8) || parts.find(s => /确认|决定|需要|请/.test(s) && s.length >= 8) || parts.find(s => s.length >= 8) || parts[0];
    return pick.length > max ? pick.slice(0, max - 1) + "…" : pick;
  }
  function firstLine(text, max = 110) {
    const t = stripRefs(text).replace(/^[\d.]+\s*(完成|已执行|进展)[:：]\s*/, ""); if (!t) return "";
    const s = t.split(/[。；;\n]/).map(x => x.trim()).filter(Boolean)[0] || t;
    return s.length > max ? s.slice(0, max - 1) + "…" : s;
  }
  // List rows only: drop hand-off boilerplate (process sentences, "收到：", task=ids, commit hashes, file tails)
  // so a row reads as its business point. Nothing is inferred; the detail keeps the original text.
  const PROC_PART = /^(?:并|再|请|另)?\s*(?:你|Mach)?\s*(?:代为|帮忙|顺便)?\s*(?:登记|complete\b|标记(?:为)?完成|记录(?:后|即可)|归档本)/i;
  function tidy(s) {
    let t = String(s || "")
      .replace(/^(?:收到|已收到|好的)[：:，,]\s*/, "")
      .replace(/^盘点出\s*\d+\s*个[^：:]{0,6}待决[：:]\s*/, "")
      .replace(/\btask=[\w.-]+/g, "")
      .replace(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/g, "")
      .replace(/\s+[\w./-]*\/[\w./-]+\.(?:md|txt|json|png|jpe?g|html|csv|log)\b/g, "")
      .replace(/\s+([，。；、：:）)])/g, "$1").replace(/([（(，。；、：])\s+/g, "$1")
      .replace(/^[，。；、：:\s]+/, "").replace(/[ \t]{2,}/g, " ").trim();
    if ((t.match(/[（(]/g) || []).length > (t.match(/[）)]/g) || []).length && !t.endsWith("…")) t += "…";
    return t;
  }
  const dropProc = (text) => String(text || "").split(/(?<=[。；;！？!?\n])/).filter(p => !PROC_PART.test(p.trim())).join("");
  // A question written with marks is listed by the question itself, never with its marks.
  const unmarked = (text) => window.MachAsk?.parse(text)?.title || text;
  function rowSum(text, max) { const k = tidy(dropProc(unmarked(text))); return k ? tidy(summarize(k, max)) : ""; }
  function rowLine(text, max) { const k = tidy(dropProc(unmarked(text))); return k ? tidy(firstLine(k, max)) : ""; }
  function listTitle(c) { return displayTitle(c).replace(/\s+(?:homes\/[\w.-]+\/)?data\/[\w./*-]+$/, "").replace(/\s+[\w./-]+\.md$/, "").trim(); }

  // ---------------------------------------------------------------- data model
  function inferDept(card) {
    if (card.department && /^[a-z0-9][a-z0-9-]{0,40}$/.test(card.department)) return { dept: card.department, basis: card.assignmentBasis ? String(card.assignmentBasis) : "" };
    const title = String(card.title || "");
    for (const r of DEPT_RULES) if (r.re.test(title)) return { dept: r.dept, basis: `按任务名中的“${(title.match(r.re) || [r.word])[0]}”归入${deptOf(r.dept).full}` };
    return { dept: "ceo", basis: "无明确归属依据，暂由 CEO 统筹，待分配" };
  }
  function actionOf(c) {
    const text = `${c.title || ""} ${c.reason || ""}`;
    if (RE_APPROVE.test(text)) return "approve";
    if (RE_SUPPLY.test(text)) return "supply";
    if (String(c.key || "").startsWith("lane:")) return "supply";
    return "decide";
  }
  const isAnswered = (c) => (c.answers || []).some(a => ANSWERED.has(a.state));
  // One order on every page: whoever cannot go on without an answer comes first, then the longest wait.
  const askedAt = c => toDate(c.holdSetAt || c.lane?.at || c.updatedAt || c.since)?.getTime() || Infinity;
  const canWait = c => String(c.key || "").startsWith("lane:") || (c.linked || []).length ? 0 : 1;
  const byNeed = (a, b) => canWait(a) - canWait(b) || askedAt(a) - askedAt(b) || 0;

  function normalize(raw) {
    const keep = (arr) => (Array.isArray(arr) ? arr : []).filter(c => c);
    const D = {
      generatedAt: raw.generatedAt, firstmate: raw.firstmate || null,
      mine: keep(raw.mine), answered: keep(raw.answered), history: keep(raw.history), stale: keep(raw.stale),
      deferred: keep(raw.deferred), progress: keep(raw.progress), done: keep(raw.done),
      submissions: Array.isArray(raw.submissions) ? raw.submissions.slice() : [],
      sources: {}, degraded: [],
    };
    for (const [k, v] of Object.entries(raw.sources || {})) if (SOURCES[k]) D.sources[k] = v || {};
    D.degraded = Object.entries(D.sources).filter(([, v]) => v && v.ok === false).map(([k]) => k);
    if (Array.isArray(raw.degraded)) for (const k of raw.degraded) if (SOURCES[k] && !D.degraded.includes(k)) D.degraded.push(k);
    D.complete = !D.degraded.includes("backlog") && !D.degraded.includes("lanes");
    if (!S.org.editable && raw.org) { const list = Array.isArray(raw.org) ? raw.org : raw.org.departments; if (Array.isArray(list) && list.length) setOrg(list); }

    if (!Array.isArray(raw.answered)) { // older snapshot: answered items still sit in `mine`
      D.answered = D.mine.filter(isAnswered);
      D.mine = D.mine.filter(c => !isAnswered(c));
    }
    // One event, one row: a worker question whose task already has a hold that names it as its origin
    // is shown inside that hold (older snapshots do not merge these yet).
    const holds = [...D.mine, ...D.answered].filter(c => String(c.key || "").startsWith("fm:"));
    const merged = new Set();
    for (const lane of D.mine.filter(c => String(c.key || "").startsWith("lane:"))) {
      const host = holds.find(hc => hc.origin && hc.origin === lane.id);
      if (!host) continue;
      (host.linked = host.linked || []).push(lane);
      merged.add(lane.key);
    }
    D.mine = D.mine.filter(c => !merged.has(c.key));
    D.mine.sort(byNeed);

    const lists = { mine: "inbox", answered: "inbox", history: "inbox", stale: "inbox", deferred: "inbox", progress: "progress", done: "done" };
    D.byKey = new Map(); D.byId = new Map();
    for (const [list, view] of Object.entries(lists)) for (const c of D[list]) {
      c._list = list; c._view = view;
      D.byKey.set(c.key, c);
      if (c.id && c.source !== "desk") { if (!D.byId.has(c.id)) D.byId.set(c.id, []); D.byId.get(c.id).push(c); }
    }
    for (const c of D.byKey.values()) {
      const task = String(c.key || "").startsWith("lane:") ? (D.byId.get(c.id) || []).find(x => x._list === "progress") : null;
      const dd = task && !c.department ? inferDept(task) : inferDept(c);
      c._dept = dd.dept; c._basis = dd.basis;
      const parent = c.parentTaskId || (c.origin && c.origin !== c.id ? c.origin : null);
      c._parent = parent || null;
      c._action = c._list === "mine" || c._list === "answered" || c._list === "history" ? actionOf(c) : null;
    }
    // children index (from parentTaskId/origin, plus the server's own children list)
    D.kids = new Map();
    const addKid = (p, id) => { if (!p || !id || p === id) return; if (!D.kids.has(p)) D.kids.set(p, new Set()); D.kids.get(p).add(id); };
    for (const c of D.byKey.values()) if (c.id && c.source !== "desk" && !String(c.key).startsWith("lane:")) addKid(c._parent, c.id);
    for (const c of D.byKey.values()) for (const k of c.children || []) addKid(c.id, k.id);
    D.subsByNote = new Map(D.submissions.map(s => [s.noteId, s]));
    return D;
  }
  // The best card for a task id: an open call first, then live work, then history.
  function cardForTask(id) {
    const list = (S.data && S.data.byId.get(id)) || [];
    const rank = { mine: 0, answered: 1, progress: 2, stale: 3, history: 4, deferred: 5, done: 6 };
    return list.slice().sort((a, b) => rank[a._list] - rank[b._list])[0] || null;
  }
  function titleForTask(id) { const c = cardForTask(id); return c ? displayTitle(c) : null; }
  // Display names: the organisation is Mach. Original titles stay in the technical details.
  const DISPLAY = {};
  function displayTitle(c) {
    const title = rawDisplayTitle(c);
    // Preserve the raw title and dependencies in technical details and search.
    const plain = title.replace(/(?:\s+blocked-by:\s+mach-r\d+-[a-z0-9][a-z0-9._-]*)+\s*$/, "")
      .replace(/(?:\s*\((?:repo|kind|since|done|hold|hold-kind|reported?|local)\b[^()]*\))+\s*$/, "")
      .replace(/\s+\(?(?:homes\/[\w.-]+\/)?data\/[\w.-]+\/[^\s()]+\.\w{1,5}\)?\s*$/, "").trim();
    return plain || title;
  }
  function rawDisplayTitle(c) {
    if (!c) return "";
    if (typeof c.displayTitle === "string" && c.displayTitle) return c.displayTitle;
    if (DISPLAY[c.id]) return DISPLAY[c.id];
    return String(c.title || c.id || "").replace(/工人/g, "执行端").replace(/\s{2,}/g, " ").trim();
  }
  function deptCounts(dept) {
    const D = S.data; if (!D) return { due: null, run: null, done: null };
    const f = (l) => l.filter(c => c._dept === dept).length;
    return { due: f(D.mine), run: f(liveProgress()), done: f(D.done), answered: f(D.answered) };
  }

  // ---------------------------------------------------------------- routing
  function parseHash() {
    const raw = location.hash.replace(/^#/, "");
    const legacy = { mine: "inbox", subs: "submissions", progress: "progress", done: "done" };
    if (legacy[raw]) return { view: legacy[raw], dept: null, key: null, q: "", f: "all" };
    if (raw === "new" || raw === "/new") return { view: "inbox", dept: null, key: null, q: "", f: "all", compose: true };
    const [path, qs] = raw.split("?");
    const parts = (path || "").split("/").filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch { return ""; } });
    const params = new URLSearchParams(qs || "");
    let view = parts[0] || "inbox", dept = null, key = null;
    if (view === "dept") { dept = /^[a-z0-9][a-z0-9-]{0,40}$/.test(parts[1] || "") ? parts[1] : "ceo"; key = parts[2] || null; }
    else { if (!VIEWS[view] || view === "dept") view = "inbox"; key = parts[1] || null; }
    if (view === "work" && params.get("mode") === "iso") {
      view = "office";
      params.delete("mode");
      const tail = params.toString();
      history.replaceState(history.state, "", "#/office" + (key ? "/" + enc(key) : "") + (tail ? "?" + tail : ""));
    }
    const f = params.get("f");
    const mode = ["overview", "board", "timeline"].includes(params.get("mode")) ? params.get("mode") : "overview";
    const wd = /^[a-z0-9][a-z0-9-]{0,40}$/.test(params.get("d") || "") ? params.get("d") : null;
    const tlr = ["auto", "3h", "today", "all"].includes(params.get("r")) ? params.get("r") : "auto";
    return { tlr, view, dept, key, q: (params.get("q") || "").slice(0, 120), f: ACTIONS[f] ? f : "all", compose: params.get("new") === "1", chat: params.get("chat") === "1", mode, wd };
  }
  function basePath(r = S.route) { return r.view === "dept" ? `#/dept/${r.dept}` : `#/${r.view}`; }
  function qsPart(extra) {
    const p = new URLSearchParams();
    if (S.route.view === "work") { if (S.mode !== "overview") p.set("mode", S.mode); if (S.wd) p.set("d", S.wd); if (S.mode === "timeline" && S.tlr && S.tlr !== "auto") p.set("r", S.tlr); }
    if (S.route.view === "office") {
      if (S.wd) p.set("d", S.wd);
      if (S.officeView) p.set("view", S.officeView);
    }
    const stage = workStage();
    if (stage) p.set("s", stage);
    if (S.q) p.set("q", S.q); if (S.f !== "all") p.set("f", S.f);
    for (const [k, v] of Object.entries(extra || {})) p.set(k, v);
    const s = p.toString(); return s ? "?" + s : "";
  }
  function hrefFor(key, r = S.route) { return basePath(r) + (key ? "/" + enc(key) : "") + qsPart(); }
  function hrefForTask(id) {
    const c = cardForTask(id);
    return hrefFor(c ? c.key : "task:" + id);
  }
  function go(href, replace) {
    if (replace) { history.replaceState(history.state, "", href); onRoute(); }
    else if (location.hash === href) onRoute();
    else location.hash = href.slice(1);
  }
  function workStage() {
    if (S.route.view !== "office" && !(S.route.view === "work" && S.mode === "board")) return "";
    const id = new URLSearchParams(location.hash.split("?")[1]).get("s");
    return STAGES.some(s => s.id === id) ? id : "";
  }
  function listKey() {
    const stage = workStage();
    const mode = S.route.view === "work" ? S.mode + "|" + (S.wd || "") : S.route.view === "office" ? S.wd || "" : "";
    return `${S.route.view}|${S.route.dept || ""}|${S.q}|${S.f}|${mode}` + (stage ? "|" + stage : "");
  }

  // ---------------------------------------------------------------- network
  // Every request has a deadline. One that is never answered would otherwise stop all later ones for good.
  function deadline(ms) {
    const c = new AbortController();
    setTimeout(() => c.abort(new Error("timeout")), ms);
    return c.signal;
  }
  const getUrl = (url, ms = 30000) => fetch(url, { credentials: "same-origin", cache: "no-store", signal: deadline(ms) });
  async function session() {
    const r = await getUrl("/api/session");
    if (!r.ok) throw new Error("session " + r.status);
    S.csrf = (await r.json()).csrf;
  }
  async function post(path, payload, retried) {
    try { if (!S.csrf) await session(); } catch { return { status: 0, body: { ok: false } }; }
    let r;
    try {
      r = await fetch(path, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-Desk-CSRF": S.csrf }, body: JSON.stringify(payload), signal: deadline(30000) });
    } catch { return { status: 0, body: { ok: false } }; }
    let body = {};
    try { body = await r.json(); } catch {}
    if (r.status === 403 && body.retry === "reload" && !retried) { // token rotated: fetch a fresh one and send the same request id again
      S.csrf = null; return post(path, payload, true);
    }
    return { status: r.status, body: body || {} };
  }
  function outcome(res) {
    const b = res.body || {};
    if (b.ok && b.saved && b.announced !== false) return { cls: "ok", text: b.outcome === "replay" ? "此前已提交，本次未重复发送" : "已提交，Mach 已收到", saved: true, noteId: b.noteId };
    if (b.ok && b.saved) return { cls: "warn", text: "已保存，但通知未发出", saved: true, noteId: b.noteId, announce: true };
    const map = { 0: "无法连接 Mach 本机服务，内容已保留，可直接重试", 409: "该事项已不在待处理列表（可能刚被处理），列表已刷新", 429: "提交过于频繁，请稍后重试", 403: "页面令牌已过期，请重试", 413: "内容过长" };
    const text = map[res.status] || (res.status === 422 && b.error ? dejargon(b.error) : "保存失败，可直接重试（不会重复提交）");
    return { cls: "bad", text, saved: false, conflict: res.status === 409 };
  }
  function requestId() {
    const a = crypto.getRandomValues(new Uint8Array(16));
    a[6] = (a[6] & 0x0f) | 0x40; a[8] = (a[8] & 0x3f) | 0x80;
    const x = Array.from(a, b => b.toString(16).padStart(2, "0")).join("");
    return `desk-${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
  }
  // Same content -> same request id, so any retry is replayed by the server instead of delivered twice.
  function attemptId(key, fp) {
    const cur = S.attempts.get(key);
    if (cur && cur.fp === fp) return cur.requestId;
    const rec = { fp, requestId: requestId() }; S.attempts.set(key, rec); keepDrafts(); return rec.requestId;
  }

  async function load(fresh) {
    if (S.loading) return;
    S.loading = true; $("#refresh").classList.add("spin");
    try {
      const r = await getUrl("/api/snapshot" + (fresh ? "?fresh=1" : ""), 20000);
      if (!r.ok) throw new Error(String(r.status));
      S.raw = await r.json(); S.data = normalize(S.raw); S.fetchErr = null; S.syncedAt = new Date();
      settleDelivered();
      tellStray();
      sweepNews();
    } catch (e) { S.fetchErr = e && e.message ? e.message : "network"; }
    finally {
      S.loading = false; $("#refresh").classList.remove("spin"); renderAll(true);
      if (S.pendingChat && S.data) { const k = S.pendingChat; S.pendingChat = null; chatFromKey(k); }
    }
  }
  function ownedArtifact(id,a) {
    if (!id || (a?.task && a.task!==id) || typeof a?.url!=="string" || !a.url.startsWith("/api/artifact?") || a.url.includes("#")) return false;
    const params=new URLSearchParams(a.url.slice(a.url.indexOf("?")+1));
    return params.getAll("task").length===1 && params.get("task")===id && params.getAll("file").length===1 && !!params.get("file");
  }
  async function getContext(id, force) {
    const hit = S.ctx.get(id);
    if (hit?.pending) return hit.ready;
    if (hit && !force && Date.now() - hit.at < 20000) return hit;
    const rec = { at: Date.now(), pending: true, data: hit ? hit.data : null, status: hit ? hit.status : 0, okAt: hit ? hit.okAt : 0, failed: !!(hit && hit.failed) };
    let finish;
    rec.ready=new Promise(resolve=>{finish=resolve;});
    S.ctx.set(id, rec);
    let ok = false;
    try {
      const r = await getUrl("/api/context?task=" + enc(id));
      rec.status = r.status;
      const data = r.ok ? await r.json() : null;
      if (data?.task === id) { ok = true; rec.okAt = Date.now(); rec.data = {...data,
        artifacts:Array.isArray(data.artifacts)?data.artifacts.filter(a=>ownedArtifact(id,a)):[],
        events:Array.isArray(data.events)?data.events.filter(e=>e && (!e.task || e.task===id)):[],
        links:Array.isArray(data.links)?data.links.filter(l=>l && (!l.task || l.task===id)):[]}; }
      else if (r.status === 404) rec.data = null; // no such task any more: an answer, not a failure
    } catch { rec.status = 0; }
    // A failed refresh keeps what was read before. The page says so and asks again on the next round.
    rec.failed = !ok && rec.status !== 404;
    rec.pending = false; rec.at = Date.now();
    delete rec.ready;finish(rec);
    // The list (or timeline) may have started this request before the task was opened.
    const selected = resolveDetail(S.detailKey);
    if (S.detailKey && (selected?.card?.id || selected?.id) === id) renderDetail(mayHold());
    return rec;
  }

  // ---------------------------------------------------------------- shared row
  // The three list pages (进行中 / 已完成 / 提交记录) share one row layout (o.cols): title, then one secondary
  // line (labels first, then the summary), and fixed status / action / time columns on the right.
  const LIST_VIEWS = new Set(["progress", "done", "submissions"]);
  const listCols = () => LIST_VIEWS.has(S.route.view);
  function row(o) {
    const li = h("li", { class: "row" + (o.child ? " child" : "") + (o.cont ? " cont" : "") + (o.dim ? " dim" : "") + (S.route.key === o.key ? " sel" : ""), "data-key": o.key });
    if (o.cols) {
      const sep = () => h("span", { class: "sep", "aria-hidden": "true" });
      const line = [...(o.sub || []).filter(Boolean), o.summary ? h("span", { class: "row-txt" }, o.summary) : null].filter(Boolean);
      const sid = "s-" + hashId(o.key);
      li.append(h("span", { class: "row-ico " + (o.iconCls || "") }, icon(o.icon)),
        h("div", { class: "row-main" },
          h("a", { class: "row-link", href: o.href, id: "r-" + hashId(o.key), "aria-describedby": line.length ? sid : null }, o.title || "（无标题）"),
          line.length ? h("div", { class: "row-sum row-line", id: sid }, line.map((n, i) => i ? [sep(), n] : n)) : null),
        h("div", { class: "row-side" },
          h("span", { class: "row-st", title: o.status ? o.status.textContent : null }, o.status || []),
          h("span", { class: "row-op" }, o.op || []),
          h("span", { class: "row-time" }, o.time || "")));
      S.visible.push(o.key);
      return li;
    }
    const main = h("div", { class: "row-main" },
      h("a", { class: "row-link", href: o.href, id: "r-" + hashId(o.key), "aria-describedby": o.summary ? "s-" + hashId(o.key) : null }, o.title || "（无标题）"),
      o.summary ? h("div", { class: "row-sum", id: "s-" + hashId(o.key) }, o.summary) : null,
      o.sub && o.sub.filter(Boolean).length ? h("div", { class: "row-sub" }, o.sub.filter(Boolean).map((n, i) => i ? [h("span", { class: "sep", "aria-hidden": "true" }), n] : n)) : null);
    li.append(h("span", { class: "row-ico " + (o.iconCls || "") }, icon(o.icon)), main,
      h("div", { class: "row-side" }, o.side || [], h("span", { class: "row-time" }, o.time || "")));
    S.visible.push(o.key);
    return li;
  }
  function hashId(s) { let x = 0; for (const ch of String(s)) x = (x * 31 + ch.codePointAt(0)) >>> 0; return x.toString(36); }
  function tag(cls, ic, text) { return h("span", { class: "tag " + (cls || "") }, ic ? icon(ic) : null, text); }
  function actionTag(a) { const A = ACTIONS[a]; return A ? tag(a, A.icon, A.label) : null; }
  function engineEl(lane) { if (!lane || !lane.engine) return null; return h("span", { class: "eng" }, icon(/codex/i.test(lane.engine) ? "i-code" : "i-terminal"), lane.engine); }
  function deptPill(id) { if (!id) return null; const d = deptOf(id); return h("span", { class: "dept-pill" }, icon(d.icon), d.name); }
  // Department sections in org order, plus any department a task names that the org list does not know.
  function deptGroups(list) {
    const ids = new Set(list.map(c => c._dept));
    return [...DEPTS.filter(d => ids.has(d.id)), ...[...ids].filter(id => !DEPT[id]).map(deptOf)];
  }
  function parentEl(c) {
    if (!c._parent) return null;
    const t = titleForTask(c._parent);
    return t ? h("span", { class: "dept-pill" }, icon("i-parent"), "属于 " + clip(t, 24)) : null;
  }
  const clip = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
  // Where a task stands, decided in one place and worded the same on every page.
  function laneInfo(c) {
    const state = window.MachIso.stateOf({ S, isAnswered, laneAt }, c), [ic, cls] = LOOK[state] || LOOK.stale;
    // Set only while what came of the answer is the latest word on the task.
    const result = Object.values(window.MachWords.RESULT).includes(state) ? c.outcome : null;
    return { state, label: window.MachWords.word(state, c._action), why: window.MachWords.why(state), icon: ic, cls, result };
  }
  const stateWord = c => ({ history: "两天前的问题，未核实", stale: "可能无需答复", deferred: "延后处理" })[c._list] || laneInfo(c).label;
  function matches(c) {
    if (!S.q) return true;
    const hay = [c.title, c.reason, c.id, c.label, c.lane && c.lane.text, deptOf(c._dept).full, ...(c.linked || []).map(l => l.reason)].join(" ").toLowerCase();
    return S.q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
  }

  // Context is per task. Never assign a task-wide decision to one of several questions.
  const wording = value => typeof value === "string" ? value.trim() : "";
  function reviewFor(c, ctx) {
    if (!c.id || ctx?.task !== c.id || !wording(ctx.review?.summary)) return null;
    if (ctx.review.task && ctx.review.task !== c.id) return null;
    if (ctx.review.decisionKey && ctx.review.decisionKey !== c.decisionKey) return null;
    if (canReply(c)) {
      if (c._list !== "mine" || (S.data.byId.get(c.id) || []).filter(x => x._list === "mine" || x._list === "answered").length !== 1) return null;
    }
    return ctx.review;
  }
  function requestedBy(c) {
    if (String(c.key).startsWith("fm:")) return "Firstmate";
    if (!String(c.key).startsWith("lane:")) return "原始请求";
    const lane = c.lane || S.data.byId.get(c.id)?.find(x => x._list === "progress")?.lane;
    return lane?.engine ? lane.engine + " 执行端" : "执行端";
  }
  const question = c => wording(c.reason) || displayTitle(c);
  // A row can acquire another decision while open, then return after a refresh.
  // Keep one slot per actual question. Bind older in-memory retries once only.
  const askIdentity = c => JSON.stringify([c.id,c.key,c.decisionKey || "",c.decisionKey ? "" : wording(c.reason)]);
  function answerKey(c) {
    const name="ask:"+askIdentity(c), legacy="ans:"+c.key;
    for(const map of [S.drafts,S.attempts]) {
      if(!map.has(legacy))continue;
      if(!map.has(name))map.set(name,map.get(legacy));
      map.delete(legacy);
    }
    return name;
  }
  const DRAFT_NOTE="草稿仅保存在当前标签页，刷新后保留，最长 24 小时";
  const draftFor=c=>S.drafts.get(answerKey(c)) || "";
  const hasDraft = c => !!c && [c,...(c.linked || [])].some(x=>draftFor(x).trim() || S.picks.has(answerKey(x)));
  // What would be sent right now: the chosen option, the words, or both.
  function written(key) {
    const pick = S.picks.get(key), words = (S.drafts.get(key) || "").trim();
    return pick ? window.MachAsk.answer(pick, words) : words;
  }
  // A long question is cut short on its way into the list. The task's own record has it in full. This is
  // only for reading: the draft stays tied to the text of the list.
  function fullText(c) {
    const text = question(c), head = text.replace(/\s*(?:…|\.\.\.)$/, "");
    if (head === text || head.length < 40) return "";
    const found = new Set();
    for (const e of S.ctx.get(c.id)?.data?.events || []) {
      const at = String(e.text).indexOf(head);
      if (at >= 0 && e.text.length - at > head.length) found.add(e.text.slice(at).trim());
    }
    return found.size === 1 ? [...found][0] : "";
  }
  // The question as its marks lay it out. Without marks this is null and the plain text is shown.
  function askOf(c, rv) {
    const parse = text => text ? window.MachAsk.parse(text) : null;
    const ask = parse(wording(rv?.decision)) || parse(question(c));
    return ask?.cut ? parse(fullText(c)) || ask : ask;
  }
  // The one line that stands for a question. The room says the same words.
  const askLine = c => askOf(c)?.title || clip(window.MachIso.sayLine({ question, displayTitle }, c), 72);
  // Documents a question names, with the section it points to. Only the exact form of a path counts.
  const NAMED = /(?<![\w./~-])(?:[\w./~-]*\/firstmate\/)?data\/([a-z0-9][a-z0-9._-]{0,79})\/((?:[\w.\u3400-\u9fff-]+\/)*[\w.\u3400-\u9fff-]+?\.(?:md|txt|csv))(?![\w/])/g;
  const CN = "一二三四五六七八九十";
  const numeral = s => /^\d+$/.test(s) ? +s : s.length === 1 ? CN.indexOf(s) + 1 : s[0] === "十" ? 11 + CN.indexOf(s[1]) : (CN.indexOf(s[0]) + 1) * 10 + (s[2] ? CN.indexOf(s[2]) + 1 : 0);
  function namedDocs(text) {
    const out = [];
    for (const m of String(text || "").matchAll(NAMED)) {
      const [raw, task, file] = m;
      if (file.includes("..")) continue;
      const rest = String(text).slice(m.index + raw.length);
      const spot = /^[\s，,]*(?:的)?\s*(?:第\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*[节章条]|(末尾|结尾|最后))/.exec(rest);
      const report = file === "report.md", art = `/api/artifact?task=${enc(task)}&file=${enc(file)}`;
      out.push({ at: m.index, raw, task, file, report, spot: spot ? spot[1] ? numeral(spot[1]) : "end" : 0,
        key: "q:" + task + "/" + file, url: report ? "/api/report?task=" + enc(task) : art });
    }
    return out;
  }
  // A list has no room for the address of a file. The title of the task it belongs to says more. Where that
  // is not known and it is the only one, “报告” says as much as the address does. An English line is left alone.
  function shortPaths(text) {
    const src = String(text || ""), docs = namedDocs(src), out = [];
    const named = n => { const t = titleForTask(n.task); return t && t !== n.task ? "“" + clip(t, 24) + "”" : ""; };
    const bare = new Set(docs.filter(n => !named(n)).map(n => n.url)).size;
    let from = 0;
    for (const n of docs) {
      const name = named(n) || (bare === 1 ? n.report ? "报告" : "文档" : ""), before = src.slice(from, n.at).trimEnd();
      if (!name || /[A-Za-z]$/.test(before)) continue;
      out.push(before, name);
      from = n.at + n.raw.length;
    }
    return out.length ? out.join("") + src.slice(from).replace(/^\s+/, "") : src;
  }
  // What a task handed over, in words that are on record: Firstmate's note, else the start of its report.
  function gist(c) {
    const ctx = S.ctx.get(c.id)?.data, rv = reviewFor(c, ctx), own = ctx?.reportSummary;
    if (rv) return { by: "Firstmate 整理", text: wording(rv.summary) };
    return wording(own?.text) && (!own.task || own.task === c.id) ? { by: "摘自报告", text: wording(own.text) } : null;
  }
  // They come before the task's own documents, because they are what the question is about. A file that
  // cannot be read is left out, and its path stays in the text as it was written.
  function withNamed(c, ctx, docs) {
    if (!canReply(c)) return docs;
    const at = S.detailKey, again = () => { if (S.detailKey === at) renderDetail(mayHold()); };
    const found = [];
    for (const n of [fullText(c) || question(c), ...(c.linked || []).map(question)].flatMap(namedDocs)) {
      if (found.length >= 4 || found.some(d => d.url === n.url)) continue;
      const own = docs.find(d => d.url === n.url), rec = loadDoc(n, again);
      if (!rec.ok || !rec.text) continue;
      // Its own heading, unless that is only a task number. Then the task it belongs to names it better.
      const head = (/^#{1,3}\s+(.+?)\s*#*\s*$/m.exec(rec.text)?.[1] || "").replace(/[*`]/g, "").replace(/^[a-z0-9]+(?:-[a-z0-9]+)*-1\d{3}\b[\s:：·,，—-]*/i, "").trim();
      const title = own?.label || (/[\u3400-\u9fff]{2}/.test(head) ? head : "") || titleForTask(n.task) || head || docName(n.file.split("/").pop());
      found.push({ key: own?.key || n.key, label: clip(title, 18), title, url: n.url, raw: own ? own.raw : n.report ? null : n.url, report: n.report, named: true, from: own ? "" : n.task });
    }
    if (!found.length) return docs;
    const lead = reviewFor(c, ctx)?.primary ? docs.slice(0, 1) : [];
    return [...lead, ...found.filter(d => d.url !== lead[0]?.url), ...docs.filter(d => d !== lead[0] && !found.some(f => f.url === d.url))].map((d, i) => ({ ...d, primary: i === 0 }));
  }
  const docLink = (c, d, spot, path, label) => h("button", { class: "doc-ref", type: "button", title: path, on: { click: () => openNamed(c, d.key, spot) } }, icon("i-file", "sm"), label || d.label);
  function textWithDocs(c, text, docs) {
    const out = [];
    let from = 0;
    for (const n of namedDocs(text)) {
      const d = docs.find(x => x.named && x.url === n.url);
      if (!d) continue;
      out.push(text.slice(from, n.at), docLink(c, d, n.spot, n.raw));
      from = n.at + n.raw.length;
    }
    return out.length ? [...out, text.slice(from)] : text;
  }
  function openNamed(c, key, spot) {
    const owner = askIdentity(c);
    S.docSel.set(owner, key);
    if (spot) S.docOpen.add(JSON.stringify([owner, key]));
    renderDetail();
    $("#d-guide [data-section=evidence]")?.click();
    S.docSpot = { key, spot };
    showSpot();
  }
  // Go to the section the question points to, once the document is there.
  function showSpot() {
    const want = S.docSpot, doc = $("#d-doc"), body = $("#d-body");
    if (!want || !doc || !body || $(".loading", doc)) return;
    S.docSpot = null;
    if (!want.spot || doc.docKey !== want.key) return;
    const md = $(".doc-body .md", doc);
    const number = t => { const m = /^\s*第?\s*(\d{1,2}|[一二三四五六七八九十]{1,3})(?!\.?\d)\s*(?:[.、．:：)）节章\s]|$)/.exec(t); return m ? numeral(m[1]) : 0; };
    const node = want.spot === "end" ? md?.lastElementChild : [...(md?.querySelectorAll("h1,h2,h3,h4") || [])].find(x => number(x.textContent) === want.spot);
    if (!node) return;
    body.scrollTop += Math.round(node.getBoundingClientRect().top - body.getBoundingClientRect().top - 16);
    node.classList.add("spot");
    saveLine(body);
  }
  // Answers written for a question that is settled, changed or gone by now. They were never sent, so they
  // stay readable until their writer throws them away. Without a key: all of them.
  function strayDrafts(key) {
    if (!S.data) return [];
    const open = new Set(), id = key && key.replace(/^(?:fm|task):/, "");
    for (const c of [...S.data.mine, ...S.data.answered, ...S.data.history]) for (const x of [c, ...(c.linked || [])]) open.add(answerKey(x));
    const out = [];
    for (const [k, text] of S.drafts) {
      if (!text.trim() || open.has(k) || S.sending.has(k)) continue;
      let about = null;
      if (k.startsWith("ask:")) try { const [task, row, , reason] = JSON.parse(k.slice(4)); about = { id: String(task), key: String(row), question: String(reason || "") }; } catch {}
      else if (k.startsWith("ans:")) about = { id: k.slice(4).replace(/^fm:|^lane:|:.*$/g, ""), key: k.slice(4), question: "" };
      if (about && (!key || about.key === key || about.id === id || "ask:" + S.answerFocus.get(key) === k)) out.push({ name: k, text: written(k), ...about });
    }
    return out;
  }
  // The question went away while its writer was looking at something else: say so once.
  function tellStray() {
    if (!S.data.complete) return; // a source that could not be read hides questions that are still open
    const late = strayDrafts().filter(d => !S.strayTold.has(d.name));
    for (const d of late) S.strayTold.add(d.name);
    const away = late.filter(d => ![d.key, "task:" + d.id].includes(S.route.key) || (desktop.matches && S.detailFolded));
    if (!away.length) return;
    const [d] = away;
    toast("warn", away.length > 1 ? `${away.length} 个问题已有结果或内容已变更，所写答复尚未提交` : `“${clip(titleForTask(d.id) || d.id, 18)}”已有结果或内容已变更，所写答复尚未提交`,
      { label: "查看原文", fn: () => go(hrefFor(d.key)) });
  }
  async function copyOut(text, el) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const r = document.createRange(); r.selectNodeContents(el);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    try { return document.execCommand("copy"); } catch { return false; }
  }
  function strayBox(key) {
    return strayDrafts(key).map(d => {
      const words = h("div", { class: "kept-words", tabindex: "0", role: "group", "aria-label": "答复原文" }, d.text);
      const copy = h("button", { class: "btn", type: "button", on: { click: async () => {
        if (await copyOut(d.text, words)) toast("ok", "已复制"); else toast("warn", "自动复制失败，原文已选中，请按 ⌘C");
      } } }, "复制原文");
      const drop = h("button", { class: "btn", type: "button", on: { click: () => {
        const focus = [...S.answerFocus].filter(([, v]) => "ask:" + v === d.name);
        S.drafts.delete(d.name); S.picks.delete(d.name); for (const [k] of focus) S.answerFocus.delete(k);
        keepDrafts(); renderDetail(); $("#d-body")?.focus({ preventScroll: true });
        toast("ok", "已丢弃未提交的答复", { label: "恢复", fn: () => {
          S.drafts.set(d.name, d.text); for (const [k, v] of focus) S.answerFocus.set(k, v);
          keepDrafts(); renderDetail();
        } });
      } } }, "丢弃");
      return h("section", { class: "d-sec kept-draft", "aria-label": "未提交的答复" },
        h("h3", {}, "未提交的答复"),
        h("p", { class: "hint" }, "填写期间，该问题已有结果或内容已变更。答复未提交，原文保留在当前标签页，最长 24 小时。"),
        d.question ? h("p", { class: "kept-ask" }, "原问题：" + d.question) : null,
        words, h("div", { class: "d-actions" }, copy, drop));
    });
  }
  function syncDraft(c) {
    const active=hasDraft(c);
    for(const item of taskRows(c.key)) {
      if(item.matches(".row,.iso-task,.kcard"))item.classList.toggle("has-draft",active);
      const marker=item.querySelector(".local-draft");
      if(marker)marker.hidden=!active;
    }
    if(S.detailKey===c.key) {
      const nav=$("#d-guide");
      if(nav)nav.classList.toggle("has-draft",active);
    }
  }
  function syncDraftList() {
    if(!S.data || !S.drafts.size)return;
    for(const row of document.querySelectorAll("#view :is(.row,.iso-task,.kcard)[data-key]")) {
      const c=S.data.byKey.get(row.dataset.key);
      if(c && ["mine","answered","history"].includes(c._list))
        row.classList.toggle("has-draft",hasDraft(c));
    }
  }
  const orgLoads = new Set();
  function pendingOrigin(c) {
    if (!S.data || c._list !== "mine" || !c.id || c.source === "desk") return null;
    const rec = S.ctx.get(c.id);
    if (!S.ctxUnavailable && !orgLoads.has(c.id) && orgLoads.size < 3 && (!rec || (!rec.pending && Date.now() - rec.at > 120000))) {
      orgLoads.add(c.id);
      getContext(c.id).then(() => { if (S.data) S.data.mine.filter(x => x.id === c.id).forEach(x => patchPendingRow(x.key)); }).finally(() => {
        orgLoads.delete(c.id); // at most 3 at a time: the next listed ask still waiting starts now
        const next = S.data && S.data.mine.find(x => x.id && x.source !== "desk" && !S.ctx.has(x.id) && !orgLoads.has(x.id));
        if (next) patchPendingRow(next.key);
      });
    } else if (rec && rec.pending && !orgLoads.has(c.id)) setTimeout(() => patchPendingRow(c.key, true), 1200);
    return reviewFor(c, rec?.data);
  }
  function pendingSum(c, rv) {
    if (c._list !== "mine") return rowSum(c.reason) || rowLine(c.lane?.text);
    const set = askOf(c, rv), ask = set?.title || shortPaths(wording(rv?.decision) || question(c));
    const summary = shortPaths(wording(rv?.summary)), ways = set?.options.length;
    return [ask !== listTitle(c) ? h("span", {}, ask, ways ? h("em", { class: "row-ways" }, ways + " 选 1") : null) : null,
      summary && summary !== ask && summary !== listTitle(c) ?
        h("span", { class: "row-brief" }, h("b", {}, "Firstmate 整理"), summary) : null];
  }
  // Update one listed ask in place once its review arrives: no re-render, so focus and other rows stay put.
  function patchPendingRow(key, retry) {
    const c = S.data && S.data.byKey.get(key);
    const li = c && c._list === "mine" ? [...document.querySelectorAll("#view li.row[data-key]")].find(x => x.dataset.key === key) : null;
    if (!li) return;
    const rec = S.ctx.get(c.id);
    if (rec && rec.pending) { if (retry) setTimeout(() => patchPendingRow(key, false), 1500); return; }
    const sum = $(".row-sum", li);
    if (sum) fill(sum, pendingSum(c, pendingOrigin(c)));
  }

  function pendingRow(c, opts = {}) {
    const linkedAsk = (c.linked || []).length ? h("span", { class: "dept-pill" }, icon("i-supply"), "含执行中的提问") : null;
    const answered = c._list === "answered";
    const quiet = answered || c._list === "history"; // older asks stay listed but step back from the current ones
    const pendingDelivery = c.pendingDelivery || (c.answers || []).some(a => a.state === "unannounced");
    const side = [];
    const o = pendingOrigin(c);
    const kind = c._action && !answered && ACTIONS[c._action] ? h("span", { class: "act-k " + (quiet ? "" : c._action) }, ACTIONS[c._action].label) : null;
    if (answered) side.push(pendingDelivery ? tag("warn", "i-alert", window.MachWords.word("unannounced")) : answerTag(c));
    const href = hrefFor(c.key);
    const verb=answered?"查看":c._action==="supply"?"补充":"答复";
    if (!opts.noAct) side.push(h("a", { class: "row-act" + (quiet ? " quiet" : ""), href: answered ? href : href + (href.includes("?") ? "&" : "?") + "reply=1", "aria-label": verb+" · "+displayTitle(c) }, icon(answered ? "i-chev-r" : c._action==="supply"?"i-edit":"i-reply", "sm"), verb));
    const item = row({
      key: c.key, href: hrefFor(c.key), title: listTitle(c), summary: answered && laneInfo(c).result ? resultLine(c.outcome) : pendingSum(c, o),
      icon: ACTIONS[c._action] ? ACTIONS[c._action].icon : "i-inbox", iconCls: quiet ? "" : c._action,
      sub: [kind, opts.showDept ? deptPill(c._dept) : null, c._list === "mine" ? requestedBy(c) : null, parentEl(c), linkedAsk],
      side, time: timeEl(c.holdSetAt || c.updatedAt || c.since, !c.holdSetAt), dim: quiet,
    });
    if (c._list === "mine") item.classList.add("pending-row");
    const sub=$(".row-sub",item) || $(".row-main",item);
    sub.append(h("span",{class:"local-draft",hidden:!hasDraft(c),title:DRAFT_NOTE},icon("i-edit","sm"),"草稿"));
    return item;
  }
  function taskRow(c, o = {}) {
    const li = laneInfo(c);
    const done = c._list === "done";
    const side = [];
    const status = !done ? tag(li.cls === "bad" ? "bad" : li.cls === "supply" ? "warn" : "plain", null, li.label) : null;
    if (status) status.title = li.why;
    if (status) side.push(status);
    // Done: an answered call shows as answered (its old question is labelled as such); only a real
    // completion date is shown as one, else the answer time, labelled; never an unrelated date.
    const doneAt = done ? stepText(c, "完成") : null;
    const replied = done && (c.answers || []).length > 0;
    const repliedAt = replied ? (c.answers || []).map(a => a && a.at).filter(Boolean).sort().pop() : null;
    const came = c.outcome && (done || li.result) ? c.outcome : null;
    const repliedTag = done && came ? resultTag(came.state) : replied ? tag("plain", "i-check", "已答复") : null;
    if (repliedTag) side.push(repliedTag);
    const report = done && (c.report || c.reportAvailable) ? h("button", { class: "row-act quiet", type: "button", "data-report": c.id, "aria-label": `阅读报告：${displayTitle(c)}` }, icon("i-file", "sm"), "报告") : null;
    if (report) side.push(report);
    // An update on a completed task is useful context, but is not a completion date.
    const recordAt = done && !doneAt && !repliedAt && (c.lane?.at || c.updatedAt);
    const record = recordAt && timeEl(recordAt);
    const lastNote = done && c.lane?.state==="done" && window.MachIso?.progressText?.(c.lane.text);
    const oldQuestion = done && c.reason && rowSum(c.reason);
    const summary=came ? resultLine(came) : done ? oldQuestion ? (replied?"原问题 · ":"")+oldQuestion :
      lastNote && lastNote!==listTitle(c) && !/^暂无/.test(lastNote) ? lastNote : "" :
      c.source==="desk"?standText(c.submission):((line) => line && window.MachWords.before(li.state, c.lane.state) + line)(rowLine(c.lane?.text));
    const kidsCount = o.kidsHere ? null : (S.data.kids.get(c.id) || new Set()).size;
    const item = row({
      cols: listCols(), status: status || repliedTag, op: report || markBtn(c.submission, true),
      key: c.key, href: hrefFor(c.key), title: listTitle(c),
      summary,
      icon: done ? "i-done" : li.icon, iconCls: done ? "okc" : li.cls,
      sub: [c.takenUp || c.submission?.takenUp ? h("span", { class: "dept-pill" }, icon("i-refresh"), "撤回后仍接单") : null, o.showDept || (done && !summary && S.route.view==="done") || (o.child && c._root && c._root._dept !== c._dept) ? deptPill(c._dept) : null, o.child ? null : parentEl(c), kidsCount ? h("span", { class: "dept-pill" }, icon("i-branch"), `${kidsCount} 个分支`) : null],
      side: c.submission ? [...side, markBtn(c.submission, true)] : side, time: !done && came ? timeEl(came.at) : done ? (doneAt ? h("span", {}, "完成 ", timeEl(doneAt,true)) : repliedAt ? h("span", {}, "答复 ", timeEl(repliedAt)) : record ? h("span", {}, "记录 ",record) : null) : timeEl((c.lane && c.lane.at) || (c.submission && c.submission.at) || c.since, !(c.lane && c.lane.at) && !c.submission),
      child: o.child, cont: o.cont,
    });
    item.dataset.stage=stageOf(c);
    return item;
  }
  function stepText(c, name) { const s = (c.steps || []).find(x => x.step === name); const m = s && /(\d{4}-\d{2}-\d{2})/.exec(s.text || ""); return m ? m[1] : null; }

  // Parent → branch nesting inside one list; branches whose parent is elsewhere stay top level.
  function hierRows(list, opts = {}) {
    const ids = new Set(list.map(c => c.id));
    const byParent = new Map();
    const tops = [];
    for (const c of list) {
      if (c._parent && ids.has(c._parent) && c._parent !== c.id) { if (!byParent.has(c._parent)) byParent.set(c._parent, []); byParent.get(c._parent).push(c); }
      else tops.push(c);
    }
    const out = [];
    const walk = (c, depth) => {
      const kids = byParent.get(c.id) || [];
      out.push(taskRow(c, { ...opts, child: depth > 0, kidsHere: kids.length > 0, cont: opts._cont }));
      kids.forEach((k, i) => { opts._cont = i < kids.length - 1; walk(k, depth + 1); });
      opts._cont = false;
    };
    tops.forEach(c => walk(c, 0));
    return out;
  }

  function groupEl(head, rows, extra) {
    if (!rows.length) return null;
    return h("section", { class: "group", "aria-label": head.label },
      h("div", { class: "group-h" }, head.icon ? icon(head.icon) : null, h("span", {}, head.label), head.n !== undefined ? h("span", { class: "n" }, head.n) : null, head.hint ? h("span", { class: "hint" }, head.hint) : null),
      h("ul", { class: "rows" }, rows), extra || null);
  }
  function foldEl(id, label, ic, cards, makeRow, hint) {
    const list = cards.filter(matches);
    if (!cards.length) return null;
    if (S.q && !list.length) return null;
    const open = S.folds.has(id) || (!!S.q && list.length > 0);
    const btn = h("button", { class: "fold-h", type: "button", "aria-expanded": String(open), "data-fold": id },
      icon("i-chev-r", "chev"), icon(ic), h("span", {}, label), h("span", { class: "n" }, S.q ? `${list.length} / ${cards.length}` : String(cards.length)), hint ? h("span", { class: "hint" }, hint) : null);
    const wrap = h("section", { class: "fold" }, btn);
    if (open) {
      const limit = S.showAll.has(id) || S.q ? list.length : 30;
      wrap.append(h("ul", { class: "rows" }, list.slice(0, limit).map(makeRow)));
      if (list.length > limit) wrap.append(h("button", { class: "more-btn", type: "button", "data-more": id }, `显示其余 ${list.length - limit} 件`));
    }
    return wrap;
  }
  function notice(kind, text, action) {
    return h("div", { class: "notice" + (kind === "warn" ? " warn" : ""), role: "status" }, icon("i-alert"), h("span", {}, text), action || null);
  }
  function sourceNotice(keys) {
    const bad = keys.filter(k => S.data.degraded.includes(k));
    if (!bad.length) return null;
    const what = bad.map(k => SOURCES[k]).join("、");
    return notice("bad", `${what}无法读取，仅显示已载入的记录。`, h("button", { type: "button", "data-act": "refresh" }, "重试"));
  }
  function emptyEl(ic, title, text) { return h("div", { class: "empty" }, icon(ic), h("b", {}, title), text ? h("div", {}, text) : null); }

  // ---------------------------------------------------------------- views
  // How many wait, and the choice between kinds where there is more than one.
  function chipsEl(list, shown) {
    const matching=list.filter(matches), all = !S.q && S.f === "all";
    const counts = Object.fromEntries(ACTION_ORDER.map(a => [a, matching.filter(c => c._action === a).length]));
    const present = ACTION_ORDER.filter(a => list.some(c=>c._action===a) || S.f === a);
    if (!list.length) return null;
    const chip = (id, label, ic, n) => h("button", { class: "chip", type: "button", "aria-pressed": String(S.f === id), "data-filter": id }, ic ? icon(ic) : null, label, n !== undefined ? h("span", { class: "n" }, n) : null);
    const count = h("span", { class: "in-count" }, S.q ? "搜索到 " : S.data.complete ? "" : "本次读取不完整，已读取 ", h("b", {}, shown.length), S.q ? " 件" : " 件待答复",
      all && shown.length > 1 && shown.every(canWait) ? h("span", { class: "in-how" }, "按等待时长排序") : null);
    return h("div", { class: "chips", role: "toolbar", "aria-label": "按需要的动作筛选" }, count,
      present.length > 1 || S.f !== "all" ? [chip("all", "全部"), present.map(a => chip(a, ACTIONS[a].label, ACTIONS[a].icon, counts[a]))] : null);
  }

  function renderInbox(v, dept) {
    const D = S.data;
    const inDept = (c) => !dept || c._dept === dept;
    const pend = D.mine.filter(inDept);
    const shown = pend.filter(c => matches(c) && (S.f === "all" || c._action === S.f));
    if (!dept) { newsEl(v); const ch = chipsEl(pend, shown); if (ch) v.append(ch); }
    const n = sourceNotice(["backlog", "lanes"]); if (n) v.append(n);
    if (!pend.length && !D.answered.filter(inDept).length) {
      if (!dept) v.append(D.complete ? emptyEl("i-check", "已全部处理", "暂无待审批、待补充或待决定的事项") : emptyEl("i-alert", "暂时无法确认", "部分数据无法读取，稍后自动重试"));
    } else if (!shown.length && pend.length) {
      v.append(h("div", { class: "empty sm" }, S.q ? `未找到匹配“${S.q}”的事项` : "该类别暂无事项"));
    }
    if (dept) {
      v.append(groupEl({ label: "待我处理", icon: "i-inbox", n: shown.length }, shown.map(c => pendingRow(c))) || "");
    } else {
      // One list in the order of the office: who cannot go on without an answer, then who asked first.
      const rows = list => list.map(c => pendingRow(c, { showDept: true }));
      const held = shown.filter(c => !canWait(c)), rest = shown.filter(canWait);
      if (held.length) v.append(groupEl({ label: "优先答复", icon: "i-hourglass", n: held.length, hint: "答复后任务才能继续" }, rows(held)));
      if (rest.length) v.append(held.length ? groupEl({ label: "其余", icon: "i-inbox", n: rest.length, hint: "按等待时长排序" }, rows(rest))
        : h("section", { class: "group", "aria-label": "待答复" }, h("ul", { class: "rows" }, rows(rest))));
    }
    const ans = D.answered.filter(inDept).filter(matches);
    if (ans.length) {
      const needs = ans.some(c => c.pendingDelivery || (c.answers || []).some(a => a.state === "unannounced"));
      if (needs) S.folds.add("answered" + (dept || ""));
      const f = foldEl("answered" + (dept || ""), window.MachWords.word("answered"), "i-reply", D.answered.filter(inDept), c => pendingRow(c, { showDept: !dept }), needs ? "有答复未送达" : "记录后自动移出");
      if (f) v.append(f);
    }
    if (!dept) {
      const sn = sourceNotice(["rules"]);
      const st = foldEl("stale", "可能无需答复", "i-hourglass", D.stale, c => pendingRow(c, { showDept: true, noAct: true }), "有记录显示事项可能已结束");
      if (st) { v.append(st); if (sn) v.append(sn); }
      const old = foldEl("history", "两天前的问题", "i-archive", D.history, c => pendingRow(c, { showDept: true }), "是否仍有效，尚未核实");
      // Nobody reads through a pile of old questions. Asking for a check is one step, and it stays the reader's to send.
      if (old && S.folds.has("history") && !S.q) $(".fold-h", old).after(h("p", { class: "fold-do" }, "无需逐件查看。",
        h("button", { class: "link-btn", type: "button", on: { click: () => openCompose(null, { title: "核实两天前的 " + D.history.length + " 个问题",
          detail: "“待我处理”页末有 " + D.history.length + " 个两天前的问题，是否仍有效尚未核实。\n请逐一核对：已有结果或无需答复的，归档；仍需答复的，重新提出，写明问题和选项。\n完成后提供清单：归档项、保留项及理由。" }) } }, "交由 Firstmate 核实")));
      if (old) v.append(old);
      v.append(foldEl("deferred", "延后处理", "i-clock", D.deferred, c => pendingRow(c, { showDept: true, noAct: true })) || "");
    }
  }

  function renderProgress(v, dept) {
    const D = S.data;
    const list = liveProgress().filter(c => (!dept || c._dept === dept) && matches(c));
    if (!dept) { newsEl(v); const n = sourceNotice(["backlog", "lanes", "marks"]); if (n) v.append(n); }
    if (!list.length) {
      if (!dept) v.append(D.complete ? emptyEl("i-progress", S.q ? "未找到匹配的任务" : "暂无进行中的任务", S.q ? "" : "新建任务后，进度将显示在此处") : emptyEl("i-alert", "暂时无法确认", "执行进度无法读取"));
      return;
    }
    if (dept) { v.append(groupEl({ label: "进行中", icon: "i-progress", n: list.length }, hierRows(list)) || ""); return; }
    byRootDept(v, list);
  }
  // Group a task list by the department of each tree's main task, so a branch (e.g. an independent
  // review owned by 质量管理部) stays under its main task; the branch keeps its own department label.
  function rootOf(c, ids) {
    let cur = c; const seen = new Set();
    while (cur._parent && ids.has(cur._parent) && !seen.has(cur.id)) { seen.add(cur.id); cur = ids.get(cur._parent); }
    return cur;
  }
  function byRootDept(v, list) {
    const ids = new Map(list.filter(c => c.id && c.source !== "desk").map(c => [c.id, c]));
    for (const c of list) c._root = rootOf(c, ids);
    for (const d of deptGroups(list.map(c => ({ _dept: c._root._dept })))) {
      const rows = list.filter(c => c._root._dept === d.id);
      const g = groupEl({ label: d.full, icon: d.icon, n: rows.length }, hierRows(rows, { branchDept: true }));
      if (g) v.append(g);
    }
  }

  function renderDone(v, dept) {
    const D = S.data;
    if(!dept){const n=sourceNotice(["backlog","lanes"]);if(n)v.append(n);}
    const list = D.done.filter(c => (!dept || c._dept === dept) && matches(c));
    if (!list.length) { if (!dept) v.append(!D.complete ? emptyEl("i-alert","暂时无法确认","完成记录不完整") : emptyEl("i-done", S.q ? "未找到匹配的任务" : "暂无已完成任务")); return; }
    if (dept) {
      const id = "done-" + dept;
      const f = foldEl(id, "最近完成", "i-done", D.done.filter(c => c._dept === dept), c => taskRow(c), "最多 30 件");
      if (f) v.append(f);
      return;
    }
    byRootDept(v, list);
    const gh = v.querySelector(".group-h");
    if (gh) gh.append(h("span", { class: "hint" }, "最近完成，最多 30 件"));
  }

  function subRow(s) {
    const [kind, ic] = SUB_KIND[s.kind] || [s.kind, "i-send"];
    const [st, cls, why] = standOf(s);
    const bound = s.boundTask || (s.links && s.links.task) || null;
    const target = bound || s.target;
    const mark = () => { const t = tag(cls, null, st); if (why) t.title = why; return t; };
    const tt = target ? titleForTask(target) : null;
    const reply = s.reply ? tidy(firstLine(dejargon(s.reply.body), 80)).replace(/^已记录[\s，,：:]+(?=\S)/, "") : "";
    return row({
      key: "sub:" + s.noteId, href: hrefFor("sub:" + s.noteId), title: s.title || "（无标题）",
      summary: standText(s) || (reply ? "回复：" + reply : ""),
      icon: ic, iconCls: cls === "bad" ? "bad" : cls === "ok" ? "okc" : "",
      sub: [h("span", {}, kind), tt && tt !== String(s.title || "").trim() ? h("span", { class: "dept-pill" }, icon("i-link"), clip(tt, 26)) : null],
      cols: listCols(), status: mark(), op: markBtn(s, true),
      side: [mark()], time: timeEl(s.at),
    });
  }
  const subsShown = () => S.data.submissions.filter(s => !S.q || [s.title, s.body, s.label].join(" ").toLowerCase().includes(S.q.toLowerCase()));
  // A failed result steps back once it has been opened or something newer went out for the same matter.
  const subOdd = (s) => /^(warn|bad)$/.test(standOf(s)[1]) && !(s.result?.state === "failed" && (S.calm.has(newsId(s)) || outdated(s)));
  function renderSubs(v) {
    const D = S.data;
    if (S.unsent.size) {
      const rows = [...S.unsent.entries()].map(([rid, p]) => {
        const li = h("li", { class: "row", "data-key": "unsent:" + rid },
          h("span", { class: "row-ico bad" }, icon("i-alert")),
          h("div", { class: "row-main" }, h("span", { class: "row-link" }, p.title), h("div", { class: "row-sum" }, "未送达。重试沿用同一编号，不会重复提交")),
          h("div", { class: "row-side" },
            h("button", { class: "row-act", type: "button", "data-retry": rid }, icon("i-refresh", "sm"), "重试"),
            h("button", { class: "row-act quiet", type: "button", "data-drop": rid }, "放弃")));
        return li;
      });
      v.append(groupEl({ label: "未送达（仅保存在当前标签页）", icon: "i-alert" }, rows));
    }
    const n = sourceNotice(["inbox", "marks"]); if (n) v.append(n);
    const rn = resultsNotice(); if (rn) v.append(rn);
    const list = subsShown();
    if (!list.length) { v.append(D.degraded.includes("inbox") ? emptyEl("i-alert", "暂时无法确认", "提交回执无法读取") : emptyEl("i-send", S.q ? "未找到匹配的提交" : "暂无提交记录", S.q ? "" : "新建任务或提交答复后将显示在此处")); return; }
    // Anything that went wrong (not accepted, unverified, unannounced, reply mismatch) is grouped on top.
    const hot = list.filter(subOdd), rest = list.filter(s => !subOdd(s));
    if (hot.length) v.append(groupEl({ label: "需关注", icon: "i-alert", n: hot.length }, hot.map(subRow)));
    if (rest.length) v.append(groupEl({ label: hot.length ? "其他提交" : "全部提交", icon: "i-send", n: rest.length }, rest.map(subRow)));
  }

  function renderDept(v, dept) {
    const d = deptOf(dept), c = deptCounts(dept);
    const n = (x) => (S.data.complete || x ? String(x) : "—");
    const stat = (label, val, href) => h("a", { href }, h("b", {}, val), label);
    const sub = DEPTS.filter(x => x.parentId === dept && !x.archived);
    const parent = d.parentId && DEPT[d.parentId];
    v.append(h("div", { class: "dept-head" },
      h("span", { class: "dept-ico" }, icon(d.icon)),
      h("div", { class: "dept-info" }, h("h2", {}, d.full, d.archived ? h("span", { class: "tag plain" }, "已归档") : null),
        d.desc ? h("p", {}, d.desc) : null,
        h("div", { class: "dept-stats" },
          stat("待我处理", n(c.due), `#/dept/${dept}`), stat("进行中", n(c.run), `#/work?d=${enc(dept)}&mode=board`), stat("最近完成", String(c.done), `#/work?d=${enc(dept)}&mode=board`),
          h("span", { class: "dept-eng" }, icon(d.engine === "codex" ? "i-code" : d.engine === "claude" ? "i-terminal" : "i-auto"), "默认执行 ", ENGINES[d.engine] || "自动分配")),
        parent || sub.length ? h("div", { class: "dept-rel" }, parent ? h("a", { href: `#/dept/${parent.id}` }, icon("i-parent"), "上级 ", parent.name) : null, sub.map(x => h("a", { href: `#/dept/${x.id}` }, icon(x.icon), x.name))) : null),
      h("button", { class: "btn", type: "button", "data-act": "new-in-dept" }, icon("i-plus"), "在此部门新建")));
    newsEl(v, dept);
    const before = v.childNodes.length;
    renderInbox(v, dept);
    renderProgress(v, dept);
    renderDone(v, dept);
    if (v.childNodes.length === before) v.append(emptyEl("i-check", "该部门暂无任务", "可在该部门下直接新建任务"));
  }

  // ---------------------------------------------------------------- work: overview / board / timeline
  // One set of tasks, three presentations. Stages come from real states only.
  const STAGES = Object.entries(window.MachWords.STAGE).map(([id, [label, hint]]) => ({ id, label, hint }));
  const STAGE = Object.fromEntries(STAGES.map(s => [s.id, s]));
  function stageOf(c) {
    if (c._list === "mine" || c._list === "answered") return "me";
    if (c._list === "done") return "done";
    const st = c.source === "desk" ? null : c.lane?.state;
    if (!st || st === "dispatched") return laneInfo(c).state === "unread" ? "running" : "queued";
    if (st === "working") return "running";
    if (st === "done") return "delivered";
    const said = laneInfo(c).state;
    if (said === "settled") return "waiting";
    if (["handling", "finished", "closed", "undone"].includes(said)) return { handling: "running", undone: "blocked" }[said] || "delivered";
    if (st === "blocked" || st === "failed") return "blocked";
    return "waiting";
  }
  const undelivered=c=>laneInfo(c).state==="unannounced";
  const stageName=c=>laneInfo(c).label;
  // One work list for all four presentations, de-duplicated before any filter: a Firstmate task whose
  // id already has a waiting-on-me or answered card is counted there, not again as an in-progress fm:
  // card. Every decision card is kept (different decision keys stay separate) and desk cards never merge.
  // The raw queues (D.mine / D.progress / …) and routing are untouched; the nav badge, sidebar and
  // department counts and the 进行中 list all read liveProgress(), so every in-flight number agrees.
  function liveProgress() {
    const D = S.data;
    const held = new Set([...D.mine, ...D.answered].filter(c => c.id && c.source !== "desk").map(c => c.id));
    return D.progress.filter(c => !(c.source !== "desk" && String(c.key || "").startsWith("fm:") && held.has(c.id)));
  }
  function workSet(anyDept) {
    const D = S.data;
    const all = [...D.mine, ...D.answered, ...liveProgress(), ...D.done];
    return all.filter(c => (anyDept || !S.wd || c._dept === S.wd) && matches(c));
  }
  function workBar(list, big) {
    const total = list.length;
    const counts = STAGES.map(s => [s, list.filter(c => stageOf(c) === s.id).length]).filter(([, n]) => n);
    const bar = h("div", { class: "seg-bar" + (big ? " big" : ""), role: "img", "aria-label": counts.map(([s, n]) => `${s.label} ${n}`).join("，") || "暂无任务" });
    for (const [s, n] of counts) {
      const seg = h("a", { class: "sb st-" + s.id, href: workHref("board", undefined, s.id), title: `${s.label} ${n}`, tabindex: "-1" });
      seg.style.flexGrow = String(n); // CSSOM property, allowed by the CSP
      bar.append(seg);
    }
    if (!total) bar.append(h("span", { class: "sb empty" }));
    return bar;
  }
  function workHref(mode, dept, stage) {
    const p = new URLSearchParams();
    if (mode && mode !== "overview") p.set("mode", mode);
    const d = dept === undefined ? S.wd : dept; if (d) p.set("d", d);
    if (stage) p.set("s", stage);
    if (S.q) p.set("q", S.q);
    if (mode==="timeline" && S.tlr && S.tlr!=="auto")p.set("r",S.tlr);
    const s = p.toString(); return "#/work" + (s ? "?" + s : "");
  }
  function renderWork(v) {
    const D = S.data;
    const modes = [["overview", "总览", "i-overview"], ["board", "看板", "i-board"], ["timeline", "时间线", "i-timeline"]];
    const deptChoice = h("div", { class: "chips wk-depts", role: "toolbar", "aria-label": "按部门筛选" },
      h("a", { class: "chip", href: workHref(S.mode, null), "aria-pressed": String(!S.wd) }, "全部部门"),
      activeDepts().map(d => h("a", { class: "chip", href: workHref(S.mode, d.id), "aria-pressed": String(S.wd === d.id) }, icon(d.icon), d.name)));
    // The same department filter as a dropdown, shown instead of the chips when they would not fit on one line.
    const sel = h("select", { class: "wk-dsel-in", "aria-label": "按部门筛选" },
      h("option", { value: "" }, "全部部门"), activeDepts().map(d => h("option", { value: d.id }, d.name)));
    sel.value = S.wd && activeDepts().some(d => d.id === S.wd) ? S.wd : "";
    sel.addEventListener("change", () => go(workHref(S.mode, sel.value || null)));
    const curDept = S.wd ? deptOf(S.wd) : null;
    const deptSelect = h("label", { class: "wk-dsel" }, icon(curDept ? curDept.icon : "i-ceo"), sel, icon("i-chev-d", "sm"));
    v.append(h("div", { class: "wk-bar" },
      h("div", { class: "seg wk-modes", role: "tablist", "aria-label": "呈现方式" }, modes.map(([id, label, ic]) => h("a", { role: "tab", href: workHref(id), "aria-selected": String(S.mode === id), "aria-pressed": String(S.mode === id) }, icon(ic), label))),
      deptChoice, deptSelect));
    const n = sourceNotice(["backlog", "lanes"]); if (n) v.append(n);
    newsEl(v, S.wd);
    const list = workSet();
    if (S.mode === "board") return renderBoard(v, list);
    if (S.mode === "timeline") return renderTimeline(v, list);
    return renderOverview(v, list);
  }
  function officeHref(dept = S.wd, stage = workStage()) {
    const p = new URLSearchParams(location.hash.split("?")[1]);
    // Filtering is not a new request to answer the parent or reopen a chat.
    if(dept!==S.wd || stage!==workStage()){p.delete("reply");p.delete("chat");}
    for (const [k, v] of [["d", dept], ["s", stage], ["q", S.q], ["view", S.officeView]]) {
      if (v) p.set(k, v); else p.delete(k);
    }
    const path = "#/office" + (S.route.key ? "/" + enc(S.route.key) : "");
    return path + (p.size ? "?" + p : "");
  }
  function renderOffice(v) {
    const notice = sourceNotice(["backlog", "lanes"]);
    const setView = view => {
      S.officeView = view;
      history.replaceState(history.state, "", officeHref());
    };
    return window.MachIso.render(v, { S, list: workSet(), q: S.q, stage: workStage(), complete: S.data.complete, syncedAt: S.syncedAt,
      depts: () => DEPTS, activeDepts, deptOf, STAGES, stageOf, h, icon, go, rerender: () => renderList(null, mapReadingMark()),
      syncPanels, officeHref, setView, hrefFor, cardForTask, displayTitle, timeEl, laneAt, emptyEl, isAnswered, question, requestedBy,updateReadingPosition,
      getContext, reviewFor, byNeed, given: () => [...givenLately(), ...newsCards()], remind: shelfRemind, openFile, notice, gist });
  }
  // Fit the work view to the width it actually has (the detail pane takes part of it):
  // When all stages cannot fit side by side, keep source order as rows.
  let workRO = null, workW = 0;
  function fitWork(v) {
    if (!v || !v.classList.contains("wide")) return;
    const bar = $(".wk-bar", v), chips = bar && $(".wk-depts", bar), modes = bar && $(".wk-modes", bar);
    if (bar && chips && modes) {
      bar.classList.remove("is-compact");
      const cs = getComputedStyle(bar), inner = bar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const gap = parseFloat(cs.columnGap) || 12;
      bar.classList.toggle("is-compact", modes.offsetWidth + gap + chips.scrollWidth > inner + 1);
    }
    const board = $(".board", v);
    if (board) {
      const n = board.children.length, bs = getComputedStyle(board);
      const inner = board.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
      const narrow=inner<460, bands=!narrow && inner<n*155+(n-1)*9;
      const columns=bands?Math.max(1,Math.floor((inner-97)/205)):narrow?1:n;
      board.classList.toggle("is-list",narrow);
      board.classList.toggle("bands",bands);
      board.dataset.columns=bands?"rows":String(columns);
      board.dataset.stages=String(n);
      board.style.setProperty("--lanes",columns);
    }
    if (!workRO && window.ResizeObserver) {
      workRO = new ResizeObserver((es) => {
        const w = Math.round(es[0].contentRect.width);
        if (w === workW) return;
        workW = w;
        requestAnimationFrame(() => fitWork($("#view")));
      });
      workRO.observe(v);
    }
  }

  // Structured risk only (open blocked / needs-decision entries on the lane); never the worker's free text.
  // A card that is itself the question does not count that question a second time.
  function riskOf(c) {
    const open = c && c.lane && Array.isArray(c.lane.open) ? c.lane.open : [], state = laneInfo(c).state;
    const b = open.filter(o => o && o.state === "blocked").length - (state === "blocked" ? 1 : 0);
    const q = open.filter(o => o && o.state === "needs-decision").length - (["ask", "answered", "unannounced", "confirm", "registered"].includes(state) ? 1 : 0);
    const more = ["run", "stale", "unread"].includes(state) ? "有" : "另有";
    return [b > 0 ? tag("bad", "i-blocked", `${more} ${b} 处受阻`) : null, q > 0 ? tag("warn", "i-supply", `${more} ${q} 处待确认`) : null];
  }
  // A progress desk: completion and what needs me on top, departments and work in flight below.
  // Same sections, links and counts as before; titles are the only task text shown.
  function renderOverview(v, list) {
    const D = S.data;
    const mine = list.filter(c => c._list === "mine");
    const replied=list.filter(c=>c._list==="answered");
    const unannounced=replied.filter(undelivered);
    const total = list.length, done = list.filter(c => stageOf(c) === "done").length;
    const meN = list.filter(c => stageOf(c) === "me").length, liveN = total - meN - done;
    const nn = (x) => (D.complete || x ? String(x) : "—");
    const tally = (label, val, cls, href, title) => h("a", { class: "ov-tl " + cls, href, title, role: "listitem" }, h("b", {}, nn(val)), h("span", {}, cls === "all" ? null : h("i", { class: "sw", "aria-hidden": "true" }), label));
    const op = (s) => h("span", { class: "ov-op", "aria-hidden": "true" }, s);
    const wrap = h("div", { class: "ov2" });
    // Match department and search scope across cards. Only pending cards have reply actions.
    const hero = h("section", { class: "ov-card ov-hero", "aria-label": "整体进展" },
      h("div", { class: "ov-h" }, icon("i-overview"), h("h2", {}, D.complete?"任务分布":"任务分布（已读取部分）"), h("span", { class: "ov-cap" }, (S.q?"仅统计搜索结果，":"")+"已完成最多计 30 件")),
      h("div", { class: "ov-hero-body" },
        h("div", { class: "ov-hero-main" },
          h("div", { class: "ov-tally", role: "list", "aria-label": `${D.complete?"合计":"已读取"} ${total} = 待我处理 ${meN} + 进行中 ${liveN} + 已完成 ${done}` },
            tally(D.complete?"合计":"已读取", total, "all", workHref("board")), op("="),
            tally(STAGE.me.label, meN, "st-me", workHref("board", undefined, "me"), STAGE.me.hint), op("+"),
            tally("进行中", liveN, "st-live", workHref("timeline"), "未完成且无需答复的任务"), op("+"),
            tally("已完成", done, "st-done", workHref("board", undefined, "done"))),
          workBar(list, true),
          h("ul", { class: "legend" }, STAGES.map(s => { const k = list.filter(c => stageOf(c) === s.id).length; return k ? h("li", {}, h("a", { href: workHref("board", undefined, s.id), title: s.hint }, h("i", { class: "sw st-" + s.id, "aria-hidden": "true" }), s.label, h("b", {}, k))) : null; })))));
    const meCard = h("section", { class: "ov-card ov-me" + (mine.length ? "" : " calm"), "aria-label": "待答复" },
      h("div", { class: "ov-h" }, icon("i-inbox"), h("h2", {}, mine.length ? [h("b", {}, nn(mine.length)), " 件待答复"] : "待答复"), h("a", { class: "ov-more", href: "#/inbox" }, "待我处理", icon("i-chev-r", "sm"))),
      mine.length ? h("ul", { class: "ov-me-list" }, mine.slice(0, 5).map(c => h("li", {},
        h("span", { class: "row-ico " + c._action }, icon(ACTIONS[c._action].icon)),
        h("div", { class: "ov-me-main" },
          h("a", { class: "ov-me-t", href: "#/inbox/" + enc(c.key),title:displayTitle(c)+"\n"+question(c) }, askLine(c)),
          h("div", { class: "ov-me-sub" }, actionTag(c._action), h("span", { class: "ov-me-d" }, deptOf(c._dept).name), h("span", { class: "row-time" }, timeEl(c.holdSetAt || c.since, !c.holdSetAt)))),
        h("a", { class: "ov-me-go", href: "#/inbox/" + enc(c.key) + "?reply=1", "aria-label": (c._action==="supply"?"补充":"答复")+" · "+displayTitle(c) }, icon(c._action==="supply"?"i-edit":"i-reply", "sm"), c._action==="supply"?"补充":"答复"))))
        : h("p", { class: "ov-calm" }, icon("i-check"), !D.complete?"本次读取不完整，待答复数量无法确认":S.q?"未找到匹配的待答复事项":"暂无待答复事项"),
      mine.length > 5 ? h("a", { class: "more-btn", href: "#/inbox" }, `其余 ${mine.length - 5} 件`) : null,
      replied.length?h("a",{class:"ov-replies"+(unannounced.length?" notice":""),href:"#/inbox/"+enc((unannounced[0]||replied[0]).key)},
        icon(unannounced.length?"i-alert":"i-reply","sm"),h("span",{},"另有 "+replied.length+" 件已答复"+(replied.some(c=>!laneInfo(c).result)?"，待记录":"，已有处理结果")),
        unannounced.length?h("b",{},unannounced.length+" 件未送达"):null,icon("i-chev-r","sm")):null);
    // 2. by department: a compact table, with completion rate and items waiting on me
    const depts = S.wd ? [deptOf(S.wd)] : DEPTS.filter(d => !d.archived || list.some(c => c._dept === d.id));
    const deptCard = h("section", { class: "ov-card ov-dcard", "aria-label": "各部门" },
      h("div", { class: "ov-h" }, icon("i-ceo"), h("h2", {}, "各部门")),
      h("div", { class: "ov-dhead", "aria-hidden": "true" }, h("span", {}, "部门"), h("span", {}, "分布"), h("span", {}, "已完成"), h("span", {}, "待答复"), h("span", {})),
      h("ul", { class: "ov-depts" }, depts.map(d => {
        const dl = list.filter(c => c._dept === d.id);
        const dn = dl.filter(c => stageOf(c) === "done").length, dm = dl.filter(c => c._list === "mine").length;
        return h("li", { class: "ov-dept", "data-depth": String(Math.min(d.depth || 0, 3)) },
          h("a", { class: "ov-dept-name", href: `#/dept/${d.id}` }, icon(d.icon), h("span", {}, d.name)),
          workBar(dl),
          h("span", { class: "ov-dept-n" }, dl.length ? `${dn} / ${dl.length}` : D.complete?"无":"—"),
          h("span", { class: "ov-dept-me" }, dm ? h("a", { class: "due", href: `#/dept/${d.id}`, "aria-label": `${dm} 件待答复` }, dm) : null),
          h("a", { class: "ov-dept-go", href: workHref("board", d.id), "aria-label": `${d.name} 看板`, title: "看板" }, icon("i-board")));
      })));
    // 3. in flight, latest first: title, stage, structured risk, department, time
    const live = list.filter(c => ["running", "waiting", "blocked", "queued", "delivered"].includes(stageOf(c)))
      .sort((a, b) => (laneAt(b) || 0) - (laneAt(a) || 0));
    const liveAll = S.showAll.has("ov-live"), liveMore = live.length - 8;
    if (!liveAll) live.splice(8);
    const liveCard = h("section", { class: "ov-card ov-lcard", "aria-label": "进行中" },
      h("div", { class: "ov-h" }, icon("i-progress"), h("h2", {}, "进行中"), h("span", { class: "n" }, nn(liveN) + " 件"), h("a", { class: "ov-more", href: workHref("timeline") }, "时间线", icon("i-chev-r", "sm"))),
      live.length ? h("ul", { class: "ov-live-list" }, live.map(c => {
        const st = stageOf(c), t = laneAt(c);
        S.visible.push(c.key);
        return h("li", { class: "ov-live" + (S.route.key === c.key ? " sel" : ""), "data-key": c.key },
          h("i", { class: "sw st-" + st, "aria-hidden": "true" }),
          h("div", { class: "ov-live-main" },
            h("a", { class: "ov-live-t", href: hrefFor(c.key) }, displayTitle(c)),
            h("div", { class: "ov-live-sub" }, h("span", { class: "ov-live-st st-" + st, title: laneInfo(c).why }, stageName(c)), riskOf(c), S.wd ? null : h("span", {}, deptOf(c._dept).name), engineEl(c.lane))),
          h("span", { class: "row-time" }, t ? timeEl(new Date(t).toISOString()) : timeEl(c.since, true)));
      })) : h("p", { class: "ov-calm" }, icon(D.complete?"i-check":"i-alert"), D.complete?"暂无进行中的任务":"本次读取不完整，数量无法确认"),
      liveMore > 0 ? h("button", { class: "more-btn", type: "button", "data-more": "ov-live", "aria-expanded": String(liveAll) }, liveAll ? "收起" : `显示其余 ${liveMore} 件`) : null);
    wrap.append(h("div",{class:"ov-pair"},
      h("div",{class:"ov-review-col"},meCard,liveCard),
      h("div",{class:"ov-scope-col"},hero,deptCard)));
    v.append(wrap);
  }
  const laneAt = (c) => (c.lane && c.lane.at ? c.lane.at * 1000 : null) || (c.submission ? Date.parse(c.submission.at) : null) || (c.holdSetAt ? Date.parse(c.holdSetAt) : null);

  function renderBoard(v, list) {
    const focus = workStage();
    const answered=list.filter(c=>c._list==="answered").length;
    const cols = STAGES.map(s => [s, list.filter(c => stageOf(c) === s.id)]).filter(([s, l]) => l.length || ["me", "running", "waiting", "done"].includes(s.id));
    const board = h("div", { class: "board", role: "list", "aria-label": "看板" }, cols.map(([s, l]) => h("section", { class: "col st-" + s.id + (focus === s.id ? " focus" : ""), role: "listitem", "aria-label": `${s.label} ${l.length}`, "data-stage": s.id, id: "col-" + s.id },
      h("div", { class: "col-h", title:s.hint }, h("i", { class: "sw st-" + s.id, "aria-hidden": "true" }), h("span", {}, s.label), h("span", { class: "n" }, l.length || (S.data.complete?"0":"—")),
        s.id==="me" && answered?h("small",{class:"me-breakdown"},(l.length-answered)+" 件未答复 · "+answered+" 件已答复"):null),
      h("ul", { class: "cards" }, l.length ? l.map(cardEl) : h("li", { class: "col-empty" }, S.data.complete?"暂无":"未载入")))));
    v.append(board);
  }
  function cardEl(c) {
    const st = stageOf(c);
    const kids = (S.data.kids.get(c.id) || new Set()).size;
    // No worker free text on a card (process notes, hashes, stale approval wording); the detail has it.
    const li = laneInfo(c);
    // The column already says it. Only a state the column does not spell out is written on the card.
    const own = ["paused", "confirm", "registered", "settled", "stale", "unread", "handed", "failed", "answered", "unannounced", "handling", "finished", "closed", "undone"].includes(li.state) || li.state === "ask" ? li : null;
    const mark = own && tag(own.state === "ask" ? c._action : own.cls === "bad" ? "bad" : own.cls === "supply" ? "warn" : "plain", own.state === "ask" ? ACTIONS[c._action]?.icon : own.icon, own.label);
    if (mark) mark.title = li.result ? "处理结果：" + li.result.text : own.why;
    S.visible.push(c.key);
    return h("li", { class: "kcard" + (S.route.key === c.key ? " sel" : ""), "data-key": c.key },
      h("a", { class: "kc-t", href: hrefFor(c.key), title: displayTitle(c) }, displayTitle(c)),
      c._parent && titleForTask(c._parent) ? h("div", { class: "kc-p" }, icon("i-parent", "sm"), clip(titleForTask(c._parent), 22)) : null,
      li.result ? h("div", { class: "kc-r" + (li.result.state === "failed" ? " bad" : "") }, li.result.text) : c.submission && standText(c.submission) ? h("div", { class: "kc-r" }, standText(c.submission)) : null,
      h("div", { class: "kc-f" }, deptPill(c._dept), mark, st !== "done" ? riskOf(c) : null, engineEl(c.lane),
        kids ? h("span", { class: "dept-pill" }, icon("i-branch"), kids) : null,
        h("span", { class: "row-time" }, laneAt(c) ? timeEl(new Date(laneAt(c)).toISOString()) : timeEl(c.since, true))));
  }

  // Gantt-style timeline. Only recorded times are drawn: a bar needs a known start (submission,
  // hold or first recorded event); otherwise only the recorded points are shown. Dates without a
  // time are never stretched into bars.
  function spanOf(c) {
    const recorded = value => typeof value==="string" && /[ T]\d{1,2}:\d{2}/.test(value) ? Date.parse(value) : NaN;
    const ctx = S.ctx.get(c.id);
    const evs = ctx && ctx.data && Array.isArray(ctx.data.events) ? ctx.data.events.map(e => recorded(e.at)).filter(x => !isNaN(x)) : [];
    const starts = [];
    if (c.submission && c.submission.at) starts.push(recorded(c.submission.at));
    if (c.holdSetAt) starts.push(recorded(c.holdSetAt));
    if (evs.length) starts.push(Math.min(...evs));
    const pts = [...evs];
    if (c.lane && c.lane.at) pts.push(c.lane.at * 1000);
    for (const a of c.answers || []) if (a.at) pts.push(recorded(a.at));
    if (c.submission && c.submission.reply && c.submission.reply.at) pts.push(recorded(c.submission.reply.at));
    const clean = (xs) => xs.filter(x => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
    // The first event also provides the start time. A lane update and
    // its log can share that instant too. The rail counts distinct times.
    const s = clean(starts), p = [...new Set(clean([...pts, ...s]))];
    return { start: s.length ? s[0] : null, points: p, first: p.length ? p[0] : null, last: p.length ? p[p.length - 1] : null, open: c._list !== "done" };
  }
  const RANGES = [["auto", "活动时段"], ["3h", "最近 3 小时"], ["today", "今天"], ["all", "全部记录"]];
  function renderTimeline(v, list) {
    const now = Date.now();
    prefetchContexts(list);
    const range = RANGES.some(([k]) => k === S.tlr) ? S.tlr : "auto";
    const all = list.map(c => ({ c, sp: spanOf(c) }));
    const drawn = all.filter(x => x.sp.points.length);
    const undated = all.filter(x => !x.sp.points.length);
    const remaining = () => {
      if(!undated.length) return;
      v.append(h("section", {class:"tl-unplaced", "aria-label":"缺少具体时间的任务"},
        h("h2", {}, "缺少具体时间", h("span",{},undated.length+" 件")),
        h("ul",{},undated.map(({c})=>{
          S.visible.push(c.key);
          const stage=stageOf(c);
          const date=[c.since,c.holdSetAt,c.submission?.at].find(t=>typeof t==="string" && /^\d{4}-\d\d-\d\d$/.test(t));
          return h("li",{"data-key":c.key,class:S.route.key===c.key?"sel":""},
            h("a",{href:hrefFor(c.key)},h("i",{class:"sw st-"+stage,"aria-hidden":"true"}),h("b",{},displayTitle(c)),
            h("span",{},deptOf(c._dept).name," · ",stageName(c)),
            date?h("time",{datetime:date},date):null,icon("i-chev-r","sm")));
        }))));
    };
    v.append(h("div", { class: "tl-tools" },
      h("div", { class: "seg", role: "group", "aria-label": "时间范围" }, RANGES.map(([k, label]) => h("button", { type: "button", "aria-pressed": String(range === k), "data-tlr": k }, label))),
      h("span", { class: "tl-cap" }, drawn.length+" 件有时间记录",undated.length?" · "+undated.length+" 件另列":"")));
    if (!drawn.length) {
      if(undated.length) remaining();
      else v.append(!S.data.complete?emptyEl("i-alert","时间记录暂时不完整"):emptyEl("i-timeline", "当前范围内无任务", S.q?"请更换关键词":"有进展记录后将显示在此处"));
      return;
    }
    // Use actual events down to the minute, with padding at both ends.
    // Calendar presets remain anchored to local time. No synthetic start times.
    const earliest = Math.min(...drawn.map(x=>x.sp.first));
    const latest = Math.max(now,...drawn.map(x=>x.sp.last));
    const vw = $("#view")?.clientWidth || innerWidth;
    const trackPx = Math.max(150, vw<=620? vw-36 : Math.min((vw-42)*.68,vw-265));
    const px = n=>n/trackPx;
    let lo = earliest;
    if (range==="3h") lo=now-10800000;
    else if(range==="today"){const today=new Date(now);today.setHours(0,0,0,0);lo=today.getTime();}
    else if(range==="auto") lo=Math.min(lo,latest-180000);
    const span=Math.max(latest-lo,60000);
    const margin=Math.max(.042,px(17));
    if(range==="auto" || range==="all")lo-=span*margin;
    const hi=latest+span*margin;
    const stepMin=(hi-lo)/Math.max(2,Math.min(10,Math.floor(trackPx/68)));
    const step=[1,2,3,5,10,15,20,30,60,120,180,360,720,1440,2880,4320,10080,20160,43200,86400,129600,262800,525600].map(m=>m*60000).find(t=>t>=stepMin)||Math.ceil(stepMin/86400000)*86400000;
    const base=new Date(lo);base.setHours(0,0,0,0);
    const firstTick=base.getTime()+Math.ceil((lo-base.getTime())/step)*step;
    const frac = (t) => Math.max(0, Math.min(1, (t - lo) / (hi - lo)));
    const pct = (t) => (frac(t) * 100).toFixed(3) + "%";
    const ticks = [];
    // the now label sits left of the line when it is near the end, so ticks there need its full width clear
    const nowEnd = 1 - frac(now) < px(40);
    for(let t=firstTick;t<=hi;t+=step){
      const d=frac(now)-frac(t);
      if ((nowEnd?d>px(95)||d< -px(27):Math.abs(d)>px(64)) && frac(t)>px(21) && 1-frac(t)>px(23))ticks.push(t);
    }
    // a tick at midnight names the new day, so a date change reads at a glance
    const isDay = (t) => step < 86400000 && new Date(t).getHours() === 0 && new Date(t).getMinutes() === 0;
    const tickLabel = (t) => { const d = new Date(t); return step>=262800*60000? d.getFullYear()+"-"+p2(d.getMonth()+1):step >= 86400000 || isDay(t) ? `${p2(d.getMonth() + 1)}-${p2(d.getDate())}` : `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
    const nowLbl = h("span", { class: "tl-now" + (nowEnd ? " end" : "") }, `当前 ${p2(new Date(now).getHours())}:${p2(new Date(now).getMinutes())}`); nowLbl.style.left = pct(now);
    const axis = h("div", { class: "tl-axis", "aria-hidden": "true" }, ticks.map(t => { const e = h("span", { class: "tl-tick" + (isDay(t) ? " day" : "") }, tickLabel(t)); e.style.left = pct(t); return e; }), nowLbl);
    const grid = () => { const g = h("div", { class: "tl-grid", "aria-hidden": "true" }, ticks.map(t => { const e = h("i", { class: isDay(t) ? "day" : null }); e.style.left = pct(t); return e; })); const nl = h("b", { class: "tl-nowline" }); nl.style.left = pct(now); g.append(nl); return g; };
    const ctxObj = { lo, hi, range, frac, pct, grid, now, gap: px(28) };
    const rowsByDept = new Map();
    const ids = new Map(drawn.filter(x => x.c.id && x.c.source !== "desk").map(x => [x.c.id, x.c]));
    for (const x of drawn) { const root = rootOf(x.c, ids); x.depth = root === x.c ? 0 : 1; x.root = root; const k = root._dept; if (!rowsByDept.has(k)) rowsByDept.set(k, []); rowsByDept.get(k).push(x); }
    const key = (x) => x.sp.start || x.sp.first;
    const body = h("div", { class: "tl-body" });
    for (const d of deptGroups([...rowsByDept.keys()].map(k => ({ _dept: k })))) {
      const xs = rowsByDept.get(d.id);
      const ordered = [];
      for (const x of xs.filter(x => x.depth === 0).sort((a, b) => key(a) - key(b))) { ordered.push(x); ordered.push(...xs.filter(y => y.depth === 1 && y.root === x.c).sort((a, b) => key(a) - key(b))); }
      for (const y of xs) if (!ordered.includes(y)) ordered.push(y);
      body.append(h("div", { class: "tl-dept" }, icon(d.icon), d.name, h("span", { class: "n" }, xs.length)));
      for (const x of ordered) body.append(tlRow(x, ctxObj));
    }
    v.append(h("section", { class: "tl", "aria-label": "时间线" },
      h("div", { class: "tl-head" }, h("div", { class: "tl-lab" }, "任务"), h("div", { class: "tl-track" }, axis)), body),
      h("div", { class: "tl-legend" },
        h("span", {}, h("i", { class: "lg-solid" }), "有记录的起止"), h("span", {}, h("i", { class: "lg-node" }), "记录时点（数字为合并的时点数）"), h("span", {}, h("i", { class: "lg-early" }), "更早开始"), h("span", {}, h("i", { class: "lg-now" }), "当前时间")));
    remaining();
  }
  function tlRow(x, T) {
    const { c, sp } = x;
    const st = stageOf(c);
    S.visible.push(c.key);
    const track = h("div", { class: "tl-track st-" + st }, T.grid());
    if (sp.start && (sp.open || sp.last>=T.lo)) {
      const end = sp.open ? T.now : Math.max(sp.last || sp.start, sp.start);
      const bar = h("a", { class: "tl-bar" + (sp.open ? " open" : "") + (sp.start < T.lo ? " early" : ""), href: hrefFor(c.key), "aria-label": `${displayTitle(c)}：${stageName(c)}，开始于 ${fmtFull(sp.start)}` });
      bar.style.left = T.pct(sp.start); bar.style.width = `max(8px, calc(${T.pct(end)} - ${T.pct(sp.start)}))`;
      track.append(bar);
    }
    // progress points, clustered so near ones become one small node
    const clusters = [];
    for (const t of sp.points) {
      if(t<T.lo || t>T.hi) continue;
      const last = clusters[clusters.length - 1];
      // measured from the node's drawn spot (t1), so two nodes are never closer than the gap
      if (last && T.frac(t) - T.frac(last.t1) < T.gap) { last.t1 = t; last.n++; } else clusters.push({ t0: t, t1: t, n: 1 });
    }
    for (const k of clusters) {
      if (k.t1 < T.lo) continue;
      const label=k.n>1?`${k.n} 个时点 · ${fmtFull(k.t0)} – ${fmtFull(k.t1)}`:fmtFull(k.t0);
      const n = h("a", { href:hrefFor(c.key), "aria-label":displayTitle(c)+" · "+label, class: "tl-node" + (k.n > 1 ? " multi" : ""), title:label }, k.n > 1 ? String(k.n) : "");
      n.style.left = T.pct(k.t1); track.append(n);
    }
    if(!clusters.length && !track.querySelector(".tl-bar"))track.append(h("span",{class:"tl-earlier",title:fmtFull(sp.last)},"当前时段外"));
    return h("div", { class: "tl-row" + (S.route.key === c.key ? " sel" : "") + (x.depth ? " child" : ""), "data-key": c.key },
      h("div", { class: "tl-lab" }, x.depth ? icon("i-branch", "sm") : h("i", { class: "sw st-" + st, "aria-hidden": "true" }),
        h("a", { href: hrefFor(c.key), class: "tl-title", title: displayTitle(c) }, displayTitle(c)),
        h("span", { class: "tl-st",title:stageName(c) }, stageName(c))),
      track);
  }
  let prefetching = false;
  async function prefetchContexts(list) {
    if (prefetching || S.ctxUnavailable) return;
    const ids = [...new Set(list.filter(c => c.source !== "desk" && c.id && !S.ctx.has(c.id)).map(c => c.id))].slice(0, 30);
    if (!ids.length) return;
    prefetching = true;
    let got = 0;
    for (let i = 0; i < ids.length; i += 3) {
      const rs = await Promise.all(ids.slice(i, i + 3).map(id => getContext(id)));
      if (rs.every(r => r.status === 404 || r.status === 0) && i === 0) { S.ctxUnavailable = true; break; }
      got += rs.filter(r => r.data).length;
    }
    prefetching = false;
    if (got && S.route.view === "work" && S.mode === "timeline") renderList();
  }

  // ---------------------------------------------------------------- organisation editor
  const ORG_FIELDS = { name: "名称", parentId: "上级", engine: "默认执行", archived: "状态" };
  const plainOrg = (list) => list.map(({ id, name, parentId, engine, archived }) => ({ id, name, parentId, engine, archived }));
  // Someone else saved while this editor was open. Start from their version and put back only what was
  // changed here, field by field, so that saving again cannot undo their work. Says what they changed.
  function mergeOrg(base, rows, theirs) {
    const byId = (list) => new Map(list.map(d => [d.id, d]));
    const was = byId(base), mine = byId(rows), now = byId(theirs), said = [];
    const nameOf = (id) => id === null ? "（根部门）" : `“${(now.get(id) || mine.get(id) || { name: id }).name}”`;
    const say = (f, v) => f === "parentId" ? nameOf(v) : f === "engine" ? `“${ENGINES[v]}”` : f === "archived" ? (v ? "已归档" : "恢复使用") : `“${v}”`;
    const out = theirs.map(t => {
      const b = was.get(t.id), m = mine.get(t.id), d = { ...t };
      if (!b || !m) { said.push(`新增“${t.name}”`); return d; }
      for (const f of Object.keys(ORG_FIELDS)) {
        const own = (f === "name" ? m.name.trim() : m[f]) !== b[f];
        if (own) d[f] = m[f];
        if (t[f] !== b[f]) said.push(`“${b.name}”的${ORG_FIELDS[f]}改为${say(f, t[f])}` + (own && d[f] !== t[f] ? `；你改为${say(f, m[f])}，保存后采用你的修改` : ""));
      }
      return d;
    });
    for (const r of rows) if (!was.has(r.id) && !now.has(r.id)) out.push({ ...r });
    // Order counts only among departments that kept their parent: moving one elsewhere is not a reorder.
    const moved = (list) => {
      const cur = byId(list), stay = (d) => was.has(d.id) && cur.get(d.id)?.parentId === was.get(d.id).parentId;
      const seq = (l) => JSON.stringify([...new Set(base.map(d => d.parentId))].map(p => l.filter(d => d.parentId === p && stay(d)).map(d => d.id)));
      return seq(list) !== seq(base);
    };
    const mineMoved = moved(rows);
    if (mineMoved) { const at = new Map(rows.map((r, i) => [r.id, i])); out.sort((a, b) => (at.get(a.id) ?? 999) - (at.get(b.id) ?? 999)); }
    if (moved(theirs)) said.push("调整了部门顺序" + (mineMoved ? "；你也调整过，保存后采用你的顺序" : ""));
    return { rows: out, said };
  }
  async function loadOrg() {
    try {
      const r = await getUrl("/api/org");
      S.org.status = r.status;
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      if (!j || !Array.isArray(j.departments)) throw new Error("shape");
      S.org.version = j.version; S.org.editable = true;
      setOrg(j.departments);
    } catch { S.org.editable = false; }
    if (S.data) S.data = normalize(S.raw);
    renderAll();
  }
  function newDeptId() { return "dept-" + Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, "0")).join(""); }
  function openOrgEditor() {
    const m = $("#orgedit");
    let base = plainOrg(DEPTS), rows = plainOrg(DEPTS);
    let confirmClose = false;
    const dirty = () => JSON.stringify(rows) !== JSON.stringify(base);
    const out = h("div", { "aria-live": "polite" });
    const list = h("ol", { class: "org-ed" });
    const saveBtn = h("button", { class: "btn dark", type: "button" }, "保存");
    const status = h("span", { class: "hint" });
    // Unsaved changes outlast this window: Back, a reload or a failed save does not lose them.
    // Only this newest editor may write them down, and only once the real organisation is known.
    const keep = () => {
      if (!S.org.editable || !saveBtn.isConnected) return;
      S.orgDraft = dirty() ? { base, rows } : null; keepDrafts();
    };
    const drop = () => { S.orgDraft = null; keepDrafts(); };
    const left = () => { if (S.orgDraft && (m.hidden || !saveBtn.isConnected)) toast("bad", "组织修改保存失败，内容已保留", { label: "继续编辑", fn: openOrgEditor }); };
    const validate = () => {
      const names = new Set(); const errs = [];
      const ids = new Set(rows.map(r => r.id));
      for (const r of rows) {
        const n = r.name.trim();
        if (!n) errs.push("部门名称不能为空");
        else if (names.has(n)) errs.push(`“${n}”重名`);
        names.add(n);
        if (r.parentId && !ids.has(r.parentId)) errs.push(`“${n}”的上级不存在`);
        let p = r.parentId, hops = 0; while (p && hops < 50) { if (p === r.id) { errs.push(`“${n}”的上级形成了循环`); break; } p = (rows.find(x => x.id === p) || {}).parentId; hops++; }
        if (!r.parentId && r.archived) errs.push("根部门不能归档");
      }
      if (!rows.some(r => !r.parentId)) errs.push("至少需要一个根部门");
      return [...new Set(errs)];
    };
    // shown order = saved order: depth-first like setOrg, array order among siblings
    const pidOf = (x) => (x.parentId && rows.some(y => y.id === x.parentId) ? x.parentId : null);
    const treeOrder = () => {
      const out = [], seen = new Set();
      const walk = (pid) => rows.filter(x => pidOf(x) === pid).forEach(x => { if (seen.has(x.id)) return; seen.add(x.id); out.push(x); walk(x.id); });
      walk(null);
      return [...out, ...rows.filter(x => !seen.has(x.id))];
    };
    const paint = () => {
      rows = treeOrder();
      const errs = validate();
      status.textContent = errs.length ? errs[0] : dirty() ? "有未保存的修改" : S.org.editable ? "" : "组织接口尚未就绪，暂时只能查看";
      status.className = "hint" + (errs.length ? " bad" : dirty() ? " warn" : "");
      saveBtn.disabled = !S.org.editable || !dirty() || errs.length > 0;
      keep();
      list.replaceChildren(...rows.map((r, i) => {
        const depth = (() => { let d = 0, p = r.parentId; while (p && d < 6) { d++; p = (rows.find(x => x.id === p) || {}).parentId; } return d; })();
        const name = h("input", { class: "oe-name", value: r.name, maxlength: 30, "aria-label": "部门名称，最多 30 字", disabled: !S.org.editable });
        name.addEventListener("input", () => { r.name = name.value; const e = validate(); status.textContent = e[0] || (dirty() ? "有未保存的修改" : ""); status.className = "hint" + (e.length ? " bad" : dirty() ? " warn" : ""); saveBtn.disabled = !dirty() || e.length > 0; keep(); });
        const parent = h("select", { "aria-label": `${r.name} 的上级`, disabled: !S.org.editable }, h("option", { value: "" }, "（根部门）"), rows.filter(x => x.id !== r.id).map(x => h("option", { value: x.id, selected: r.parentId === x.id ? true : null }, x.name || x.id)));
        parent.addEventListener("change", () => { r.parentId = parent.value || null; paint(); });
        const eng = h("select", { "aria-label": `${r.name} 的默认执行`, disabled: !S.org.editable }, Object.entries(ENGINES).map(([k, lbl]) => h("option", { value: k, selected: r.engine === k ? true : null }, lbl)));
        eng.addEventListener("change", () => { r.engine = eng.value; paint(); });
        // move among siblings only; the subtree follows through treeOrder()
        const sib = rows.filter(x => pidOf(x) === pidOf(r)), k = sib.indexOf(r);
        const mv = (d) => { const o = sib[k + d]; if (!o) return; const a = rows.indexOf(r), b = rows.indexOf(o); [rows[a], rows[b]] = [rows[b], rows[a]]; paint(); const el = list.children[rows.indexOf(r)]; const f = el && (el.querySelector(d < 0 ? "[data-up]:not(:disabled)" : "[data-down]:not(:disabled)") || el.querySelector(".oe-name")); if (f) f.focus(); };
        const li = h("li", { class: "oe-row" + (r.archived ? " archived" : "") },
          h("span", { class: "oe-ind" }, h("span", { class: "oe-pad" }), icon(DEPT_ICON[r.id] || "i-team")),
          name, parent, eng,
          h("span", { class: "oe-acts" },
            h("button", { class: "icon-btn", type: "button", "data-up": "", "aria-label": `上移 ${r.name}`, disabled: !S.org.editable || k <= 0, on: { click: () => mv(-1) } }, icon("i-chev-u")),
            h("button", { class: "icon-btn", type: "button", "data-down": "", "aria-label": `下移 ${r.name}`, disabled: !S.org.editable || k === sib.length - 1, on: { click: () => mv(1) } }, icon("i-chev-d")),
            h("button", { class: "btn sm", type: "button", disabled: !S.org.editable || (!r.parentId && !r.archived), on: { click: () => { r.archived = !r.archived; paint(); } } }, r.archived ? "恢复" : "归档")));
        li.querySelector(".oe-pad").style.width = (depth * 14) + "px";
        return li;
      }));
    };
    const add = h("button", { class: "btn", type: "button", disabled: !S.org.editable }, icon("i-plus"), "新增部门");
    add.addEventListener("click", () => { rows.push({ id: newDeptId(), name: "新部门", parentId: (rows.find(r => !r.parentId) || {}).id || null, engine: "auto", archived: false }); const nr = rows[rows.length - 1]; paint(); const inp = list.children[rows.indexOf(nr)].querySelector(".oe-name"); inp.focus(); inp.select(); });
    saveBtn.addEventListener("click", async () => {
      saveBtn.disabled = true; status.textContent = "保存中…";
      list.inert = add.disabled = true; // nothing typed now could get lost between sending and the answer
      const res = await post("/api/org", { version: S.org.version, departments: rows.map(r => ({ ...r, name: r.name.trim() })) });
      list.inert = false; add.disabled = !S.org.editable;
      const b = res.body || {};
      if (res.status === 200 && b.ok !== false) {
        S.org.version = b.version ?? S.org.version;
        setOrg(Array.isArray(b.departments) ? b.departments : rows);
        if (S.data) S.data = normalize(S.raw);
        if (saveBtn.isConnected) { drop(); closeModal(m, true); }
        toast("ok", "组织已保存"); renderAll();
      } else if (res.status === 409) {
        let latest = null;
        list.inert = add.disabled = true;
        try {
          const r = await getUrl("/api/org");
          const j = r.ok ? await r.json() : null;
          if (Number.isInteger(j?.version) && Array.isArray(j.departments) && j.departments.length) latest = j;
        } catch {}
        list.inert = false; add.disabled = !S.org.editable;
        if (!latest) { // without their content the version must not move on, or the next save would overwrite it
          out.replaceChildren(receipt({ cls: "bad", text: "组织已在其他位置修改，但最新内容未能读取。你的修改已保留，请再次保存" }));
          paint(); left();
          return;
        }
        S.org.version = latest.version;
        setOrg(latest.departments);
        if (S.data) S.data = normalize(S.raw);
        const theirs = plainOrg(DEPTS), merged = mergeOrg(base, rows, theirs);
        base = theirs; rows = merged.rows;
        paint();
        out.replaceChildren(h("div", { class: "receipt warn org-merge", role: "alert" }, icon("i-alert"), h("div", {},
          h("p", {}, "组织已在其他位置修改，本次未保存。" + (dirty() ? "已读取最新内容并保留你的修改，确认后请再次保存。" : "已读取最新内容，其中包含你的修改，无需再次保存。")),
          merged.said.length ? h("ul", {}, merged.said.map(x => h("li", {}, x))) : null)));
        left(); renderAll();
      } else {
        out.replaceChildren(receipt({ cls: "bad", text: res.status === 0 ? "无法连接 Mach 本机服务，修改已保留，可直接重试" : res.status === 404 ? "组织接口尚未就绪" : (b.error ? dejargon(b.error) : "保存失败，可直接重试") }));
        paint(); left();
      }
    });
    m.dataset.guard = "1";
    m._beforeClose = () => {
      if (!dirty()) return true;
      if (confirmClose) { drop(); return true; }
      confirmClose = true;
      out.replaceChildren(h("div", { class: "receipt warn", role: "alert" }, icon("i-alert"), h("span", {}, "有未保存的修改，再次关闭将放弃修改"),
        h("button", { class: "rb", type: "button", on: { click: () => { drop(); closeModal(m, true); } } }, "放弃修改")));
      setTimeout(() => { confirmClose = false; }, 4000);
      return false;
    };
    fill(m, h("div", { class: "dialog wide" },
      h("div", { class: "dialog-h" }, h("div", { class: "crumbs" }, icon("i-ceo", "sm"), h("h2", { id: "org-title" }, "编辑组织")),
        h("button", { class: "icon-btn", type: "button", "data-act": "close-modal", "aria-label": "关闭 (Esc)" }, icon("i-x"))),
      h("div", { class: "dialog-b" },
        h("p", { class: "oe-note" }, "调整部门名称、上级、顺序和默认执行方式。仅影响 Mach 的归类和新任务派工，不改变任何权限、登录或正在执行的任务。"),
        h("div", { class: "oe-head", "aria-hidden": "true" }, h("span", {}, ""), h("span", {}, "名称"), h("span", {}, "上级"), h("span", {}, "默认执行"), h("span", {}, "")),
        list, out),
      h("div", { class: "dialog-f" }, add, status, h("button", { class: "btn", type: "button", "data-act": "close-modal" }, "关闭"), saveBtn)));
    const held = S.orgDraft;
    if (held && S.org.editable) { // changes left behind earlier: put them on top of the organisation as it is now
      const same = JSON.stringify(held.base) === JSON.stringify(base);
      const back = same ? { rows: held.rows, said: [] } : mergeOrg(held.base, held.rows, base);
      rows = back.rows.map(r => ({ ...r }));
      if (dirty()) out.replaceChildren(h("div", { class: "receipt warn org-merge", role: "status" }, icon("i-alert"), h("div", {},
        h("p", {}, "已恢复上次未保存的修改，请确认后保存。"),
        back.said.length ? h("ul", {}, back.said.map(x => h("li", {}, x))) : null),
        h("button", { class: "rb", type: "button", on: { click: () => { rows = base.map(r => ({ ...r })); out.replaceChildren(); paint(); list.querySelector(".oe-name")?.focus(); } } }, "放弃修改")));
    } else if (held) out.replaceChildren(receipt({ cls: "warn", text: "组织接口尚未就绪。上次未保存的修改已保留，请在接口恢复后重新打开" }));
    paint();
    openModal(m);
  }

  // ---------------------------------------------------------------- full conversation (chat.js, separate module)
  function chatApi() { const M = window.MachChat; return M && typeof M.open === "function" ? M : null; }
  function chatOpen() {
    const M = window.MachChat;
    if (M && typeof M.isOpen === "function") { try { return !!M.isOpen(); } catch { return false; } }
    return !!document.querySelector("[data-mach-chat]:not([hidden]), .mach-chat:not([hidden]), .machchat:not([hidden])");
  }
  // ?chat=1 on a detail link: wait for the first snapshot (a refresh starts with no data), then open
  function chatFromKey(key) {
    if (!S.data) { S.pendingChat = key; return; }
    const t = resolveDetail(key);
    const id = t && (t.card ? t.card.id : t.id) || (/^(fm|task|lane):/.test(key) ? key.replace(/^(fm|task|lane):/, "") : null);
    if (id) openChat(id, true);
  }
  function openChat(taskId, fromRoute) {
    if (!taskId) return;
    // already showing THIS task (forward/back onto the same link): keep the layer. A layer for
    // another task falls through: MachChat.open closes it and opens taskId (draft stays per task)
    if (fromRoute && chatOpen()) {
      const C = chatApi();
      const cur = C && typeof C.current === "function" ? C.current() : null;
      if (cur === null || cur === taskId) return;
    }
    const M = chatApi();
    const convShown = () => chatOpen();
    if (!fromRoute && !/[?&]chat=1/.test(location.hash)) history.replaceState(history.state, "", hrefFor(S.route.key || ("task:" + taskId)) + (qsPart() ? "&" : "?") + "chat=1");
    if (!M) { toast("warn", "完整对话暂时无法打开，请刷新页面后重试"); return; }
    try { M.open(taskId); } catch { toast("bad", "完整对话暂时无法打开"); return; }
    // when the conversation layer closes, drop ?chat=1 so back/reload do not reopen it
    const strip = () => { if (/[?&]chat=1/.test(location.hash)) history.replaceState(history.state, "", location.hash.replace(/([?&])chat=1&?/, "$1").replace(/[?&]$/, "")); };
    setTimeout(() => { const t = setInterval(() => { if (!convShown()) { clearInterval(t); strip(); } }, 500); }, 400);
  }

  // ---------------------------------------------------------------- sidebar
  function renderSide() {
    const D = S.data, r = S.route;
    document.querySelectorAll("#nav .nav-item").forEach(a => {
      const on = r.view === a.dataset.view;
      if (on && r.view === "work") a.setAttribute("href", hrefFor(null));
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    const nIn = $("#n-inbox"), nPr = $("#n-progress");
    if (D) {
      const due = D.mine.length;
      nIn.textContent = D.complete ? (due ? String(due) : "") : "—";
      nIn.classList.toggle("unknown", !D.complete);
      nIn.setAttribute("aria-label", D.complete ? `${due} 件待答复` : "数量暂时无法确认");
      const run = liveProgress().length;
      nPr.textContent = D.complete ? (run ? String(run) : "") : "—";
      nPr.classList.toggle("unknown", !D.complete);
      nPr.setAttribute("aria-label", D.complete ? `${run} 件进行中` : "数量暂时无法确认");
    }
    // organisation tree (recursive; collapsed nodes remembered in memory)
    const org = $("#org");
    const item = (d) => {
      const cnt = D ? deptCounts(d.id) : {};
      const current = r.view === "dept" && r.dept === d.id;
      return h("a", { class: "org-item", href: `#/dept/${d.id}`, "aria-current": current ? "page" : null, title: d.desc || d.name },
        icon(d.icon), h("span", { class: "org-name" }, d.name),
        h("span", { class: "org-count" }, cnt.due ? h("span", { class: "due", "aria-label": `${cnt.due} 件待答复`, title: `${cnt.due} 件待答复` }, cnt.due) : null, cnt.run ? h("span", { "aria-label": `${cnt.run} 件进行中`, title: `${cnt.run} 件进行中` }, cnt.run) : null));
    };
    const visible = DEPTS.filter(d => !d.archived);
    const node = (d) => {
      const kids = visible.filter(k => k.parentId === d.id);
      const open = !S.orgClosed.has(d.id);
      const rowEl = h("div", { class: "org-row" },
        kids.length ? h("button", { class: "org-toggle", type: "button", "aria-expanded": String(open), "aria-controls": "org-k-" + d.id, "aria-label": (open ? "收起 " : "展开 ") + d.name, "data-org": d.id }, icon("i-chev-d")) : h("span", { class: "org-toggle", "aria-hidden": "true" }),
        item(d));
      if (!kids.length) return rowEl;
      const box = h("div", { class: "org-kids", id: "org-k-" + d.id, role: "group", "aria-label": d.name }, kids.map(node));
      box.hidden = !open;
      return [rowEl, box];
    };
    fill(org, 
      h("div", { class: "org-head" }, h("span", {}, "组织"), h("button", { class: "org-edit", type: "button", "data-act": "org-edit", "aria-label": "编辑组织", title: "编辑组织" }, icon("i-edit"))),
      ...visible.filter(d => !d.parentId || !DEPT[d.parentId] || DEPT[d.parentId].archived).map(node).flat());
    // quiet status entry
    const flag = $("#me-flag");
    const bad = S.fetchErr || (D && D.degraded.length);
    const offline = D && D.firstmate && !D.firstmate.canReceive;
    flag.hidden = !bad && !offline; flag.classList.toggle("warn", !bad && !!offline);
    // The dot says that something is off. What it is can be read without opening anything.
    const said = S.fetchErr ? "无法连接 Mach 本机服务" : bad ? D.degraded.map(k => SOURCES[k] || k).join("、") + "本次无法读取" : offline ? "Firstmate 当前无法接收，提交将排队" : "本机与同步状态";
    $("#me").setAttribute("aria-label", said); $("#me").title = said;
    if (!$("#me-pop").hidden) renderPop();
  }
  function renderPop() {
    const D = S.data, pop = $("#me-pop");
    const rows = Object.entries(SOURCES).map(([k, name]) => {
      const st = D && D.sources[k];
      const ok = st ? st.ok !== false : null;
      return h("div", { class: "src-row" + (ok === false ? " bad" : "") }, h("span", {}, name), h("span", { class: "st" }, ok === null ? "—" : ok ? "正常" : "读取失败"));
    });
    const fm = D && D.firstmate;
    fill(pop, 
      h("div", { class: "pop-sec" }, h("h3", {}, "同步"),
        h("div", { class: "src-row" + (S.fetchErr ? " bad" : "") }, h("span", {}, "本机服务"), h("span", { class: "st" }, S.fetchErr ? "无法连接" : "正常")),
        h("div", { class: "src-row" + (fm && !fm.canReceive ? " bad" : "") }, h("span", {}, "Firstmate 接收任务"), h("span", { class: "st" }, !fm ? "—" : fm.canReceive ? "在线" : "暂未在线，提交将排队")),
        rows,
        h("div", { class: "src-row" }, h("span", {}, "上次同步"), h("span", { class: "st" }, S.syncedAt ? fmtFull(S.syncedAt) + ":" + p2(S.syncedAt.getSeconds()) : "—"))),
      h("div", { class: "pop-sec" },
        h("button", { class: "pop-btn", type: "button", "data-act": "refresh" }, icon("i-refresh"), "立即同步", h("kbd", {}, "R")),
        h("button", { class: "pop-btn", type: "button", "data-act": "keys" }, icon("i-keyboard"), "键盘快捷键", h("kbd", {}, "?"))));
  }

  // ---------------------------------------------------------------- main render
  // background: a timed or requested refresh, not something the reader did to this part of the page
  function renderAll(background) {
    const v = $("#view");
    if (S.heldSince && !selectedIn(v) && !selectedIn($("#detail"))) S.heldSince = 0;
    const hold = background === true && mayHold();
    renderSide();
    renderBanner();
    if (hold && v.dataset.lk === listKey() && selectedIn(v) && !v.querySelector(".iso, canvas")) S.heldSince ||= Date.now();
    else {
      renderList();
      if (openFirst()) renderList();
    }
    renderDetail(hold);
  }
  // 进行中, 已完成 and 提交记录 open with their first entry, so the right side has something to read at once.
  // Once closed, it stays closed until the page is left.
  function openFirst() {
    const r = S.route, first = S.visible.find(k => !k.startsWith("unsent:"));
    if (!S.data || r.key || !first || !LIST_VIEWS.has(r.view) || S.shut === r.view || !desktop.matches) return false;
    r.key = first;
    try { history.replaceState(history.state, "", hrefFor(first)); } catch {}
    return true;
  }
  function renderBanner() {
    const b = $("#banner");
    if (!S.fetchErr) { b.hidden = true; return; }
    b.hidden = false;
    const what = S.fetchErr === "timeout" ? "Mach 本机服务无响应" : "无法连接 Mach 本机服务";
    b.replaceChildren(icon("i-alert"), h("span", {}, S.data ? `${what}，当前显示 ${fmtRel(S.syncedAt)} 同步的内容` : what), h("button", { type: "button", "data-act": "refresh" }, "重试"));
  }
  // A task may occur in the scene, the agent list and the stage list. Remember only a
  // visible occurrence. No anchor means the reader intentionally left the selection behind.
  function taskRows(key) {
    return key ? [...document.querySelectorAll(`#view [data-key="${cssEsc(key)}"]`)] : [];
  }
  function visibleSpot(key) {
    const rows = taskRows(key);
    const visible = rows.filter(row => {
      const b = row.getBoundingClientRect();
      return b.width && row.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
    });
    const row = visible.includes(S.opening) ? S.opening : visible.find(el => el.contains(document.activeElement)) || visible[0];
    if (!row) return null;
    const entry = row.dataset.entry || "";
    return { entry, index: rows.filter(el => (el.dataset.entry || "") === entry).indexOf(row), y: row.getBoundingClientRect().top };
  }
  function spotRow(key, spot) {
    return spot && taskRows(key).filter(el => (el.dataset.entry || "") === spot.entry)[spot.index];
  }
  // The list beside the map is put away. In the focused office it never is.
  const mapOnly = () => desktop.matches && !!$(".detail-folded:not(.with-detail) .iso.wide:not(.mx-theatre)");
  function listPosition(key) {
    const lk = $("#view").dataset.lk;
    // The full map hides the list. A duplicate link on the map is not a new reading position.
    if (mapOnly()) {
      const saved = history.state?.lk === lk ? history.state : S.scroll.get(lk);
      if (saved?.key === key) return { lk, key, scroll: saved.scroll, panel: saved.panel, spot: saved.spot, mapPoint: saved.mapPoint };
    }
    return { lk, key, scroll: $("#content").scrollTop, panel: $(".iso-panel")?.scrollTop || 0, spot: visibleSpot(key) };
  }
  function rememberList(hiddenMark) {
    if (!$("#view").dataset.lk) return;
    const pos = listPosition(S.route.key);
    if (S.back) pos.back = S.back;
    if (S.detailFolded) pos.detailFolded = true;
    // The navigation may change while the list is hidden. A scroll offset alone
    // only describes the old width. Retain a layout reference, never the text.
    if (hiddenMark) pos.mapPoint = { id: hiddenMark.id, y: hiddenMark.y };
    if (pos.key && pos.key === S.detailKey) pos.detail = S.resumeDetail || $("#d-body")?.scrollTop || 0;
    if (S.route.view === "dept" || S.route.view === "inbox") {
      pos.folds = [...S.folds];
      pos.more = pos.folds.filter(id => S.showAll.has(id));
    }
    S.scroll.set(pos.lk, pos);
    try { history.replaceState(pos, ""); } catch {}
  }
  const desktop = matchMedia("(min-width: 1181px)");
  function syncPanels() {
    const panel = $("#view .iso-panel");
    if (panel) panel.id = "iso-panel";
    const mapList = !S.route.key && panel;
    const available = mapList ? !!panel.closest(".iso.wide") : $("#app").matches(".with-detail, .board-split");
    const label = (button, name, folded, enabled) => {
      const text = enabled ? (folded ? "展开" : "收起") + name :
        mapList ? "部门列表在图下方" : "选择任务后可收起右侧详情";
      button.disabled = !enabled;
      button.title = text;
      button.setAttribute("aria-label", text);
      button.setAttribute("aria-expanded", String(enabled && !folded));
    };
    label($("#toggle-side"), "左侧导航", S.navFolded, true);
    const right = $("#toggle-detail");
    right.setAttribute("aria-controls", mapList ? panel.id : "detail");
    label(right, S.route.key ? "右侧详情" : mapList ? "右侧部门列表" : "右侧概览", S.detailFolded, available);
  }
  // Toggling either pane can rearrange entire rows of offices. Keep the
  // department or list entry being read, even if another copy of the selection
  // happens to scroll into view after reflow. A user scroll invalidates the mark.
  let lastMapMark = null;
  const mapTargets = ".mx-toolbar, .mx-world, .mx-dock, .iso-legend, .ip-h, .ip-chips, .ia, .ip-co, .iso-task";
  const mapTargetId = el => hashId(el.classList[0] + "|" + (el.dataset.dept || el.dataset.key || ""));
  const mapTarget = (root, id) => [...root.querySelectorAll(mapTargets)].find(el => mapTargetId(el) === id);
  function mapReadingMark() {
    const root = $("#view .iso");
    if (!root || (S.detailFolded && root.classList.contains("wide"))) return null;
    const content = $("#content"), panel = $(".iso-panel", root);
    const prev = lastMapMark;
    if (prev && prev.lk === listKey() && prev.key === S.route.key &&
        prev.scroll === content.scrollTop && prev.panel === panel.scrollTop && mapTarget(root, prev.id)) return prev;
    if (!content.scrollTop && !panel.scrollTop) return null;
    const bounds = content.getBoundingClientRect();
    const candidates = root.classList.contains("wide") ? panel : root;
    for (const el of candidates.querySelectorAll(mapTargets)) {
      const box = el.getBoundingClientRect(), y = box.top + box.height / 2;
      if (y < bounds.top || y > bounds.bottom || !el.contains(document.elementFromPoint(box.left + box.width / 2, y))) continue;
      return { lk: listKey(), key: S.route.key, id: mapTargetId(el), y: box.top };
    }
    return null;
  }
  // A long document may take more of the window. The room beside it stays where it is.
  function toggleWide() {
    const on = $("#app").classList.toggle("read-wide");
    try { localStorage.setItem("mach.office.wide.v1", on ? "1" : "0"); } catch {}
    $("#detail .wide-btn")?.setAttribute("aria-pressed", String(on));
  }
  function togglePanel(nav) {
    if (!desktop.matches) return;
    const mark = mapReadingMark();
    lastMapMark = null;
    if (nav) {
      S.navFolded = !S.navFolded;
      try { localStorage.setItem("mach.navFolded", S.navFolded ? "1" : "0"); } catch {}
    } else {
      if (!S.detailFolded) rememberList();
      S.detailFolded = !S.detailFolded;
      // Before the first snapshot there is no list position to save yet.
      if (!S.data) try { history.replaceState({ ...history.state, detailFolded: S.detailFolded }, ""); } catch {}
    }
    // Capture the old anchor first, then measure the scene once at its final width.
    // Never navigate or rebuild the answer editor on a layout change.
    renderList(null, mark);
  }
  function renderList(fold, mark) {
    const r = S.route, v = $("#view"), content = $("#content");
    const lk = listKey(), sameList = v.dataset.lk === lk;
    const saved = history.state?.lk === lk ? history.state : S.scroll.get(lk);
    if (!S.data && saved?.key === r.key) {
      S.resumeDetail = saved.detail;
      for (const id of saved.folds || []) S.folds.add(id);
      for (const id of saved.more || []) S.showAll.add(id);
    }
    const key = r.key || (sameList && S.detailKey);
    const pos = sameList ? listPosition(key) : saved;
    // New data must not throw somebody back to the top who has scrolled down to what lies under the map.
    const mapAt = sameList && mapOnly() ? content.scrollTop : 0;
    // Another department is another cut of the same room, so the room keeps its place in the window.
    const roomAt = !sameList && v.dataset.page === "office" && r.view === "office" ? content.scrollTop : null;
    const entering = !sameList && !saved;
    const selecting = r.key && (sameList ? S.detailKey !== r.key : saved?.key !== r.key);
    const focus = document.activeElement?.closest("#view [data-key]");
    const focusData = document.activeElement?.dataset || {};
    // Give the board all available columns until a task is opened.
    const stats=LIST_VIEWS.has(r.view) && (!S.data || !!r.key ||
      (r.view==="submissions" ? S.unsent.size || subsShown().length :
        (r.view==="done"?S.data.done:liveProgress()).some(matches)));
    v.dataset.page=r.view;
    $("#app").classList.toggle("board-split", (r.view === "work" && S.mode === "board" && !!r.key) || !!stats);
    $("#app").classList.toggle("with-detail", !!r.key);
    $("#app").classList.toggle("office-route", r.view === "office");
    $("#app").classList.toggle("nav-folded", S.navFolded);
    $("#app").classList.toggle("detail-folded", S.detailFolded);
    if (!r.key) $("#app").classList.remove("initial-detail");
    v.className = "view" + (r.view === "work" || r.view === "office" ? " wide" : "") + (LIST_VIEWS.has(r.view) ? " lists lists-" + r.view : "");
    const title = r.view === "dept" ? deptOf(r.dept).full : VIEWS[r.view].title;
    $("#title").textContent = title;
    markTab(title);
    $("#crumb").textContent = r.view === "dept" ? "部门" : "";
    S.visible = [];
    const frag = h("div", {});
    let layout;
    if (!S.data) frag.append(S.fetchErr ? emptyEl("i-alert", "无法连接 Mach 本机服务", "请确认服务已启动后重试") : h("div", { class: "loading", "aria-label": "正在载入" }, h("div", { class: "skel" }), h("div", { class: "skel" }), h("div", { class: "skel" })));
    else layout = ({ inbox: renderInbox, work: renderWork, office: renderOffice, progress: renderProgress, done: renderDone, submissions: renderSubs, dept: (x) => renderDept(x, r.dept) })[r.view](frag, null);
    // Keep the actual disclosure control and its focus in place when toggling.
    const next = fold && frag.querySelector(`[data-fold="${cssEsc(fold.dataset.fold)}"]`);
    if (next) {
      fold.setAttribute("aria-expanded", next.getAttribute("aria-expanded"));
      while (fold.nextSibling) fold.nextSibling.remove();
      fold.after(...[...next.parentNode.children].slice(1));
    } else v.replaceChildren(...frag.childNodes);
    // The action column of a list stays as wide as it was, also when its last button went away with its row.
    if (v.querySelector(".row-op .mark-btn")) S.rowOps = lk;
    v.classList.toggle("has-op", S.rowOps === lk);
    syncPanels();
    if (!sameList) v.style.minHeight = "";
    // the loading skeleton is not the list yet: leave it unmarked, so the first render with data restores the
    // reload's saved scroll (history.state) instead of keeping the skeleton's clamped 0 as "same list"
    v.dataset.lk = S.data ? lk : "";
    if (!S.data) return;
    // a freshly built board starts as columns (short): settle columns vs grouped list before restoring the
    // list scroll, or the browser clamps scrollTop to the short height and the list jumps on every re-render
    if (r.view === "work") fitWork(v);
    if (entering) content.scrollTop = 0;
    const settleOffice = typeof layout === "function" ? layout(entering && !r.key) : null;
    // The office is the reading anchor. A task row moves from beside the
    // room to below it on split. Chasing that row scrolls the room away.
    const office = !!$(".iso.mx", v);
    const fullMap = mapOnly();
    if (fullMap) content.scrollTop = mapAt;
    else if (pos) {
      // A collapse near the end must not clamp scrollTop and move the control under the pointer.
      if (fold && pos.scroll && content.scrollHeight < pos.scroll + content.clientHeight) {
        v.style.minHeight = pos.scroll + content.clientHeight + "px";
      }
      content.scrollTop = pos.scroll;
      const panel = $(".iso.wide .iso-panel", v);
      if (panel) panel.scrollTop = pos.panel || 0;
    }
    if (roomAt !== null) content.scrollTop = roomAt;
    const anchor = pos?.key === key && spotRow(key, pos.spot);
    const point = mark || (pos?.key === r.key && pos?.mapPoint);
    const reading = !office && point && !fullMap && mapTarget(v, point.id);
    if (reading) {
      const scroller = reading.closest(".iso.wide .iso-panel") || content;
      scroller.scrollTop += Math.round(reading.getBoundingClientRect().top - point.y);
      lastMapMark = { ...point, lk, key: r.key, scroll: content.scrollTop, panel: $(".iso-panel", v).scrollTop };
    } else if (!office && anchor && !fold && !fullMap && pos.spot.entry !== "scene") {
      const scroller = anchor.closest(".iso.wide .iso-panel") || content;
      scroller.scrollTop += Math.round(anchor.getBoundingClientRect().top - pos.spot.y);
    }
    // Reveal a new selection once. Never chase an off-screen duplicate on refresh or reload.
    if (!office && selecting && !visibleSpot(key) && desktop.matches) {
      const row = anchor || keyLink(key)?.closest("[data-key]");
      if (row) row.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else if (entering && !r.key) $(".col.focus", v)?.scrollIntoView({ inline: "center", block: "nearest" });
    const visualControl = focusData.viz && sameList && v.querySelector(`[data-viz="${cssEsc(focusData.viz)}"]`);
    if (visualControl && !fold) visualControl.focus({ preventScroll: true });
    else if (focus && !fold) {
      const el = (focus.dataset.key === key && anchor) || keyLink(focus.dataset.key);
      if (el) (el.matches("a") ? el : $("a[href]", el))?.focus({ preventScroll: true });
    }
    else if (focusData.filter) { const el = v.querySelector(`[data-filter="${cssEsc(focusData.filter)}"]`); if (el) el.focus({ preventScroll: true }); }
    else if (focusData.fold) { const el = v.querySelector(`[data-fold="${cssEsc(focusData.fold)}"]`); if (el) el.focus({ preventScroll: true }); }
    if (office && typeof settleOffice === "function") settleOffice();
    syncDraftList();
    if(S.detailKey && S.detailKey===r.key)updateReadingPosition();
    rememberList(fullMap && point);
    S.opening = null;
  }
  // The browser tab says how many are waiting, so it is seen from another window too.
  function markTab(title) {
    const due = S.data?.mine.length || 0;
    document.title = (due ? `(${due}) ` : "") + `${title} · Mach`;
    const mark = $("link[rel=icon]"), want = due ? "/favicon-due.svg" : "/favicon.svg";
    if (mark && mark.getAttribute("href") !== want) mark.setAttribute("href", want);
  }
  const cssEsc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, "\\$&"));

  // ---------------------------------------------------------------- detail panel
  function resolveDetail(key) {
    if (!key || !S.data) return null;
    if (key.startsWith("sub:")) { const s = S.data.subsByNote.get(key.slice(4)); return s ? { kind: "sub", sub: s } : { kind: "missing" }; }
    if (key.startsWith("task:")) { const id = key.slice(5); const c = cardForTask(id); return c ? { kind: "card", card: c } : { kind: "task", id }; }
    const c = S.data.byKey.get(key);
    if (c && c.source === "desk" && c.submission) return { kind: "sub", sub: c.submission, card: c };
    if (!c && key.startsWith("desk:")) { // taken off the list, or a task by now
      const s = S.data.submissions.find(x => x.requestId === key.slice(5)), card = s?.boundTask && cardForTask(s.boundTask);
      if (s) return card ? { kind: "card", card } : { kind: "sub", sub: s };
    }
    return c ? { kind: "card", card: c } : { kind: "missing" };
  }
  // One stats pane for every split page: caption, optional bar, count lists (a row links only when it leads
  // somewhere), up to 6 items worth a look (opened only when clicked) and a short tip. Its own scroll is kept
  // across data refreshes of the same page.
  function statsPane(panel, o) {
    const old = panel.classList.contains("is-ov") && $("#d-body", panel), keep = old && old.dataset.ov === o.id ? old.scrollTop : 0;
    panel.hidden = false; panel.classList.add("is-ov"); panel.removeAttribute("aria-labelledby");
    $("#app").classList.remove("with-detail"); S.detailKey = null;
    const stat = (it,total,compare) => {
      const kids = [h("i", { class: "sw " + (it.sw || ""), "aria-hidden": "true" }), h("span", { class: "bo-l" }, it.label), h("span", { class: "bo-h" }, it.hint || ""), h("b", {}, String(it.n))];
      const row=it.href?h("a",{href:it.href},kids):h("div",{class:"bo-row"},kids);
      // Indicators compare categories within their section, not completion.
      if(total && compare){
        row.classList.add("bo-meter");
        row.style.setProperty("--share",(it.n/total*100).toFixed(2)+"%");
      }
      return h("li",{},row);
    };
    const hot = o.hot && o.hot.items.length ? o.hot : null;
    fill(panel,
      h("div", { class: "d-bar" }, h("div", { class: "crumbs" }, icon(o.icon, "sm"), h("span", {}, o.title))),
      h("div", { class: "d-body bo", id: "d-body", tabindex: "-1", "data-ov": o.id },
        h("p", { class: "bo-cap" }, o.cap),
        o.bar || null,
        hot ? h("section", { class: "bo-me", "aria-label": hot.label }, h("h3", {}, `${hot.label} ${hot.items.length}`),
          h("ul", {}, hot.items.slice(0, 6).map(x => h("li", {}, h("a", { href: x.href }, x.text))))) : null,
        o.sections.filter(s=>s.items.length).map(s=>{
          const total=s.items.reduce((sum,x)=>sum+x.n,0);
          const compare=s.items.length>1 && (o.id!=="done" || s.title==="按部门") && !(o.id==="submissions" && S.unsent.size);
          const stats=h("ul",{class:"bo-st"},s.items.map(item=>stat(item,total,compare)));
          return s.title?h("section",{class:"bo-sec","aria-label":s.title},h("h3",{},s.title),stats):stats;
        }),
        o.tip ? h("p", { class: "bo-tip" }, o.tip) : null));
    $("#d-body", panel).scrollTop = keep;
  }
  // 进行中 / 已完成 / 提交记录 with nothing open: the same pane, counting exactly what the list shows (search included).
  function listOverview(panel) {
    const view = S.route.view, D = S.data, V = VIEWS[view];
    const count = (list, keyOf) => { const m = new Map(); for (const x of list) { const k = keyOf(x); if (k) m.set(k, (m.get(k) || 0) + 1); } return m; };
    const partial=view==="submissions"?D.degraded.includes("inbox"):!D.complete;
    const scope = (n) => (S.q ? `搜索“${S.q}”· ` : "") + (partial?"已读取 ":"共 ") + n+" 件";
    const byDept = (list, deptOfItem) => deptGroups(list.map(c => ({ _dept: deptOfItem(c) }))).map(d => ({ href: `#/dept/${d.id}`, label: d.full, n: list.filter(c => deptOfItem(c) === d.id).length })).filter(x => x.n);
    const tip = "J / K 切换条目　Esc 关闭详情";
    if (view === "progress") {
      const list = liveProgress().filter(matches), n = count(list, stageOf);
      const ids = new Map(list.filter(c => c.id && c.source !== "desk").map(c => [c.id, c]));
      return statsPane(panel, {
        id: view, icon: V.icon, title: "进行中概览", cap: scope(list.length), bar:list.length ? workBar(list,true) : null,
        sections: [{ items: STAGES.filter(s => n.get(s.id)).map(s => ({ sw: "st-" + s.id, label: s.label, hint: s.hint, n: n.get(s.id) })) },
          { title: "按部门", items: byDept(list, c => rootOf(c, ids)._dept) }],
        hot: { label: "受阻或待确认", items: list.filter(c => ["blocked", "waiting"].includes(stageOf(c)) && ["bad", "supply"].includes(laneInfo(c).cls)).map(c => ({ href: hrefFor(c.key), text: displayTitle(c) })) },
        tip,
      });
    }
    if (view === "done") {
      const list = D.done.filter(matches);
      const rep = list.filter(c => c.report || c.reportAvailable).length, ans = list.filter(c => (c.answers || []).length).length;
      const dated=list.filter(c=>stepText(c,"完成")).length;
      const counts=h("section",{class:"bo-available","aria-label":"完成记录中可核对的内容"},
        [[rep,"有报告","i-file"],[ans,"有答复","i-reply"],[dated,"有完成日期","i-clock"]].map(([n,label,ic])=>
          h("div",{},h("span",{},icon(ic,"sm"),label),h("b",{},n))));
      const reports=list.filter(c=>c.report || c.reportAvailable).slice(0,5);
      return statsPane(panel, {
        id: view, icon: V.icon, title: "已完成概览", cap: scope(list.length) + " · 最近完成，最多 30 件",
        bar:h("div",{class:"bo-archive"},counts,
          dated<list.length?h("p",{},(list.length-dated)+" 件无完成日期。时间旁的“记录”和“答复”分别来自进度记录和你的答复。"):null,
          reports.length?h("section",{class:"bo-reports"},h("h3",{},"查看报告"),reports.map(c=>
            h("button",{type:"button","data-report":c.id},icon("i-file","sm"),h("span",{},listTitle(c)),icon("i-chev-r","sm")))):null),
        sections: [{ title: "按部门", items: byDept(list, c => c._dept) }],
        tip,
      });
    }
    const list = subsShown(), tone = { ok: "st-done", warn: "st-waiting", bad: "st-blocked", plain: "st-queued" };
    const states = [...count(list, s => standOf(s)[0]).entries()].map(([label, k]) => {
      return { sw: tone[standOf(list.find(x => standOf(x)[0] === label))[1]], label, n: k };
    });
    if (S.unsent.size) states.unshift({ sw: "st-blocked", label: "未送达", hint: "仅保存在当前标签页", n: S.unsent.size });
    const kinds = [...count(list, s => (SUB_KIND[s.kind] || [s.kind])[0]).entries()].map(([label, k]) => ({ label, n: k }));
    return statsPane(panel, {
      id: view, icon: V.icon, title: "提交记录概览", cap: scope(list.length),
      sections: [{ items: states }, { title: "按类型", items: kinds }],
      hot: { label: "需关注", items: list.filter(subOdd).map(s => ({ href: hrefFor("sub:" + s.noteId), text: s.title || "（无标题）" })) },
      tip,
    });
  }
  function resumeReading() {
    if (!S.resumeDetail) return;
    const body = $("#d-body");
    if (!body.scrollTop && $(".loading", body)) return;
    if (!body.scrollTop) body.scrollTop = S.resumeDetail;
    S.resumeDetail = 0;
  }
  // No question to answer here. An answer that was being written for one is still shown.
  function strayReply(key) { const slot = $("#d-compose"); slot.replySignature = null; settle(slot, key, strayBox(key)); }
  function renderDetail(hold) {
    const panel = $("#detail"), app = $("#app"), key = S.route.key;
    if(!key || key!==S.detailKey)lineObserver?.disconnect();
    app.classList.remove("reading"); // set again by detailCard while a deliverable is shown
    if (!key) {
      if (app.classList.contains("board-split") && S.data) return listOverview(panel);
      if (app.classList.contains("board-split")) { panel.hidden = false; panel.replaceChildren(); S.detailKey = null; return; }
      if (!panel.hidden) { panel.hidden = true; panel.classList.remove("is-ov"); app.classList.remove("with-detail"); S.detailKey = null; }
      return;
    }
    panel.hidden = false; panel.classList.remove("is-ov"); app.classList.add("with-detail");
    const target = resolveDetail(key);
    const fresh = S.detailKey !== key;
    S.detailKey = key;
    if (fresh) {
      fill(panel, 
        h("div", { class: "d-bar" },
          h("button", { class: "icon-btn back", type: "button", "data-act": "close", "aria-label": "返回列表" }, icon("i-chev-l")),
          h("div", { class: "crumbs", id: "d-crumbs" }),
          h("button", { class:"office-list-link", type:"button", "aria-controls":"view", on:{click:()=>{
            $("#app").classList.add("office-browse");
            $("#office-reader").focus({preventScroll:true});
          }} }, "查看清单"),
          h("span",{id:"d-order",hidden:true}),
          h("button", { class: "icon-btn", type: "button", "data-act": "prev", "aria-label": "上一件 (K)", title: "上一件 K" }, icon("i-chev-u")),
          h("button", { class: "icon-btn", type: "button", "data-act": "next", "aria-label": "下一件 (J)", title: "下一件 J" }, icon("i-chev-d")),
          h("button", { class: "icon-btn wide-btn", type: "button", "data-act": "wide", "aria-pressed": String(app.classList.contains("read-wide")), "aria-label": "加宽详情栏", title: "加宽，便于阅读长文件" }, icon("i-wide")),
          h("button", { class: "icon-btn", type: "button", "data-act": "close", "aria-label": "关闭详情 (Esc)", title: "关闭 Esc" }, icon("i-x"))),
        h("div",{id:"d-guide",hidden:true}),
        h("div", { class: "d-body", id: "d-body", tabindex: "-1" },
          h("div", { id: "d-head" }), h("div", { id: "d-compose" }), h("div", { id: "d-rest" })));
      lineObserver?.observe($("#d-body"));
    }
    updateReadingPosition();
    if (target?.kind!=="card") configureGuide(null);
    if (!target) { fill($("#d-head"), h("div", { class: "loading" }, h("div", { class: "skel" }))); return; }
    if (target.kind === "missing") {
      S.resumeDetail = 0;
      $("#d-crumbs").replaceChildren();
      const sent = justSent(key);
      if (sent) settle($("#d-head"), key, [h("p", { class: "q-task" }, sent.title), h("h2", { class: "d-title q-title", id: "d-title" }, sent.question), ...landing(null, sent)]);
      else fill($("#d-head"), emptyEl("i-check", "该事项已不在列表中", "可能刚被处理或已完成，列表已更新"));
      strayReply(key); $("#d-rest").replaceChildren();
      return;
    }
    if (target.kind === "sub") { detailSub(target.sub, fresh, hold); resumeReading(); return; }
    const id = target.kind === "card" ? target.card.id : target.id;
    const c = target.card || { key, id, title: id, _dept: "ceo", _list: null, steps: [] };
    const ctx = S.ctx.get(id);
    if (target.kind === "task" && ctx && !ctx.pending && ctx.status === 404) {
      $("#d-crumbs").replaceChildren();
      fill($("#d-head"), emptyEl("i-alert", "未找到该任务", "可能不在任务清单或归档中，或属于不展示的旧系统"));
      strayReply(key); $("#d-rest").replaceChildren();
    } else detailCard(c, ctx && ctx.data, fresh, hold);
    if (ctx && !ctx.pending) resumeReading();
    if (!ctx || (!ctx.pending && Date.now() - ctx.at > (ctx.failed ? 5000 : 20000)) || fresh && !ctx.pending && Date.now() - ctx.at > 5000) {
      getContext(id, true);
    }
    if (fresh || S.replyKey === key) {
      const wantReply = S.replyKey === key;
      S.replyKey = null;
      requestAnimationFrame(() => {
        if (S.detailKey !== key || (desktop.matches && S.detailFolded)) return;
        const ta = wantReply && $("#d-compose textarea");
        if (ta) {
          ta.dispatchEvent(new Event("visual-question"));
          jumpToReply();
        } else if (window.matchMedia("(max-width: 1180px)").matches) $("#d-body").focus({ preventScroll: true });
      });
    }
  }

  function updateReadingPosition(){
    const pos=$("#d-order");
    if(!pos)return;
    const keys=S.visible.filter(k=>!k.startsWith("unsent:"));
    const current=keys.indexOf(S.detailKey);
    const prev=$("#detail [data-act=prev]"),next=$("#detail [data-act=next]");
    if(prev)prev.disabled=!keys.length || current===0;
    if(next)next.disabled=!keys.length || current===keys.length-1;
    // Among questions the count is about questions: how many are still to be answered.
    const open=k=>S.data?.byKey.get(k)?._list==="mine", asked=open(S.detailKey);
    const among=asked?keys.filter(open):keys, place=among.indexOf(S.detailKey);
    pos.hidden=place<0 || among.length<2 || !!justSent(S.detailKey);
    if(!pos.hidden){
      pos.textContent=(place+1)+" / "+among.length;
      pos.title=asked?"待答复第 "+(place+1)+" 件，共 "+among.length+" 件":"当前列表第 "+(place+1)+" 件，共 "+among.length+" 件";
    }
  }

  // Retain the paragraph at the top while the reader changes width. Scroll
  // position alone points at another section after text or tabs rewrap.
  function visibleBlock(md,top) {
    if(!md)return;
    const a=md.children;
    let lo=0,hi=a.length;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(a[mid].getBoundingClientRect().bottom<=top+1)lo=mid+1;
      else hi=mid;
    }
    return a[lo];
  }
  function saveLine(body) {
    const w=body.clientWidth;
    if(!w || body.line?.width && body.line.width!==w)return;
    if(!body.classList.contains("compare-read")){body.line=null;return;}
    const md=$("#d-doc .doc-body .md",body), top=body.getBoundingClientRect().top;
    const node=md && md.getBoundingClientRect().top<top && visibleBlock(md,top);
    body.line=node?{width:w,node,offset:node.getBoundingClientRect().top-top}:null;
  }
  const lineObserver=window.ResizeObserver && new ResizeObserver(entries=>{
    for(const {target:body} of entries){
      const line=body.line;
      if(!body.isConnected || !body.clientWidth || !line || line.width===body.clientWidth)continue;
      body.line=null;
      if(body.classList.contains("compare-read") && body.contains(line.node)){
        const rect=line.node.getBoundingClientRect();
        const offset=Math.max(2-rect.height,line.offset);
        body.scrollTop+=Math.round(rect.top-body.getBoundingClientRect().top-offset);
        saveLine(body);
      }
    }
  });
  function rememberSource(leave=false) {
    const body=$("#d-body.compare-read"), doc=$("#d-doc");
    if(!body?.readKey || !doc?.sourceKey || !body.clientHeight || $(".loading",doc))return;
    const top=body.getBoundingClientRect().top;
    const from=top-doc.getBoundingClientRect().top;
    const blocks=[...doc.querySelectorAll(".doc-body .md > *")];
    const index=from>0 ? blocks.findIndex(node=>node.getBoundingClientRect().bottom>top+1) : -1;
    const node=blocks[index];
    const places=S.readingPlaces.get(body.readKey) || new Map();
    const place={from,index,signature:node?hashId(node.textContent):"",
      offset:node?node.getBoundingClientRect().top-top:0,
      open:doc.classList.contains("full"),fold:body.classList.contains("reply-stowed"),
      resume:leave && doc.getBoundingClientRect().top<top+body.clientHeight};
    places.set(doc.sourceKey,place);
    S.readingPlaces.set(body.readKey,places);
    if(S.readingPlaces.size>50)S.readingPlaces.delete(S.readingPlaces.keys().next().value);
    return place;
  }
  function restoreSource(body,doc,place,refresh=false) {
    body.classList.add("compare-read");
    body.classList.toggle("reply-stowed",!!place?.fold);
    if($(".loading",doc))return;
    const top=body.getBoundingClientRect().top;
    const node=place?.index>=0 && doc.querySelectorAll(".doc-body .md > *")[place.index];
    const matches=node && hashId(node.textContent)===place.signature && place.open===doc.classList.contains("full");
    if(refresh && !matches){saveLine(body);return;}
    const offset=matches ? node.getBoundingClientRect().top-top-place.offset :
      doc.getBoundingClientRect().top-top+(place?.index===-1?place.from:-12);
    body.scrollTop+=Math.round(offset);
    saveLine(body);
    if(!refresh)markGuide("evidence");
  }

  // A refreshed summary or document replaces the old nodes, even if its
  // source did not change. Retain the visible paragraph and the control in
  // use, but only inside this exact question and deliverable.
  function currentReading(c) {
    const body=$("#d-body.compare-read"), doc=$("#d-doc");
    if(!doc || !body || body.readKey!==askIdentity(c) || body.switchFile || body.restoreReading)return;
    const active=document.activeElement;
    const target=active===doc?"section":doc.contains(active) &&
      [".doc-toggle",".doc-pick",".doc-acts button",".doc-acts a",".doc-tab[aria-selected=true]"].find(sel=>active.matches(sel));
    return {url:doc.sourceKey,place:rememberSource(),target};
  }
  function resumeSource(body,doc,previous) {
    if(!previous || previous.url!==doc.sourceKey)return;
    if(previous.place && previous.place.open===doc.classList.contains("full"))restoreSource(body,doc,previous.place,true);
    const target=previous.target;
    if(target && document.activeElement===document.body) {
      const control=target==="section"?doc:$(target,doc);
      control?.focus({preventScroll:true});
    }
  }

  // Keep one document, one editor and the existing reply target. A change of
  // reading mode only changes the layout; it never moves a textarea in the DOM.
  function configureGuide(c,evidence,count=0) {
    const nav=$("#d-guide"), body=$("#d-body");
    if(!nav||!body)return;
    const reading=!!(c && c.id && c.source!=="desk");
    nav.hidden=!reading;
    body.classList.toggle("with-guide",reading);
    if(!reading || !evidence)body.classList.remove("compare-read","reply-stowed");
    if(!reading){nav.replaceChildren();return;}
    body.readKey=askIdentity(c);
    const prev=nav.contains(document.activeElement) && document.activeElement.dataset.section;
    const action=(key,label,ic,fn,where)=>
      h("button",{type:"button","data-section":key,"aria-controls":where,on:{click:fn}},icon(ic,"sm"),h("span",{},label));
    const top=action("ask","问题","i-inbox",()=>{
      rememberSource();
      body.classList.remove("compare-read","reply-stowed");
      body.scrollTop=0;
      markGuide("ask");
    },"d-head");
    const basis=evidence && action("evidence","查看依据","i-file",()=>{
      const block=$("#d-doc") || $("#d-rest .res-list")?.closest("section");
      if(block) {
        const place=!body.classList.contains("compare-read") && S.readingPlaces.get(body.readKey)?.get(block.sourceKey);
        restoreSource(body,block,place);
        block.focus({preventScroll:true});
      }
      markGuide("evidence");
    },"d-rest");
    if(basis && count) {
      const documents=$("#d-doc")?.recordCount || 0;
      basis.title=[documents?documents+" 份交付物":"",count>documents?(count-documents)+" 项其他文件或链接":""].filter(Boolean).join(" · ");
      basis.append(h("small",{},count));
    }
    const title=c._list==="answered"?"补充答复":c._action==="supply"?"补充":"答复";
    const reply=action("reply",title,"i-reply",jumpToReply,"d-compose");
    const chat=h("button",{type:"button","data-act":"chat","data-section":"chat","data-task":c.id,title:"完整对话","aria-label":"完整对话"},icon("i-chat","sm"),h("span",{},"完整对话"));
    fill(nav,h("div",{class:"read-nav d-actions",role:"group","aria-label":"审核与答复"},top,basis,reply,chat));
    nav.classList.toggle("has-draft",hasDraft(c));
    markGuide($("#d-compose textarea")===document.activeElement?"reply":body.classList.contains("compare-read")?"evidence":"ask");
    if(prev)nav.querySelector('[data-section="'+prev+'"]')?.focus({preventScroll:true});
  }
  function markGuide(where){
    for(const b of document.querySelectorAll("#d-guide [data-section]")){
      if(b.dataset.section===where)b.setAttribute("aria-current","location");
      else b.removeAttribute("aria-current");
    }
  }
  function crumbs(c) {
    const d = deptOf(c._dept);
    const parts = [h("a", { href: `#/dept/${d.id}` }, icon(d.icon, "sm")), h("a", { href: `#/dept/${d.id}` }, d.name)];
    if (c._parent && titleForTask(c._parent)) parts.push(icon("i-chev-r", "sm"), h("a", { href: hrefForTask(c._parent), title: titleForTask(c._parent) }, clip(titleForTask(c._parent), 18)));
    return parts;
  }

  // The record of this task could not be refreshed: say how old the text below is.
  function contextNote(id) {
    const rec = S.ctx.get(id);
    if (!rec || !rec.failed) return null;
    return h("div", { class: "receipt warn d-stale", role: "status" }, icon("i-alert"),
      h("span", {}, rec.data ? ["更新失败，当前显示 ", timeEl(new Date(rec.okAt).toISOString()), " 读取的内容，将自动重试"] : "任务详情读取失败，将自动重试"),
      h("button", { class: "rb", type: "button", on: { click: () => getContext(id, true) } }, "立即重试"));
  }
  function detailCard(c, ctx, fresh, hold) {
    const reader=$("#d-body");
    if(!fresh && reader.readKey && reader.readKey!==askIdentity(c)){
      // A different question can reuse this row. Do not strand the reader
      // inside the previous evidence or leave its answer box collapsed.
      rememberSource();
      reader.classList.remove("compare-read","reply-stowed");
      reader.line=null;
      reader.restoreReading=reader.switchFile=false;
      reader.readKey=null;
      reader.scrollTop=0;
      S.resumeDetail=0;
    }
    const previous=!fresh && currentReading(c);
    const slot = $("#d-compose"), key = askIdentity(c);
    const rv = reviewFor(c, ctx), sent = justSent(c.key);
    // An answer is on its way: the page shows how far it has come, and the editor steps back.
    const done = c._list === "answered" || !!sent;
    const ask = ["mine", "answered", "history"].includes(c._list) ? askOf(c, rv) : null;
    const signature = JSON.stringify([c._list, c._action, done, ask, ...[c,...(c.linked || [])].map(x=>[askIdentity(x),question(x),x.answers]), strayDrafts(c.key).map(d=>d.name)]);
    // An answer must never be written under an outdated question, so only the same question may wait.
    if (fresh || slot.replySignature !== signature) hold = false;
    settle($("#d-crumbs"), key, crumbs(c));
    const pending = c._list === "mine" || c._list === "answered" || c._list === "history";
    const li = laneInfo(c);
    const headTags = [];
    if (c._list === "mine" && !done) headTags.push(actionTag(c._action));
    if (done) {
      const unsent = c.pendingDelivery || c.answers?.some(a => a.state === "unannounced");
      headTags.push(unsent ? tag("warn", "i-alert", window.MachWords.word("unannounced")) : c._list === "answered" || c._list === "mine" ? answerTag(c, "i-reply") : null);
    }
    if (c._list === "history") headTags.push(tag("plain", "i-archive", "两天前的问题"), h("span", { class: "kv" }, "是否仍有效，尚未核实"));
    if (c._list === "stale") headTags.push(tag("warn", "i-hourglass", "可能无需答复"));
    if (c._list === "deferred") headTags.push(tag("plain", "i-clock", c.holdUntil ? `延后至 ${c.holdUntil}` : "延后处理"));
    if (c._list === "progress") headTags.push(tag(li.cls === "bad" ? "bad" : "plain", li.icon, li.label), ["run", "queued", "delivered"].includes(li.state) ? null : h("span", { class: "kv" }, li.why));
    if (c.takenUp) headTags.push(h("span", { class: "kv" }, "曾于 ", timeEl(c.takenUp), " 撤回，Firstmate 之后仍已接单"));
    if (c._list === "done") headTags.push(tag("ok", "i-done", "已完成"));
    const title = displayTitle({ ...c, title: (ctx && ctx.title) || c.title || c.id });
    const when = c.holdSetAt || (c.lane && c.lane.at) || c.updatedAt || c.since;
    const docs = withNamed(c, ctx, deliverables(c, ctx));
    const review = reviewBlock(c, ctx, docs, rv);
    const asks = askSection(c, pending && !!wording(rv?.decision), ask, done, docs);
    const land = done ? landing(c, sent) : pending ? [] : landedFor(c);
    const doc = docSection(c, docs), results = resultSection(c, ctx, docs);
    const evidence = doc || results;
    if (pending) {
      headTags.push(h("span", { class: "kv" }, requestedBy(c)), timeEl(when, !c.holdSetAt && !c.lane?.at));
      if (evidence) evidence.tabIndex = -1;
    }
    $("#app").classList.toggle("reading", docs.length > 0);
    settle($("#d-head"), key, [
      contextNote(c.id),
      h("div", { class: "d-meta" }, headTags),
      ask ? h("p", { class: "q-task" }, title) : null,
      h("h2", { class: "d-title" + (ask ? " q-title" : ""), id: "d-title" }, ask ? ask.title : title),
      ...land,
      pending ? null : h("div", { class: "d-meta" },
        h("span", { class: "kv" }, icon(deptOf(c._dept).icon), deptOf(c._dept).full),
        when ? h("span", { class: "kv" }, icon("i-clock"), c.holdSetAt ? "提出于 " : "", timeEl(when, !c.holdSetAt && !(c.lane && c.lane.at))) : null,
        c.lane && c.lane.engine ? h("span", { class: "kv" }, icon(/codex/i.test(c.lane.engine) ? "i-code" : "i-terminal"), c.lane.engine) : null),
      !pending && c.id && c.source !== "desk" ? h("div", { class: "d-actions" },
        h("button", { class: "btn", type: "button", "data-act": "chat", "data-task": c.id }, icon("i-chat"), "完整对话"),
        !pending && !docs.length && ((ctx && ctx.reportAvailable) || c.report) ? h("button", { class: "btn", type: "button", "data-report": c.id }, icon("i-file"), "结果报告") : null,
        canReply(c) ? h("button", { class: "btn", type: "button", on: { click: jumpToReply } }, icon("i-reply"),
          c._list === "stale" ? "处理" : c._list === "answered" ? "补充答复" : "答复") : null) : null,
      // Keep the decision, its basis and the editor together. Long files follow the editor.
      // With options to choose from, an excerpt nobody has checked waits below them.
      ask && !rv ? asks : pending && (ask || !wording(rv?.decision)) ? [asks, review] : [review, pending ? null : doc, asks]], hold);
    $("#detail").setAttribute("aria-labelledby", "d-title");

    // Keep the editor and its selection when the same question refreshes.
    if (fresh || slot.replySignature!==signature) {
      slot.replySignature=signature;
      fill(slot, composerFor(c, ask, done), strayBox(c.key));
    }

    const rest = [];
    if (ask && !rv) rest.push(review);
    if (pending) rest.push(doc, results);
    const disclosure = (part, text, nodes) => {
      const key = "record:" + part + ":" + c.key;
      return h("details", { class:"tech fold-sec mach-folded", open:S.askOpen.has(key), on:{toggle:e=>{
        if (!e.target.isConnected) return;
        if (e.target.open) S.askOpen.add(key); else S.askOpen.delete(key);
      }}}, h("summary", {}, icon("i-chev-r"), text), nodes);
    };
    const prog = progressSection(c);
    const events = eventsSection(c, ctx);
    const allEvents = Array.isArray(ctx?.events) ? ctx.events.filter(e=>e?.text) : [];
    const brief = window.MachIso?.progressText;
    // A question that has its answer is not the latest news any more: the record after it is.
    const settled = laneInfo(c).state === "settled" || !!laneInfo(c).result;
    const last = brief && [settled ? "" : c.lane?.text,...allEvents.slice().reverse().map(e=>e.text)].map(t => brief(t)).find(Boolean);
    if (!review && !pending && last && last !== displayTitle(c)) rest.push(h("section",{class:"d-sec mach-progress"},h("h3",{},"最近进展"),h("p",{},last)));
    if (prog || events) rest.push(disclosure("activity", "进度与原始动态"+(allEvents.length?" · "+allEvents.length+" 条":""), [prog,events]));
    const request = intentSection(c, ctx);
    if (request) rest.push(disclosure("request", "原始需求", request));
    if (!pending) rest.push(results);
    rest.push(relationSection(c, ctx));
    rest.push(techSection(c, ctx));
    settle($("#d-rest"), key, rest, hold);
    const assets = docs.length + (results?.querySelectorAll(".res").length || 0);
    configureGuide(pending?c:null,evidence,assets);
    const live=$("#d-doc"); // an unchanged document stays the element it was
    if(pending && doc && live) {
      const body=$("#d-body"), place=S.readingPlaces.get(body.readKey)?.get(live.sourceKey);
      if(fresh && place?.resume) {
        body.restoreReading=!S.replyKey;
        place.resume=false;
      }
      if(body.restoreReading || body.switchFile) {
        restoreSource(body,live,place);
        if(!$(".loading",live))body.restoreReading=body.switchFile=false;
      } else resumeSource(body,live,previous);
    }
    showSpot();
  }

  // The answer that was just sent for this question, as long as its writer stays with it.
  const justSent = key => S.sent && S.sent.key === key && !S.sent.left ? S.sent : null;
  // How far an answer has come. Every step is read from the record, none is assumed.
  function landingOf(c, sent) {
    const own = [...(c?.answers || []), ...(c?.linked || []).flatMap(l => l.answers || [])].filter(a => a && a.kind !== "reconcile")
      .sort((a, b) => String(a.at).localeCompare(String(b.at))).at(-1);
    if (!sent && !own) return null;
    const sub = S.data.submissions.find(s => sent ? s.requestId === sent.requestId : s.noteId === own.noteId);
    const stand = sub?.stand || own?.stand, state = stand?.step || (sent ? "sent" : own.state), when = sent ? new Date(sent.at) : toDate(own.at);
    const card = S.data.byKey.get(sent ? sent.key : c.key), open = ["mine", "answered"].includes(card?._list);
    const lane = !open && (S.data.byId.get(sent ? sent.task : c.id) || []).find(x => x._list === "progress")?.lane;
    const moved = !sub?.result && ["working", "done"].includes(lane?.state) && toDate(lane.at)?.getTime() >= Math.floor(when / 1000) * 1000;
    return { ...landOf(sub, moved ? "resumed" : state), when, noteId: sub?.noteId || own?.noteId, label: sub?.label, text: sent ? sent.text : sub ? parseBody(sub.body).own : "" };
  }
  // The answers of the last minutes and how far each has come. The question itself may be gone from the
  // list by then: a worker's question ends the moment its answer is taken up.
  function givenLately() {
    for (const [key, g] of S.given) if (Date.now() - g.at > 1200000) S.given.delete(key);
    return [...S.given.values()].map(g => { const L = landingOf(S.data.byKey.get(g.key), g); return { ...g, step: L.step, lost: L.lost, word: window.MachWords.landed(L.state), result: L.result && L.result.state !== "doing" ? L.result : null, odd: L.lost || !!L.sub && overdue(L.sub), ...(L.sub && S.news.includes(L.sub.noteId) ? { keep: true, news: L.sub.noteId } : {}) }; });
  }
  // What to open next: the order goes on where it was left, and what was skipped comes back at the end.
  function nextAsk(key, sent) {
    const open = S.data.mine.filter(c => c.key !== key && !(sent && c.id === sent.task && c.key === sent.key));
    // While a department or a search narrows the page, what is left in it comes first.
    const near = open.filter(c => matches(c) && (!S.wd || c._dept === S.wd)), pool = near.length ? near : open;
    const next = (sent?.queue || []).map(k => pool.find(c => c.key === k)).find(Boolean) || pool[0] || null;
    return { next, left: open.length };
  }
  function landing(c, sent) {
    const L = landingOf(c, sent);
    if (!L) return [];
    const { next, left } = nextAsk(c?.key || sent?.key, sent);
    return [
      landEl(L, "你的答复"),
      h("section", { class: "land-on", "aria-label": "后续事项" }, next
        ? h("a", { class: "land-next", href: hrefFor(next.key) }, h("small", {}, left > 1 ? `下一件 · 剩余 ${left} 件待答复` : "下一件 · 剩余 1 件待答复"), h("span", {}, askLine(next)), icon("i-chev-r"))
        : h("div", { class: "land-end" }, icon("i-check"), h("span", {}, S.data.complete ? "暂无其他待答复事项" : "本次读取不完整，可能另有事项"),
          h("button", { class: "btn", type: "button", "data-act": "close" }, S.route.view === "office" ? "返回办公室" : "返回列表"))),
    ];
  }
  // ---------------------------------------------------------------- what came of everything that was sent
  const span = ms => { const m = Math.max(1, Math.floor(ms / 60000)); return m < 60 ? `${m} 分钟` : m < 2880 ? `${Math.floor(m / 60)} 小时` : `${Math.floor(m / 1440)} 天`; };
  // Nobody has read it for some minutes. After a reminder the wait is counted anew.
  const nudged = new Map(); // announced again from this page: the inbox keeps no time for that
  const overdue = s => s.stand?.step === "queued" && !!s.remindAfter && Date.now() - Math.max(Date.parse(s.remindedAt || s.at), nudged.get(s.noteId) || 0) > s.remindAfter * 1000;
  const unread = s => s.stand?.step === "unannounced" || overdue(s);
  function standOf(s) {
    const [st, cls, why] = SUB_STATE[s.stand?.step || s.state] || [dejargon(s.label), "plain", ""];
    return [st, cls === "plain" && overdue(s) ? "warn" : cls, s.stand?.text || why];
  }
  const waitText = s => s.remindedAt ? `已等待 ${span(Date.now() - Date.parse(s.at))}，${span(Date.now() - Date.parse(s.remindedAt))}前重新通知，尚未读取` : `已等待 ${span(Date.now() - Date.parse(s.at))}，尚未读取`;
  const remindBtn = (s, cls) => h("button", { class: cls, type: "button", "data-remind": s.noteId, "aria-label": `重新通知 · ${s.title || "提交"}` }, "重新通知");
  const resultLine = (r, bare) => h("span", { class: "row-result" }, bare ? r.text : (r.state === "doing" ? "处理情况：" : "处理结果：") + r.text);
  // One line for a row or a card: what came of it, or why nothing has yet.
  function standText(s, bare) {
    if (!s) return "";
    if (s.off) return [s.mark.kind === "withdrawn" ? "撤回于 " : "移出于 ", timeEl(s.mark.at)];
    if (s.stand?.step === "unannounced") return ["已保存，但通知未发出 ", remindBtn(s, "row-remind")];
    if (overdue(s)) return [waitText(s) + " ", remindBtn(s, "row-remind")];
    if (s.stand?.step === "queued" && (s.remindedAt || nudged.has(s.noteId))) return "已重新通知，等待读取";
    if (s.result) return resultLine(s.result, bare);
    if (s.stand?.step === "refused" && s.stand.text) return h("span", { class: "row-result" }, "未接受原因：" + dejargon(s.stand.text));
    if (s.stand?.step === "accepted-unverified") return h("span", { class: "row-result" }, dejargon(window.MachWords.served(s.label)));
    return "";
  }
  const resultTag = state => tag(SUB_STATE[state][1], null, SUB_STATE[state][0]);
  function answerTag(c, ic = "i-check") {
    const li = laneInfo(c);
    return li.result ? tag({ bad: "bad", okc: "ok" }[li.cls] || "plain", li.icon, li.label) : tag("plain", ic, window.MachWords.word("answered"));
  }
  const landOf = (sub, state = sub?.stand?.step || sub?.state) => ({ sub, state, step: window.MachWords.step(state), lost: state === "unannounced", result: sub?.result || null });
  function landEl(L, title) {
    const W = window.MachWords, late = L.sub && overdue(L.sub), r = L.result;
    const [said, cls] = SUB_STATE[L.state] || [dejargon(L.label), "plain"];
    return h("section", { class: "land" + (r?.state === "failed" ? " failed" : "") + (L.lost || late || r?.state === "failed" || L.step < 0 && cls !== "plain" ? " odd" : ""), "aria-label": title, "aria-live": "polite", "data-land": L.sub?.noteId },
      h("div", { class: "land-h" }, h("b", {}, title), L.when ? timeEl(L.when.toISOString()) : null),
      L.text ? h("p", { class: "land-text" }, L.text) : null,
      L.step < 0 ? null : h("ol", { class: "land-steps" }, W.steps(L.state).map((name, i) => h("li", { class: i < L.step ? "past" : i === L.step ? "now" : null, "aria-current": i === L.step ? "step" : null }, h("i", { "aria-hidden": "true" }), name))),
      h("p", { class: "land-why" + (r ? " land-result" : "") }, L.lost ? "内容已保存，但尚未通知 Firstmate。" : late ? waitText(L.sub) + "。" : r ? [r.text, " ", timeEl(r.at)] : L.step < 0 ? said : W.STEP_WHY[L.state]),
      L.older ? h("p", { class: "land-why" }, "此后任务另有新的进度，以当前状态为准。") : null,
      L.lost || late ? remindBtn(L.sub, "btn") : null);
  }
  // On a task that asks nothing now: the answer or message its latest result belongs to.
  function landedFor(c) {
    const s = c.outcome ? S.data.subsByNote.get(c.outcome.noteId)
      : S.data.submissions.find(x => x.kind !== "new-task" && c.id && x.target === c.id && Date.now() - Date.parse(x.at) < 864e5 && window.MachWords.step(x.stand?.step) >= 0);
    if (!s) return [];
    const title = { answer: "你的答复", message: "你的消息", reconcile: "你的核实请求" }[s.kind] || "你提交的任务";
    return [landEl({ ...landOf(s), when: toDate(s.at), text: s.kind === "new-task" ? "" : parseBody(s.body).own, older: !!c.outcome?.older }, title)];
  }

  async function remind(ids) {
    let bad = null, told = 0, untold = 0;
    touched = Date.now();
    for (const id of ids) {
      const s = S.data.subsByNote.get(id);
      if (!s) continue;
      if (s.stand?.step === "unannounced") {
        const r = await post("/api/announce", { noteId: id });
        if (r.body.ok) { nudged.set(id, Date.now()); told++; } else untold++;
        continue;
      }
      const key = "remind:" + id, res = await post("/api/remind", { requestId: attemptId(key, s.remindedAt || "first"), noteId: id });
      if (res.body.ok) { S.attempts.delete(key); keepDrafts(); if (res.body.announced) told++; else untold++; }
      else bad = res;
    }
    if (told) toast("ok", told > 1 ? `已重新通知 Firstmate，共 ${told} 条` : "已重新通知 Firstmate");
    if (untold) toast("warn", "通知未能发出，请稍后重试", { label: "重试", fn: () => remind(ids) });
    if (bad) toast(bad.status === 409 ? "warn" : "bad", bad.status === 409 ? dejargon(bad.body.error || "该提交的状态已变化") : "通知未能发出，请稍后重试", bad.status === 409 ? null : { label: "重试", fn: () => remind(ids) });
    reload();
  }
  // A read that is under way may have begun before the change: wait for it, then read again.
  async function reload() { while (S.loading) await new Promise(r => setTimeout(r, 80)); await load(true); }

  // Take a submitted task off the lists, or put it back. Every label has four characters: the button keeps its size.
  const MARK = { withdraw: ["撤回任务", "恢复任务"], remove: ["移出清单", "移回清单"] }, marking = new Set();
  const markWord = s => s.can === "restore" ? MARK[s.mark.kind === "withdrawn" ? "withdraw" : "remove"][1] : MARK[s.can][0];
  function markBtn(s, small) {
    if (!s?.can) return null;
    return h("button", { class: (small ? "row-act quiet" : "btn") + " mark-btn", type: "button", "data-mark": s.requestId, "data-do": s.can, disabled: marking.has(s.requestId) || null, "aria-label": `${markWord(s)} · ${s.title || "任务"}` }, markWord(s));
  }
  function markNote(s) {
    const m = s.mark, line = (...kids) => h("p", { class: "mark-note" }, ...kids), n = m?.notice;
    if (s.takenUp) return line("曾于 ", timeEl(m.at), " 撤回，Firstmate 之后仍已接单。");
    if (s.off && m.kind === "withdrawn") return line("撤回于 ", timeEl(m.at), n?.state === "read" ? "，Firstmate 已获知。" : n?.state === "unannounced" ? ["，但尚未通知 Firstmate。", h("button", { class: "row-remind", type: "button", on: { click: () => announce(n.noteId) } }, "重新通知")] : "，撤回通知已送达。", "提交记录保留。");
    if (s.off) return line("移出于 ", timeEl(m.at), "。提交记录保留。");
    if (s.can === "withdraw") return line("撤回后不再派工，提交记录保留，可随时恢复。");
    if (s.can === "remove") return line("移出后不再列于任务清单，提交记录保留，可随时移回。");
    return null;
  }
  async function markSub(rid, action) {
    const s = S.data?.submissions.find(x => x.requestId === rid);
    if (!s || marking.has(rid)) return;
    const busy = on => { if (on) marking.add(rid); else marking.delete(rid); for (const b of document.querySelectorAll(`[data-mark="${cssEsc(rid)}"]`)) b.disabled = on; };
    busy(true);
    const key = "mark:" + rid, res = await post("/api/marks", { requestId: attemptId(key, action + "|" + (s.mark?.at || "")), submission: rid, action });
    const b = res.body, name = `“${clip(s.title || "任务", 16)}”`;
    if (b.ok) {
      S.attempts.delete(key); keepDrafts();
      const text = { withdraw: `${name}已撤回`, remove: `${name}已移出清单`, restore: `${name}已${s.mark?.kind === "withdrawn" ? "恢复" : "移回清单"}` }[action];
      toast(b.announced ? "ok" : "warn", text + (b.announced ? "" : "，但尚未通知 Firstmate"), !b.announced ? { label: "重新通知", fn: () => announce(b.noteId) } : action === "restore" ? null : { label: "撤销", fn: () => markSub(rid, "restore") });
    } else if (res.status === 409 || res.status === 404) toast("warn", dejargon(b.error || "该提交的状态已变化"));
    else toast("bad", b.error ? dejargon(b.error) : "未能执行，任务保持原状", { label: "重试", fn: () => markSub(rid, action) });
    marking.delete(rid);
    await reload();
    busy(false);
  }

  // Results on show. Whoever comes back sees at one glance what came of each answer. A result leaves once it
  // has been seen: it lay in view for some seconds while somebody was at the page. Rows only come and go when
  // the page is entered or nobody is using it, so nothing moves under a pointer.
  const NEWS = "mach.results.seen.v1", dwell = new Map();
  let touched = 0, seen = null;
  const newsId = s => `${s.noteId}|${s.result.state}|${s.result.at}`;
  const closed = s => !!s.result && s.result.state !== "doing";
  function readSeen() {
    try {
      const v = JSON.parse(localStorage.getItem(NEWS));
      if (v && Number.isFinite(v.since) && Array.isArray(v.ids)) return { since: v.since, ids: new Set(v.ids.filter(x => typeof x === "string")) };
    } catch {}
    return null;
  }
  function seenNow() {
    const v = readSeen();
    if (v) { for (const x of seen?.ids || []) v.ids.add(x); return seen = v; }
    if (!seen) { seen = { since: Date.now() - 72e5, ids: new Set() }; keepSeen(); } // the first time only the last two hours count
    return seen;
  }
  function keepSeen() { try { localStorage.setItem(NEWS, JSON.stringify({ since: seen.since, ids: [...seen.ids].slice(-400) })); } catch {} }
  function markSeen(s) {
    if (!s || !closed(s) || seenNow().ids.has(newsId(s))) return;
    seen.ids.add(newsId(s)); keepSeen();
  }
  // Something newer went out for the same matter, or its worker has written since.
  function outdated(s) {
    if (S.data.submissions.some(x => x !== s && s.target && x.target === s.target && (x.decisionKey || "") === (s.decisionKey || "") && x.kind === s.kind && x.at > s.at)) return true;
    const o = s.target && (S.data.byId.get(s.target) || []).find(c => c.outcome?.noteId === s.noteId)?.outcome;
    return !!o?.older;
  }
  function newsWanted() {
    const now = Date.now(), v = seenNow();
    const rank = s => s.result?.state === "failed" ? 0 : unread(s) ? 1 : closed(s) ? 2 : 3;
    return S.data.submissions.filter(s => {
      if (s.off || now - Date.parse(s.result?.at || s.at) > 2592e5) return false;
      if (unread(s)) return true;
      if (closed(s)) return !v.ids.has(newsId(s)) && Date.parse(s.result.at) >= v.since && !(s.result.state === "failed" && outdated(s));
      return s.kind !== "new-task" && now - Date.parse(s.at) < 36e5 && ["queued", "doing"].includes(s.stand?.step);
    }).sort((a, b) => rank(a) - rank(b));
  }
  function sweepNews(entered) {
    if (!S.data) return;
    const ids = newsWanted().map(s => s.noteId), still = Date.now() - touched, top = !$("#content").scrollTop;
    if (entered || !S.swept || still > 60000 && top) { S.news = ids; S.calm = new Set(seenNow().ids); S.swept = true; }
    else if (still > 20000 && top) S.news = [...S.news, ...ids.filter(x => !S.news.includes(x))];
  }
  // Whatever belongs to a task belongs to the department of the task.
  const subDept = s => (S.data.byId.get(s.target || s.boundTask) || [])[0]?._dept || s.department || "ceo";
  const shownNews = dept => S.news.map(id => S.data.subsByNote.get(id)).filter(s => s && (!dept || subDept(s) === dept) && (!S.q || String(s.title).toLowerCase().includes(S.q.toLowerCase())));
  function resultsNotice() {
    const src = S.data.sources.results;
    if (src?.ok === false) return notice("bad", "处理结果无法读取，暂不能显示各项提交的结果。", h("button", { type: "button", "data-act": "refresh" }, "重试"));
    return src?.errors?.length ? notice("warn", `处理结果中有 ${src.errors.length} 条记录格式有误，已跳过，其余正常显示。`) : null;
  }
  function newsEl(v, dept) {
    const n = resultsNotice(); if (n) v.append(n);
    const list = shownNews(dept);
    if (!list.length) return;
    const most = S.route.view === "inbox" && !S.data.mine.length ? 6 : 3, rows = list.slice(0, most).map(s => {
      const [st, cls, why] = standOf(s), [kind, ic] = SUB_KIND[s.kind] || [s.kind, "i-send"], mark = tag(cls, null, st);
      mark.title = why;
      const li = row({ key: "sub:" + s.noteId, href: hrefFor("sub:" + s.noteId), title: s.title || "（无标题）", summary: standText(s, true) || `${kind}${s.stand?.step === "doing" ? "已收到，正在处理" : "已送达，等待读取"}`,
        icon: ic, iconCls: cls === "bad" ? "bad" : cls === "ok" ? "okc" : "", cols: listCols(), status: mark, side: [mark], time: timeEl(s.result?.at || s.at) });
      li.dataset.news = s.noteId;
      return li;
    });
    const g = groupEl({ label: "提交与处理结果", icon: "i-reply", n: list.length, hint: "查看后自动收起，可在提交记录中查阅" }, rows,
      list.length > most ? h("a", { class: "more-btn", href: "#/submissions" }, `其余 ${list.length - most} 条见提交记录`) : null);
    g.classList.add("news");
    v.append(g);
  }
  // The same on the shelf of the office. An answer given just now has its card there already.
  function newsCards() {
    const here = new Set([...S.given.values()].map(g => g.requestId));
    return shownNews(S.wd).filter(s => !here.has(s.requestId)).slice(0, 6).map(s => ({ key: "sub:" + s.noteId, keep: true, news: s.noteId,
      asked: s.kind === "answer" ? [`fm:${s.target}`, `lane:${s.target}:${s.decisionKey || ""}`] : null, at: Date.parse(s.result?.at || s.at),
      word: overdue(s) ? `已等待 ${span(Date.now() - Date.parse(s.at))}` : s.kind === "answer" ? window.MachWords.landed(s.stand?.step) : standOf(s)[0], odd: unread(s), result: closed(s) ? s.result : null,
      about: s.title || "", card: { key: "sub:" + s.noteId, id: s.target || s.boundTask || "", _dept: subDept(s), title: s.title || "" } }));
  }
  function shelfRemind() {
    const late = S.data.submissions.filter(s => !s.off && (!S.wd || subDept(s) === S.wd) && unread(s) && Date.now() - Date.parse(s.at) < 2592e5);
    if (!late.length) return null;
    return h("span", { class: "mx-remind" }, `${late.length} 条提交尚未读取，已等待 ${span(Date.now() - Math.min(...late.map(s => Date.parse(s.at))))}`,
      h("button", { type: "button", "data-remind": late.map(s => s.noteId).join(" ") }, "重新通知"));
  }
  function watchNews() {
    for (const ev of ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"]) window.addEventListener(ev, () => { touched = Date.now(); }, { passive: true, capture: true });
    setInterval(() => {
      if (document.hidden || !S.data || Date.now() - touched > 15000 || openModalEl()) return;
      for (const el of document.querySelectorAll("#view [data-news], #detail [data-land]")) {
        const s = S.data.subsByNote.get(el.dataset.news || el.dataset.land), r = el.getBoundingClientRect();
        // One that failed stays until its reason has been opened.
        if (!s || !closed(s) || s.result.state === "failed" && !el.dataset.land || !r.height || r.top < 0 || r.bottom > innerHeight) continue;
        const id = newsId(s), n = (dwell.get(id) || 0) + 1;
        dwell.set(id, n);
        if (n >= 4) markSeen(s);
      }
    }, 1000);
  }

  // Look more often for a while after an answer went out, so that it is seen landing.
  let following = 0;
  function follow() {
    clearTimeout(following);
    const s = S.sent, age = s && Date.now() - s.at;
    if (!s || age > 120000 || S.data && landingOf(S.data.byKey.get(s.key), s)?.step >= 2) return;
    following = setTimeout(async () => { if (!document.hidden) await load(false); follow(); }, age < 30000 ? 3000 : 6000);
  }

  // Only a matching, explicit decision can take the place of the primary question.
  function askSection(c, foldOriginal, ask, done, docs = []) {
    const asks = [], folded = [], links = [];
    const worker = String(c.key).startsWith("lane:");
    const label = ask ? "原文，未作改动" : c._list !== "mine" || foldOriginal || done ? "原问题" : worker ? "执行中的提问" : "待答复的问题";
    const original = fullText(c) || wording(c.reason);
    if (ask) {
      const rec = S.ctx.get(c.id);
      if (ask.cut) asks.push(h("p", { class: "q-note" }, !rec || rec.pending ? "清单中的问题已截短，正在读取全文…" : "问题未读取完整，选项暂不可用。原文见任务记录。"));
      if (ask.background) asks.push(h("p", { class: "q-back" }, textWithDocs(c, ask.background, docs)));
      if (ask.loose.length && !ask.cut) asks.push(h("p", { class: "q-note" }, "选项格式不规范，无法点选，以下按原文列出。请直接填写答复。"));
      if (ask.loose.length) asks.push(h("ul", { class: "q-loose" }, ask.loose.map(o => h("li", {}, `选项${o.id}：${o.label}${o.note ? "：" + o.note : ""}`))));
      const files = namedDocs(ask.sources).map(n => ({ n, d: docs.find(x => x.named && x.url === n.url) })).filter(x => x.d);
      if (files.length) links.push(files.map(({ n, d }) => docLink(c, d, n.spot, n.raw, files.length === 1 ? "查看资料" : null)));
      else if (ask.sources) asks.push(h("p", { class: "q-src" }, "资料：" + ask.sources));
    }
    if (original && c._list !== "progress" && c._list !== "done") (foldOriginal || ask || done ? folded : asks).push(
      h("div", { class: "ask" }, h("div", { class: "ask-h" }, icon("i-supply", "sm"), label), foldOriginal || ask || done ? original : textWithDocs(c, original, docs)));
    for (const l of c.linked || []) asks.push(h("div", { class: "ask" }, h("div", { class: "ask-h" }, icon("i-branch", "sm"), `执行中的提问 · ${titleForTask(l.id) || l.title}`, l.holdSetAt ? [" · ", timeEl(l.holdSetAt)] : null), textWithDocs(c, question(l), docs)));
    for (const r of c.related || []) folded.push(h("div", { class: "ask" }, h("div", { class: "ask-h" }, icon("i-branch", "sm"), `同一事项执行中的提问${r.task && r.task !== c.id ? " · " + (titleForTask(r.task) || r.task) : ""}`, r.at ? [" · ", timeEl(r.at)] : null), r.text));
    if (c._list === "stale") asks.push(h("div", { class: "ask" }, h("div", { class: "ask-h" }, icon("i-hourglass", "sm"), "可能无需答复的原因"), "有记录显示该事项可能已结束。可请 Firstmate 核实后移除，此操作不计为答复。"));
    if (!asks.length && !folded.length) return null;
    const fold = folded.length ? h("details", { class: "tech fold-sec asks-fold", open: S.askOpen.has(c.key) || null, on: { toggle: (e) => { if (e.currentTarget.open) S.askOpen.add(c.key); else S.askOpen.delete(c.key); } } },
      h("summary", {}, icon("i-chev-r"), ask || done ? "查看问题原文" : `原始请求 ${folded.length} 条`), folded) : null;
    return h("section", { class: "d-sec", "aria-label": "请求" }, asks, ask ? h("div", { class: "q-links" }, links, fold) : fold);
  }
  function canReply(c) { return c._list === "mine" || c._list === "answered" || c._list === "history" || c._list === "stale"; }
  function jumpToReply() {
    const slot = $("#d-compose"); if (!slot) return;
    $("#d-body")?.classList.remove("reply-stowed");
    const again=$("details.again",slot);
    if(again)again.open=true;
    const pinned=getComputedStyle(slot).position==="sticky";
    if(!pinned)slot.scrollIntoView({ block: "nearest" });
    const ta = slot.querySelector("textarea") || slot.querySelector("button");
    if (ta) {
      ta.focus({ preventScroll: true });
      if(!pinned)ta.scrollIntoView({ block:"nearest" });
      else if(ta.offsetTop+ta.offsetHeight>slot.clientHeight)slot.scrollTop=ta.offsetTop;
      markGuide("reply");
    }
  }

  function composerFor(c, ask, done) {
    if (c._list === "stale") return reconcileBox(c);
    if (!(c._list === "mine" || c._list === "answered" || c._list === "history")) return null;
    const targets = [{ label: "当前事项", task: c.id, decisionKey: String(c.key).startsWith("lane:") ? (c.decisionKey || "") : undefined, key: c.key }];
    for (const l of c.linked || []) targets.push({ label: c.linked.length > 1 ? "执行中的提问 " + targets.length : "执行中的提问", task: l.id, decisionKey: l.decisionKey || "", key: l.key });
    const cards=[c,...(c.linked || [])];
    const remembered=cards.findIndex(x=>S.answerFocus.get(c.key)===askIdentity(x) && draftFor(x).trim());
    let cur = remembered>0 && S.replyKey!==c.key ? remembered : 0;
    const draftKey = () => answerKey(cards[cur]);
    // Always ground the reply in the actual target, even while a review loads or a draft is active.
    const layouts = cards.map((x, i) => i ? askOf(x) : ask), questions = cards.map((x, i) => layouts[i]?.title || question(x));
    const ref = h("p", { class: "c-ref" });
    const showRef = () => { ref.textContent = questions[cur]; };
    // The options of the question that is being answered. One can be chosen, or none.
    const picked = () => { const p = S.picks.get(draftKey()); return p && layouts[cur]?.options.some(o => o.id === p.id && o.label === p.label) ? p : null; };
    const opts = h("div", { class: "opts" });
    const ta = h("textarea", { rows: 4, maxlength: 3800, "aria-label": "你的答复" });
    const showPick = () => {
      const p = picked(), some = !!layouts[cur]?.options.length;
      for (const b of opts.querySelectorAll(".opt")) b.setAttribute("aria-pressed", String(b.dataset.opt === p?.id));
      ta.placeholder = p ? "补充说明（可选）" : some ? "选项不合适时可直接填写答复" : done ? "补充上一条答复…" : c._action === "supply" ? "补充所需信息或说明所缺内容…" : "填写决定、条件或修改要求…";
      say(p ? p.id : "");
    };
    const choosePick = o => {
      const key = draftKey(), identity = askIdentity(cards[cur]);
      if (picked()?.id === o.id) S.picks.delete(key);
      else { S.picks.set(key, { id: o.id, label: o.label }); S.answerFocus.set(c.key, identity); }
      keepDrafts(); showPick(); draftState(); out.replaceChildren();
    };
    const showOptions = () => {
      const a = layouts[cur], list = a?.options || [];
      opts.hidden = !list.length && !a?.advice;
      ta.rows = list.length ? 2 : 4;
      box.classList.toggle("choose", list.length > 0);
      fill(opts, list.length ? h("div", { class: "opt-list", role: "group", "aria-label": "可选答复" }, list.map(o => h("button", { class: "opt", type: "button", "data-opt": o.id, on: { click: () => choosePick(o) } },
        h("b", { class: "opt-id" }, o.id), h("span", { class: "opt-t" }, o.label, a.advice?.id === o.id ? h("em", {}, "建议") : null), o.note ? h("span", { class: "opt-n" }, o.note) : null))) : null,
        a?.advice?.text ? h("p", { class: "opt-why" }, h("b", {}, a.advice.id ? `建议 ${a.advice.id} 的理由` : "建议"), a.advice.text) : null);
      showPick();
    };
    const note=h("span",{class:"draft-note",title:DRAFT_NOTE});
    const compact=h("button",{type:"button",class:"drawer-expand",on:{click:jumpToReply}},icon("i-edit","sm"));
    const stash=h("button",{type:"button",class:"drawer-hide",title:"收起编辑器，保留草稿",on:{click:()=>{
      const body=$("#d-body");
      body.classList.add("reply-stowed");
      markGuide("evidence");compact.focus({preventScroll:true});
    }}}, "收起",icon("i-chev-d","sm"));
    const draftState=()=>{
      const has=!!ta.value.trim() || !!picked();
      note.textContent=!has?"":ta.value.trim()?"未提交 · "+ta.value.length+" 字":"未提交";
      note.hidden=!has;
      compact.replaceChildren(icon("i-edit","sm"),has?"继续填写草稿":"对照填写",h("span",{},questions[cur]),icon("i-chev-u","sm"));
      seg?.querySelectorAll("button").forEach((b,j)=>b.classList.toggle("has-draft",!!written(answerKey(cards[j]))));
      syncDraft(c);
    };
    ta.value = draftFor(cards[cur]);
    ta.addEventListener("focus",()=>markGuide("reply"));
    ta.addEventListener("input", () => {
      const place=draftKey(),identity=askIdentity(cards[cur]);
      if(ta.value.length) {
        S.drafts.set(place,ta.value);
        S.answerFocus.set(c.key,identity);
      } else {
        S.drafts.delete(place);
        if(S.answerFocus.get(c.key)===identity && !S.picks.has(place)) S.answerFocus.delete(c.key);
      }
      note.title=keepDrafts()?DRAFT_NOTE:"浏览器未能保存草稿，刷新页面后将丢失";
      draftState();
    });
    const out = h("div", { "aria-live": "polite" });
    // The button keeps its width: every wording it can show takes the same place.
    const words = { "": "提交答复", busy: "提交中…" };
    for (const a of layouts) for (const o of a?.options || []) words[o.id] = "提交选项 " + o.id;
    const faces = Object.entries(words).map(([k, text]) => h("span", { "data-say": k }, text));
    const btn = h("button", { class: "btn primary", type: "button" }, h("span", { class: "btn-slot" }, faces), h("kbd", {}, "⌘↵"));
    const say = k => { for (const f of faces) { const on = f.dataset.say === k; f.classList.toggle("on", on); if (on) f.removeAttribute("aria-hidden"); else f.setAttribute("aria-hidden", "true"); } };
    const send = async () => {
      if(btn.disabled)return;
      const choice = picked(), text = choice ? window.MachAsk.answer(choice, ta.value) : ta.value.trim();
      if (!text) { out.replaceChildren(receipt({ cls: "bad", text: layouts[cur]?.options.length ? "请选择选项或填写答复" : "答复不能为空" })); (opts.querySelector(".opt") || ta).focus(); return; }
      const t = targets[cur];
      const submittedKey=draftKey(), submittedValue=ta.value, submittedIndex=cur;
      const rid = attemptId(submittedKey, text);
      const payload = { requestId: rid, task: t.task, text };
      if (t.decisionKey !== undefined) payload.decisionKey = t.decisionKey;
      btn.disabled = true; say("busy");
      const turn = (S.tries.get(submittedKey) || 0) + 1;
      S.tries.set(submittedKey, turn);
      S.sending.set(submittedKey, (S.sending.get(submittedKey) || 0) + 1);
      const res = await post("/api/answers", payload);
      const others = S.sending.get(submittedKey) - 1;
      if(others>0)S.sending.set(submittedKey,others);else S.sending.delete(submittedKey);
      btn.disabled = false; showPick();
      const o = outcome(res);
      // Sent once more since, or already accepted: how this older try ended is no news.
      const current = () => S.tries.get(submittedKey)===turn && S.attempts.get(submittedKey)?.requestId===rid;
      if(!o.saved && !current())return;
      if(cur===submittedIndex)out.replaceChildren(receipt(o));
      if(!o.saved) sayFailure(cur===submittedIndex ? out : null, null, () => current() && !(o.conflict && shown($("#d-compose .kept-draft"))), () => {
        S.strayTold.add(submittedKey);
        toast("bad", `“${clip(displayTitle(c), 16)}”的答复未提交：${o.text}`, { label: "返回查看", fn: () => { const href=hrefFor(c.key); go(href + (href.includes("?") ? "&" : "?") + "reply=1"); } });
      });
      if (o.saved) {
        if(S.attempts.get(submittedKey)?.requestId===rid) S.attempts.delete(submittedKey);
        if(S.drafts.get(submittedKey)===submittedValue) {
          S.drafts.delete(submittedKey);
          if(draftKey()===submittedKey && ta.value===submittedValue)ta.value="";
        }
        if (choice && S.picks.get(submittedKey)?.id === choice.id) S.picks.delete(submittedKey);
        keepDrafts();
        const here = S.route.key === c.key, writing = $("#d-compose")?.contains(document.activeElement) || document.activeElement === document.body;
        if (here) draftState();
        const all = S.data.mine.map(x => x.key), at = all.indexOf(c.key);
        S.sent = { key: c.key, task: t.task, requestId: rid, at: Date.now(), title: displayTitle(c), question: questions[submittedIndex], text, left: !here,
          queue: [...all.slice(at + 1), ...all.slice(0, Math.max(0, at))] };
        S.given.set(c.key, { key: c.key, task: t.task, requestId: rid, at: S.sent.at, text, card: { ...c } });
        // Where the answer can be seen landing, a second message would only repeat it.
        if (!here || o.announce) toast(o.cls, o.announce ? "答复已保存，但通知未发出" : `“${clip(displayTitle(c), 16)}”的答复已送达`, o.announce ? { label: "重新通知", fn: () => announce(o.noteId) } : null);
        const fresh = load(true);
        if (here) {
          renderDetail();
          $("#d-body")?.scrollTo(0, 0);
          if (writing) $("#detail :is(.land-next,.land-end button)")?.focus({ preventScroll: true });
        }
        await fresh;
        follow();
      } else if (o.conflict) load(true);
    };
    btn.addEventListener("click", send);
    for (const el of [ta, opts]) el.addEventListener("keydown", (e) => { if (!e.isComposing && e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } });
    const choose = i => {
      cur = i; seg.querySelectorAll("button").forEach((b, j) => b.setAttribute("aria-pressed", String(j === i)));
      showRef(); ta.value = draftFor(cards[cur]);out.replaceChildren();showOptions();
      if(written(draftKey()))S.answerFocus.set(c.key,askIdentity(cards[cur]));else S.answerFocus.delete(c.key);
      keepDrafts();
      draftState();ta.focus({preventScroll:true});ta.scrollIntoView({block:"nearest"});
    };
    const seg = targets.length > 1 ? h("div", { class: "seg", role: "group", "aria-label": "答复对象" }, targets.map((t, i) => h("button", { type: "button", "aria-pressed": String(i === cur), on: { click: (e) => {
      choose(i); e.preventDefault();
    } } }, t.label))) : null;
    // An office bubble always refers to the route card, never a previously selected linked ask.
    if (seg) ta.addEventListener("visual-question", () => { if (cur !== 0) choose(0); });
    // The latest answer and its way are shown on top. Earlier ones are listed here.
    const every = (c.answers || []).concat(...(c.linked || []).map(l => l.answers || []));
    const newest = done && every.reduce((a, b) => !a || String(b.at) > String(a.at) ? b : a, null);
    const prev = every.filter(a => a !== newest);
    const announceable = prev.find(a => a.state === "unannounced" && a.noteId);
    // What was answered, from the submission itself and only for this very question.
    const ids = new Set(targets.map(t => t.task));
    const ownWords = (a) => { const s = a.kind === "answer" && S.data.subsByNote.get(a.noteId); return s && ids.has(s.target) ? parseBody(s.body).own : ""; };
    const box = h("section", { class: "d-sec reply-box", "aria-label": "答复" });
    const layout = [compact,
      h("h3", {}, "你的答复",note,stash),
      seg, seg ? ref : h("details", { class: "reply-source" }, h("summary", {}, icon("i-chev-r", "sm"), "核对原问题",
        h("span",{class:"compare-question",title:questions[0]},questions[0])), ref),
      opts,
      h("div", { class: "composer" }, ta, h("div", { class: "composer-f" }, h("span", { class: "hint" }, "提交后由 Firstmate 记录，不直接更改任务"), btn)),
      out,
      !done && c._list === "mine" && !ask?.options.length ? rewriteBox(c) : null,
      prev.length ? h("ul", { class: "answers" }, prev.map(a => {
        const line = `${fmtRel(a.at)} 已提交${a.kind === "reconcile" ? "核实请求" : "答复"} · ${standOf(a)[0]}${a.stand?.text ? "：" + a.stand.text : ""}`, words = ownWords(a);
        return h("li", { class: (a.state === "unannounced" ? "warn" : "") + (words ? " worded" : "") }, icon(a.state === "unannounced" ? "i-alert" : "i-check"),
          words ? h("div", {}, line, h("div", { class: "own-words" }, words)) : line);
      })) : null,
      announceable ? h("button", { class: "link-btn", type: "button", on: { click: () => announce(announceable.noteId) } }, icon("i-refresh", "sm"), "重新通知 Firstmate") : null];
    append(box, [layout]);
    showOptions();
    showRef();
    draftState();
    if (!done) return box;
    const again = h("details", { class: "again", open: !!written(draftKey()) || S.replyKey === c.key }, h("summary", {}, icon("i-chev-r", "sm"), "补充或修改答复"), box);
    return again;
  }
  // A question that is hard to follow can be sent back to be written with options. That is an ordinary
  // message: the question itself stays open and keeps waiting.
  const REWRITE = ["此待定事项需要我决定的内容不明确。请按以下格式重写，以便直接选择。选项 2 至 4 个，全文不超过 400 字：",
    "【问题】一句话说明待决定的内容", "【选项A】短名称：选择后的结果", "【选项B】短名称：选择后的结果", "【建议】A，一句理由", "【背景】两至三句必要信息"].join("\n");
  function rewriteBox(c) {
    const key = "rewrite:" + askIdentity(c);
    const text = REWRITE + "\n\n原文：" + clip(wording(c.reason).replace(/\s+/g, " ") || displayTitle(c), 160);
    const told = h("p", { class: "ask-told", role: "status", hidden: !S.asked?.has(key) }, "已请求 Firstmate 重写。重写完成前仍待答复，也可直接答复。");
    const show = h("button", { class: "link-btn", type: "button", "aria-expanded": "false", hidden: S.asked?.has(key) }, "请求改写为选项");
    const go2 = h("button", { class: "btn", type: "button" }, "发送"), back = h("button", { class: "btn quiet", type: "button" }, "取消");
    const bad = h("div", { "aria-live": "polite" });
    const plan = h("div", { class: "ask-plan", hidden: true }, h("p", {}, "以下内容将发送给 Firstmate，不计为答复："), h("div", { class: "ask-words" }, text), h("div", { class: "d-actions" }, go2, back), bad);
    const open = on => { plan.hidden = !on; show.setAttribute("aria-expanded", String(on)); if (on) go2.focus({ preventScroll: true }); else show.focus({ preventScroll: true }); if (on) plan.scrollIntoView({ block: "nearest" }); };
    show.addEventListener("click", () => open(plan.hidden));
    back.addEventListener("click", () => open(false));
    go2.addEventListener("click", async () => {
      go2.disabled = true;
      const res = await post("/api/messages", { requestId: attemptId(key, text), task: c.id, text });
      go2.disabled = false;
      const o = outcome(res);
      if (!o.saved) { bad.replaceChildren(receipt(o)); return; }
      S.attempts.delete(key); keepDrafts();
      (S.asked ||= new Set()).add(key);
      plan.hidden = true; show.hidden = true; told.hidden = false;
      if (o.announce) toast("warn", "留言已保存，但尚未通知 Firstmate", { label: "重新通知", fn: () => announce(o.noteId) });
    });
    return h("div", { class: "ask-help" }, show, told, plan);
  }
  function reconcileBox(c) {
    const out = h("div", { "aria-live": "polite" });
    const btn = h("button", { class: "btn", type: "button" }, icon("i-hourglass"), "请 Firstmate 核实并移除");
    btn.addEventListener("click", async () => {
      const k = "rec:" + c.id;
      btn.disabled = true;
      const res = await post("/api/reconcile", { requestId: attemptId(k, c.id), task: c.id });
      btn.disabled = false;
      const o = outcome(res); out.replaceChildren(receipt(o));
      if (!o.saved) sayFailure(out, null, () => S.attempts.has(k) && !btn.disabled, () => toast("bad", `“${clip(displayTitle(c), 16)}”的核实请求未提交：${o.text}`, { label: "返回查看", fn: () => go(hrefFor(c.key)) }));
      if (o.saved) { S.attempts.delete(k); keepDrafts(); toast(o.cls, "已请 Firstmate 核实", o.announce ? { label: "重新通知", fn: () => announce(o.noteId) } : null); load(true); }
    });
    return h("section", { class: "d-sec", "aria-label": "处理" }, btn, out);
  }
  function receipt(o) {
    return h("div", { class: "receipt " + o.cls, role: o.cls === "bad" ? "alert" : "status" }, icon(o.cls === "ok" ? "i-check" : "i-alert"), h("span", {}, o.text),
      o.announce && o.noteId ? h("button", { class: "rb", type: "button", on: { click: () => announce(o.noteId) } }, "重新通知") : null);
  }
  async function announce(noteId) {
    const res = await post("/api/announce", { noteId });
    if (res.body && res.body.ok) { toast("ok", "已重新通知 Firstmate"); load(true); }
    else toast("bad", "通知仍未发出，请稍后重试", { label: "重试", fn: () => announce(noteId) });
  }

  function intentSection(c, ctx) {
    const intent = ctx && ctx.intent ? String(ctx.intent) : "";
    if (!intent || (c.reason && stripRefs(intent) === stripRefs(c.reason))) return null;
    const p = h("div", { class: "prose clamp" }, intent);
    const sec = h("section", { class: "d-sec", "aria-label": "原始需求" }, h("h3", {}, "原始需求", ctx.sourceTask && ctx.sourceTask !== c.id ? h("span", { class: "dept-pill" }, `来自“${clip(titleForTask(ctx.sourceTask) || ctx.sourceTask, 20)}”`) : null), p);
    if (intent.length > 220 || intent.split("\n").length > 6) sec.append(h("button", { class: "link-btn", type: "button", on: { click: (e) => { p.classList.toggle("clamp"); e.currentTarget.textContent = p.classList.contains("clamp") ? "展开全文" : "收起"; } } }, "展开全文"));
    return sec;
  }
  function progressSection(c) {
    const steps = (c.steps || []).filter(s => s && s.step);
    if (!steps.length && !c.lane) return null;
    const sec = h("section", { class: "d-sec", "aria-label": "进度" }, h("h3", {}, "进度"));
    if (steps.length) sec.append(h("ol", { class: "steps" }, steps.map(s => {
      const st = ["done", "current", "fail"].includes(s.state) ? s.state : "todo";
      const ic = st === "done" ? "i-done" : st === "current" ? "i-progress" : st === "fail" ? "i-alert" : "i-queue";
      let text = dejargon(window.MachWords.served(s.text));
      if (/^\d{4}-\d{2}-\d{2}T/.test(text)) text = fmtFull(text);
      text = text.replace(/^自\s*/, "").replace(/^交付\s*/, "交付 ");
      return h("li", { class: "step " + st }, icon(ic), h("b", {}, STEP[s.step] || dejargon(s.step)), h("span", { class: "st" }, text), h("span", { class: "sr" }, { done: "已完成", current: "进行中", fail: "失败", todo: "未开始" }[st]));
    })));
    if (c.lane) {
      const L = laneInfo(c);
      const t = window.MachAsk.plain(c.lane.text);
      const p = h("p", {}, t.length > 360 ? t.slice(0, 359) + "…" : t);
      const box = h("div", { class: "exec" },
        h("div", { class: "exec-h" }, h("span", { class: "who" }, icon(/codex/i.test(c.lane.engine || "") ? "i-code" : "i-terminal"), c.lane.engine || "执行端"), c.lane.model ? h("span", { class: "model" }, c.lane.model) : null, tag(L.cls === "bad" ? "bad" : "plain", L.icon, L.label)),
        t && window.MachWords.before(L.state, c.lane.state) ? h("div", { class: "at" }, window.MachWords.before(L.state, c.lane.state).replace("：", "")) : null,
        t ? p : null, c.lane.at ? h("div", { class: "at" }, "最近更新 ", timeEl(c.lane.at)) : null);
      if (t.length > 360) box.append(h("button", { class: "link-btn", type: "button", on: { click: (e) => { p.textContent = t; e.currentTarget.remove(); } } }, "展开全文"));
      const open = (c.lane.open || []).filter(o => !o.merged);
      if (open.length && c._list === "progress") box.append(h("div", { class: "at" }, `${open.length} 处待确认：`, open.map(o => firstLine(o.text, 60)).join("；")));
      sec.append(box);
    }
    return sec;
  }
  function eventsSection(c, ctx) {
    const evs = ctx && Array.isArray(ctx.events) ? ctx.events.filter(e => e && e.text) : [];
    if (!evs.length) return null;
    const id = "ev:" + c.key;
    const all = S.showAll.has(id);
    const list = all ? evs : evs.slice(-6);
    const who = (a) => a === "本人" ? ["本人", "me", "我"] : a === "Firstmate" ? ["Firstmate", "sys", "F"] : a === "工人" ? [(c.lane && c.lane.engine) || "执行端", "", "执"] : a === "记录" ? ["记录", "", "记"] : [dejargon(a || "记录"), "", String(a || "记").slice(0, 1)];
    const item = (e) => {
      const [name, cls, ch] = who(e.author), said = window.MachAsk.plain(window.MachWords.served(e.text));
      const t = h("div", { class: "ev-t" + (said.length > 240 ? " clamp" : "") }, said);
      return h("li", { class: "ev" }, h("span", { class: "ev-av " + cls, "aria-hidden": "true" }, ch),
        h("div", {}, h("div", { class: "ev-h" }, h("b", {}, name), e.at ? timeEl(e.at) : null),
          t, said.length > 240 ? h("button", { class: "link-btn", type: "button", on: { click: (ev) => { t.classList.remove("clamp"); ev.currentTarget.remove(); } } }, "展开") : null));
    };
    // with Mach's review on top, the executor's own reports fold; your feedback and Mach's notes stay open
    const foldRaw = !!reviewFor(c, ctx);
    const shown = foldRaw ? list.filter(e => e.author !== "工人") : list;
    const raw = foldRaw ? list.filter(e => e.author === "工人") : [];
    const fk = "evraw:" + c.key;
    const fold = raw.length ? h("details", { class: "tech fold-sec ev-fold", open: S.askOpen.has(fk) || null, on: { toggle: (e) => { if (e.currentTarget.open) S.askOpen.add(fk); else S.askOpen.delete(fk); } } },
      h("summary", {}, icon("i-chev-r"), `执行端原始汇报 ${raw.length} 条`), h("ol", { class: "events" }, raw.map(item))) : null;
    return h("section", { class: "d-sec", "aria-label": "动态" },
      h("h3", {}, "动态", evs.length > 6 ? h("button", { class: "act", type: "button", "data-more": id }, all ? "仅显示最近" : `全部 ${evs.length} 条`) : null),
      shown.length ? h("ol", { class: "events" }, shown.map(item)) : null, fold);
  }
  function resultSection(c, ctx, docs = []) {
    const items = [];
    // the report and Markdown deliverables already read inline above are not listed twice
    const inline = new Set(docs.map(d => d.raw).filter(Boolean));
    const hasReport = (ctx && ctx.reportAvailable) || c.report === true || (typeof c.report === "string" && c.report);
    if (hasReport && !docs.length) items.push(h("button", { class: "res", type: "button", "data-report": c.id },
      icon("i-file"), h("span", { class: "rt" }, h("b", {}, "结果报告"), h("small", {}, "在此展开阅读")), icon("i-chev-r", "go")));
    for (const a of (ctx && ctx.artifacts) || []) {
      const url = String(a.url || "");
      if (!/^\/api\/artifact\?/.test(url) || inline.has(url)) continue;
      const readable = a.disposition === "inline" && /(^|\/)[^/]*\.(md|txt|csv)$/i.test(a.title || url) || /^text\//.test(a.type || "");
      const meta = [a.type ? String(a.type).split(";")[0] : "", a.size ? fmtSize(a.size) : "", a.disposition === "attachment" ? "下载" : ""].filter(Boolean).join(" · ");
      items.push(readable
        ? h("button", { class: "res", type: "button", "data-artifact": url, "data-title": a.title || "交付文件" }, icon("i-file"), h("span", { class: "rt" }, h("b", {}, a.title || "交付文件"), h("small", {}, meta || "在此展开阅读")), icon("i-chev-r", "go"))
        : h("a", { class: "res", href: url }, icon(a.disposition === "attachment" ? "i-download" : "i-file"), h("span", { class: "rt" }, h("b", {}, a.title || "交付文件"), h("small", {}, meta)), icon("i-external", "go")));
    }
    for (const l of (ctx && ctx.links) || []) {
      if (!externalUrl(l.url)) continue;
      let host = ""; try { host = new URL(l.url).host; } catch {}
      items.push(h("a", { class: "res", href: l.url }, icon("i-link"), h("span", { class: "rt" }, h("b", {}, l.title || host), h("small", {}, host)), icon("i-external", "go")));
    }
    if (!items.length) return null;
    const head = docs.length ? "其他文件与链接" : "结果与链接";
    return h("section", { class: "d-sec", "aria-label": head }, h("h3", {}, head), h("div", { class: "res-list" }, items));
  }
  const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : n > 1024 ? Math.round(n / 1024) + " KB" : n + " B");
  function relationSection(c, ctx) {
    const D = S.data; if (!D) return null;
    const rows = [];
    const seen = new Set([c.id]);
    const relRow = (id, kind, ic) => {
      if (!id || seen.has(id)) return; seen.add(id);
      const cc = cardForTask(id);
      const label = cc ? stateWord(cc) : "";
      rows.push(h("li", { class: "rel" }, icon(ic), h("a", { class: "rt", href: hrefForTask(id) }, cc ? displayTitle(cc) : id), h("span", { class: "rk" }, [kind, label].filter(Boolean).join(" · "))));
    };
    if (c._parent) relRow(c._parent, "主任务", "i-parent");
    for (const k of D.kids.get(c.id) || []) { const cc = cardForTask(k); relRow(k, cc && cc._dept === "quality" ? "复核分支" : "分支", "i-branch"); }
    for (const k of c.relatedTaskIds || (ctx && ctx.relatedTaskIds) || []) relRow(k, "关联", "i-link");
    if (ctx && ctx.sourceTask) relRow(ctx.sourceTask, "需求来源", "i-link");
    for (const l of c.linked || []) relRow(l.id, "执行任务", "i-terminal");
    for (const s of D.submissions.filter(x => x.requestId === c.fromDesk || c.id && x.target === c.id).slice(0, 6))
      rows.push(h("li", { class: "rel" }, icon((SUB_KIND[s.kind] || [])[1] || "i-send"), h("a", { class: "rt", href: hrefFor("sub:" + s.noteId) }, "你的" + (s.kind === "new-task" ? "提交" : (SUB_KIND[s.kind] || ["提交"])[0]) + " · " + (s.stand?.text || parseBody(s.body).own.split("\n")[0] || s.title || "")), h("span", { class: "rk" }, [standOf(s)[0], fmtRel(s.at)].join(" · "))));
    if (!rows.length) return null;
    return h("section", { class: "d-sec", "aria-label": "关联任务" }, h("h3", {}, "关联任务与提交"), h("ul", { class: "rel-list" }, rows));
  }
  function techSection(c, ctx) {
    const kv = [["任务编号", c.id], ["原始标题", displayTitle(c) !== c.title ? c.title : null], ["决定键", c.decisionKey], ["归属依据", c._basis || (ctx && ctx.assignmentBasis)], ["类型", c.kind || (c.lane && c.lane.kind)], ["开始日期", c.since], ["主任务", c._parent], ["关联依据", c.parentBasis], ["执行模型", c.lane && c.lane.model], ["状态", ctx && ctx.state]]
      .filter(([, v]) => v);
    if (!kv.length) return null;
    return h("details", { class: "tech" }, h("summary", {}, icon("i-chev-r"), "技术细节"),
      h("dl", { class: "kvs" }, kv.map(([k, v]) => [h("dt", {}, k), h("dd", {}, String(v))])));
  }

  function parseBody(body) {
    const lines = String(body || "").split("\n");
    const get = (label) => { const l = lines.find(x => x.startsWith(label)); return l ? l.slice(label.length).trim() : ""; };
    const block = (label) => {
      const i = lines.findIndex(x => x.startsWith(label)); if (i < 0) return "";
      const rest = []; const first = lines[i].slice(label.length).trim(); if (first) rest.push(first);
      for (const l of lines.slice(i + 1)) { if (/^——/.test(l)) break; rest.push(l); }
      return rest.join("\n").trim();
    };
    // The person's own words run up to the closing line the server adds, whatever they contain.
    const own = /\n本人原话：[ \t]*\n?([\s\S]*)$/.exec(String(body || ""));
    const end = own ? own[1].lastIndexOf("\n\n——") : -1;
    return { engine: get("执行方式："), dept: get("部门："), detail: block("说明："), own: own ? (end < 0 ? own[1] : own[1].slice(0, end)).trim() : "", task: get("事项：") };
  }
  function detailSub(s, fresh, hold) {
    const [kind, ic] = SUB_KIND[s.kind] || [s.kind, "i-send"];
    const [st, cls] = standOf(s), L = landOf(s);
    const b = parseBody(s.body);
    const bound = s.boundTask || (s.links && s.links.task) || null;
    settle($("#d-crumbs"), s.noteId, [h("a", { href: "#/submissions" }, icon("i-send", "sm")), h("a", { href: "#/submissions" }, "提交记录")]);
    settle($("#d-head"), s.noteId, [
      h("div", { class: "d-meta" }, tag(cls, null, st)),
      h("h2", { class: "d-title", id: "d-title" }, s.title || "（无标题）"),
      h("div", { class: "d-meta" }, h("span", { class: "kv" }, icon(ic), kind), h("span", { class: "kv" }, icon("i-clock"), timeEl(s.at)),
        b.engine ? h("span", { class: "kv" }, icon(/codex/i.test(b.engine) ? "i-code" : /claude/i.test(b.engine) ? "i-terminal" : "i-auto"), dejargon(b.engine).replace(/（.*）/, "")) : null,
        b.dept ? h("span", { class: "kv" }, icon("i-ceo"), b.dept) : null),
      s.can || s.off ? h("div", { class: "d-actions" }, markBtn(s)) : null,
      markNote(s),
      s.off || L.step < 0 && !L.lost ? null : landEl({ ...L, when: null, text: "" }, "处理情况")], hold);
    $("#d-compose").replySignature = null;
    settle($("#d-compose"), s.noteId, L.step < 0 && !L.lost && (cls === "warn" || cls === "bad") && s.label ? h("section", { class: "d-sec" }, h("div", { class: "receipt " + cls }, icon("i-alert"), h("span", {}, dejargon(window.MachWords.served(s.label))))) : "");
    const content = s.kind === "new-task" ? b.detail : s.kind === "answer" || s.kind === "message" ? b.own : "";
    const rest = [];
    if (content && content !== "（无）") rest.push(h("section", { class: "d-sec" }, h("h3", {}, s.kind === "answer" ? "你的答复" : s.kind === "message" ? "你的消息" : "说明"), h("div", { class: "prose" }, content)));
    if (s.reply) rest.push(h("section", { class: "d-sec" }, h("h3", {}, "Firstmate 的回复"), h("ol", { class: "events" }, h("li", { class: "ev" }, h("span", { class: "ev-av sys", "aria-hidden": "true" }, "F"), h("div", {}, h("div", { class: "ev-h" }, h("b", {}, "Firstmate"), timeEl(s.reply.at)), h("div", { class: "ev-t" }, dejargon(s.reply.body)))))));
    const relTask = bound || s.target;
    if (relTask) {
      const cc = cardForTask(relTask);
      rest.push(h("section", { class: "d-sec" }, h("h3", {}, bound ? "绑定的任务" : "对应的事项"), h("ul", { class: "rel-list" },
        h("li", { class: "rel" }, icon(bound ? "i-progress" : "i-inbox"), h("a", { class: "rt", href: hrefForTask(relTask) }, cc ? displayTitle(cc) : relTask), h("span", { class: "rk" }, cc ? stateWord(cc) : "")))));
    }
    rest.push(h("details", { class: "tech" }, h("summary", {}, icon("i-chev-r"), "技术细节"),
      h("dl", { class: "kvs" }, [["提交编号", s.noteId], ["请求编号", s.requestId], ["对应事项", s.target], ["决定键", s.decisionKey], ["绑定任务", bound], ["回执状态", s.state && s.label ? `${s.state} · ${dejargon(window.MachWords.served(s.label))}` : ""]].filter(([, v]) => v).map(([k, v]) => [h("dt", {}, k), h("dd", {}, String(v))])),
      h("pre", { class: "raw" }, s.body || "")));
    settle($("#d-rest"), s.noteId, rest, hold);
    if (fresh && window.matchMedia("(max-width: 1180px)").matches) requestAnimationFrame(() => $("#d-body").focus({ preventScroll: true }));
  }

  // ---------------------------------------------------------------- review card + inline deliverable
  // Summary: Firstmate's own review (ctx.review), else the server's labelled report excerpt
  // (ctx.reportSummary), else — only on a server that sends neither field — an excerpt taken here
  // from the already-redacted report. No report → no summary; nothing is ever made up.
  const DOC_TTL = 60000, DOC_RETRY = 10000;
  const isMd = (s) => /\.(md|markdown)$/i.test(String(s || ""));
  const docName = (p) => String(p || "").replace(/\.(md|markdown)$/i, "");
  function deliverables(c, ctx) {
    if (!ctx || typeof ctx !== "object") return [];
    const task = ctx.task || c.id;
    const mds = (Array.isArray(ctx.artifacts) ? ctx.artifacts : [])
      .filter(a => a && /^\/api\/artifact\?/.test(String(a.url || "")) && isMd(a.title) && a.disposition !== "attachment");
    const docs = [];
    // the task's report.md and the "结果报告" are one document: listed once, with the file as its original
    const reportArt = ctx.reportAvailable ? mds.find(a => a.title === "report.md") : null;
    if (ctx.reportAvailable) docs.push({ key: "report", label: "结果报告", title: "结果报告", url: "/api/report?task=" + enc(task), raw: reportArt ? reportArt.url : null, report: true });
    for (const a of mds) if (a !== reportArt) docs.push({ key: "a:" + a.title, label: docName(a.title), title: a.title, url: a.url, raw: a.url });
    const rv = reviewFor(c, ctx);
    const pi = rv && rv.primary ? docs.findIndex(d => d.key === "a:" + rv.primary) : -1;
    if (pi > 0) docs.unshift(docs.splice(pi, 1)[0]);
    if (docs.length) docs[0].primary = true;
    return docs;
  }
  // Fetch one deliverable into S.docs (stale copy stays visible while it refreshes); onDone runs once it settles.
  function loadDoc(d, onDone) {
    const hit = S.docs.get(d.url);
    if (hit && (hit.pending || Date.now() - hit.at < (hit.ok && !hit.failed ? DOC_TTL : DOC_RETRY))) return hit;
    const rec = { pending: true, at: Date.now(), ok: hit ? hit.ok : false, text: hit ? hit.text : "", status: hit ? hit.status : 0, failed: !!(hit && hit.failed) };
    S.docs.set(d.url, rec);
    (async () => {
      const had = rec.ok && !!rec.text; // read before: a failed refresh keeps it and says so
      let failed = false;
      try {
        const r = await getUrl(d.url);
        rec.status = r.status;
        if (!r.ok && r.status !== 404 && had) failed = true;
        else if (!r.ok) { rec.ok = false; rec.text = ""; }
        else if (d.report) {
          const j = await r.json(), expected = new URLSearchParams(d.url.split("?")[1]).get("task");
          rec.ok = typeof j?.text==="string" && (!j.task || j.task===expected);
          rec.text = rec.ok ? j.text : "";
        }
        else if (!/^text\//.test(r.headers.get("content-type") || "")) { rec.ok = false; rec.text = ""; rec.status = 415; }
        else { rec.text = await r.text(); rec.ok = true; }
      } catch { rec.ok = had; failed = had; rec.status = 0; }
      rec.failed = failed; rec.pending = false; rec.at = Date.now();
      if (onDone) onDone();
    })();
    return rec;
  }
  // Same rule as the server's reportExcerpt, used only when the server sends no reportSummary field.
  function reportExcerpt(text, max = 300) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    let start = lines.findIndex(l => /^#{1,6}\s*(?:[\d一二三四五六七八九十]+[.、．]\s*)?.{0,4}(?:TL;?DR|结论|摘要|总结|概要|一句话|Summary|Conclusion|Findings|Bottom line)/i.test(l.trim()));
    start = start >= 0 ? start + 1 : 0;
    const out = [];
    let fence = false;
    for (let i = start; i < lines.length; i++) {
      const l = lines[i].trim();
      if (/^(```|~~~)/.test(l)) { fence = !fence; continue; }
      if (fence) continue;
      if (/^#{1,6}\s/.test(l)) { if (out.length) break; continue; }
      if (!l) { if (out.length) break; continue; }
      if (/^(\|[\s:|-]*\|?|[-*_]{3,}|<!--.*-->)$/.test(l) || /^\|/.test(l)) continue;
      if (!out.length && (/^>/.test(l) || l.replace(/[\s*_`>#-]/g, "").length < 12)) continue; // a lead-in note is not the finding
      out.push(l.replace(/^[-*+]\s+|^\d+[.)]\s+|^>\s?/, "").replace(/\*\*|__|`/g, ""));
      if (out.join(" ").length >= max) break;
    }
    const s = out.join(" ").replace(/\s+/g, " ").trim();
    return s.length > max ? s.slice(0, max) + "…" : s;
  }
  function reviewBlock(c, ctx, docs, rv) {
    if (!ctx || typeof ctx !== "object") return null;
    let kind = null, text = "";
    if (rv) { kind = "human"; text = wording(rv.summary); }
    else if (wording(ctx.reportSummary?.text) && (!ctx.reportSummary.task || ctx.reportSummary.task === c.id)) {
      kind = "auto"; text = wording(ctx.reportSummary.text);
    }
    else if (!("reportSummary" in ctx) && ctx.reportAvailable) {
      const d = docs.find(x => x.report), key = S.detailKey;
      const rec = d && loadDoc(d, () => { if (S.detailKey === key) renderDetail(mayHold()); });
      if (rec && rec.ok) { text = reportExcerpt(rec.text); if (text) kind = "auto"; }
      else if (!rec || rec.pending) kind = "loading";
    }
    if (!kind) return null;
    const decision = c._list === "mine" && wording(rv?.decision);
    const human = kind === "human";
    const label = human ? "Firstmate 整理" : "报告摘要";
    const seen = new Set([decision, text]);
    const facts = [];
    if (human && c._list === "mine") {
      for (const [key, name] of [["recommendation", "建议"], ["rationale", "理由"], ["impact", "影响"], ["evidence", "依据"]]) {
        const value = wording(rv[key]);
        if (!value || seen.has(value)) continue;
        seen.add(value);
        facts.push(h("div", {}, h("dt", {}, name), h("dd", {}, value)));
      }
    }
    // An excerpt nobody has checked stays short, so that the answer is not pushed out of sight.
    const spot = "rv:" + c.key, long = !human && text.length > 130;
    const sum = h("p", { class: "rv-sum" + (long && !S.askOpen.has(spot) ? " clamp" : "") }, text);
    const more = long ? h("button", { class: "link-btn", type: "button", "aria-expanded": String(S.askOpen.has(spot)), on: { click: e => {
      const on = !S.askOpen.has(spot);
      if (on) S.askOpen.add(spot); else S.askOpen.delete(spot);
      sum.classList.toggle("clamp", !on); e.currentTarget.textContent = on ? "收起" : "展开"; e.currentTarget.setAttribute("aria-expanded", String(on));
    } } }, S.askOpen.has(spot) ? "收起" : "展开") : null;
    return h("section", { class: "rv " + kind, "aria-label": label },
      decision ? h("div", { class: "rv-dec" }, h("div", { class: "rv-dec-h" }, icon(ACTIONS[c._action].icon, "sm"),
        c._action === "supply" ? "待补充" : c._action === "approve" ? "待审批" : "待决定"), h("p", {}, decision)) : null,
      h("div", { class: "rv-h" },
        h("span", { class: "rv-badge" }, icon(human ? "i-edit" : "i-file", "sm"), label),
        !human ? h("span", { class: "rv-by" }, "自动摘自任务报告，未经审核") : null),
      kind === "loading" ? h("div", { class: "skel line" }) : text !== decision ? [sum, more] : null,
      facts.length ? h("dl", { class: "rv-facts" }, facts) : null);
  }
  function docSection(c, docs) {
    if (!docs.length) return null;
    const key = S.detailKey, owner = canReply(c)?askIdentity(c):c.id;
    const rerender = () => { if (S.detailKey === key) renderDetail(mayHold()); };
    let d = docs.find(x => x.key === S.docSel.get(owner)) || docs[0];
    let rec = loadDoc(d, rerender);
    // a named main document that cannot be read falls back to the default report
    if (d.primary && !d.report && !rec.pending && !rec.ok && !S.docSel.has(owner)) {
      const rep = docs.find(x => x.report);
      if (rep) { d = rep; rec = loadDoc(d, rerender); }
    }
    const pick = (k) => {
      const body=$("#d-body");
      if(body.classList.contains("compare-read")){
        rememberSource();
        body.switchFile=true;
      }
      S.docSel.set(owner,k);
      renderDetail();
      const t = $(`#d-doc [data-doc="${cssEsc(k)}"]`) || $("#d-doc .doc-pick");
      if (t) t.focus({ preventScroll: true });
    };
    let tabs = null;
    if (docs.length > 1) {
      const CHIPS = 4;
      const chips = docs.slice(0, CHIPS), more = docs.slice(CHIPS);
      tabs = h("div", { class: "doc-tabs", role: "tablist", "aria-label": "切换交付文件" },
        chips.map(x => h("button", { class: "doc-tab", type: "button", role: "tab", "aria-selected": String(x === d), "data-doc": x.key, title: x.title,
          on: { click: () => pick(x.key) } }, x.label, x.primary && !x.named ? h("span", { class: "doc-main" }, "主") : null)),
        more.length ? h("select", { class: "doc-pick" + (more.includes(d) ? " on" : ""), "aria-label": `其他 ${more.length} 个交付文件`,
          on: { change: (e) => { if (e.target.value) pick(e.target.value); } } },
          h("option", { value: "" }, `其他 ${more.length} 个文件`), more.map(x => h("option", { value: x.key, selected: x === d }, x.title))) : null);
    }
    const text = rec.text || "";
    let body;
    if (text && (rec.ok || rec.pending)) body = mdRender(text);
    else if (rec.pending) body = h("div", { class: "loading" }, h("div", { class: "skel" }), h("div", { class: "skel" }));
    else body = emptyEl("i-alert", rec.status === 404 ? (d.report ? "报告暂时无法读取" : "文件已不存在") : rec.status === 415 ? "该文件不支持预览" : "读取失败",
      d.raw ? "可尝试打开原件" : "稍后自动重试");
    const okText = !!text && (rec.ok || rec.pending);
    const long = okText && (text.length > 2400 || text.split("\n").length > 60);
    const openKey = JSON.stringify([owner,d.key]);
    const open = long && S.docOpen.has(openKey);
    const sec = h("section", { class: "d-sec doc", id: "d-doc", "aria-label": "交付物" });
    sec.sourceKey=d.url;
    sec.docKey=d.key;
    sec.recordCount=docs.length;
    sec.classList.toggle("full",!!open);
    const toggle = () => {
      if (S.docOpen.has(openKey)) S.docOpen.delete(openKey); else S.docOpen.add(openKey);
      renderDetail();
      const s = $("#d-doc"), b = $("#d-body");
      if (s && b && !S.docOpen.has(openKey) && s.getBoundingClientRect().top < b.getBoundingClientRect().top) s.scrollIntoView({ block: "start" });
      const f = $("#d-doc .doc-toggle"); if (f) f.focus({ preventScroll: true });
    };
    const chars = text.replace(/\s+/g, "").length;
    append(sec, [
      h("h3", {}, docs.some(x => x.named) ? "资料" : "交付物", docs.length > 1 ? h("span", { class: "doc-n" }, `${docs.length} 份`) : null,
        h("span", { class: "doc-acts" },
          okText ? h("button", { class: "act", type: "button", title: "全屏阅读", on: { click: () => openReader(d.title, async () => ({ ok: true, text, md: true, note: d.report ? "结果报告" : d.title })) } }, "全屏") : null,
          d.raw ? h("a", { class: "act", href: d.raw, title: "在新标签页打开原件" }, "原件", icon("i-external", "sm")) : null)),
      tabs,
      d.named && d.from ? h("div", { class: "doc-name" }, icon("i-link", "sm"), "问题中引用，" + (titleForTask(d.from) && titleForTask(d.from) !== d.title ? "出自“" + clip(titleForTask(d.from), 28) + "”" : "由另一项任务交付"))
        : docs.length === 1 && !d.report ? h("div", { class: "doc-name" }, icon("i-file", "sm"), d.title) : null,
      okText && rec.failed ? h("p", { class: "doc-stale", role: "status" }, "更新失败，当前显示此前内容，将自动重试") : null,
      h("div", { class: "doc-body" + (long && !open ? " clip" : ""), role: tabs ? "tabpanel" : null }, body),
      long ? (open
        ? h("div", { class: "doc-foot open" },
          h("button", { class: "btn doc-toggle", type: "button", on: { click: toggle } }, icon("i-chev-u"), "收起"),
          h("button", { class: "btn", type: "button", on: { click: () => { const b = $("#d-body"); if (b) { b.scrollTop = 0; b.focus({ preventScroll: true }); } } } }, icon("i-chev-u"), "返回顶部"))
        : h("div", { class: "doc-foot" },
          h("button", { class: "btn doc-toggle", type: "button", on: { click: toggle } }, icon("i-chev-d"), "展开全文", h("small", {}, `约 ${chars > 9999 ? (chars / 10000).toFixed(1) + " 万" : chars} 字`))))
        : null,
    ]);
    return sec;
  }

  // ---------------------------------------------------------------- reader (report / text artifact)
  async function openReader(title, loader) {
    const m = $("#reader");
    // The text itself holds the focus, so Space, the arrows and Page Down scroll it.
    const body = h("div", { class: "dialog-b", tabindex: "0", role: "region", "aria-labelledby": "reader-title" }, h("div", { class: "loading" }, h("div", { class: "skel" }), h("div", { class: "skel" })));
    const sub = h("span", { class: "crumbs" });
    fill(m, h("div", { class: "dialog" },
      h("div", { class: "dialog-h" }, h("div", { class: "crumbs" }, icon("i-file", "sm"), h("h2", { id: "reader-title" }, title), sub),
        h("button", { class: "icon-btn", type: "button", "data-act": "close-modal", "aria-label": "关闭 (Esc)" }, icon("i-x"))), body));
    openModal(m, body);
    const r = await loader();
    if (!r.ok) { body.replaceChildren(emptyEl("i-alert", "暂时无法打开", r.error || "")); return; }
    if (r.note) sub.textContent = r.note;
    body.replaceChildren(r.md ? mdRender(r.text) : h("pre", { class: "raw" }, r.text));
  }
  async function readReport(task) {
    const c = cardForTask(task);
    openReader(c ? displayTitle(c) : "结果报告", async () => {
      try {
        const r = await getUrl("/api/report?task=" + enc(task));
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return { ok: false, error: r.status === 404 ? "报告尚未生成" : "读取失败，请稍后重试" };
        if (typeof j?.text!=="string" || j.task && j.task!==task) return { ok:false,error:"报告与当前任务不符，未显示正文" };
        return { ok: true, text: String(j.text || ""), md: true, note: "结果报告" };
      } catch { return { ok: false, error: "无法连接 Mach 本机服务" }; }
    });
  }
  // The document behind a handover or another task, in the same reader.
  function openFile(task, file, title) {
    const report = file === "report.md", url = report ? "/api/report?task=" + enc(task) : `/api/artifact?task=${enc(task)}&file=${enc(file)}`;
    openReader(title, async () => {
      try {
        const r = await getUrl(url);
        if (!r.ok) return { ok: false, error: r.status === 404 ? "未找到该文件" : "读取失败，请稍后重试" };
        return { ok: true, text: report ? String((await r.json()).text || "") : await r.text(), md: true, note: titleForTask(task) || "" };
      } catch { return { ok: false, error: "无法连接 Mach 本机服务" }; }
    });
  }
  async function readArtifact(url, title) {
    openReader(title, async () => {
      try {
        const r = await getUrl(url);
        if (!r.ok) return { ok: false, error: "文件暂时无法打开" };
        const type = r.headers.get("content-type") || "";
        if (!/^text\//.test(type)) return { ok: false, error: "该文件不支持预览" };
        const text = await r.text();
        return { ok: true, text, md: /\.md($|&)/i.test(url) || /markdown/.test(type) };
      } catch { return { ok: false, error: "无法连接 Mach 本机服务" }; }
    });
  }
  // Minimal markdown → DOM. Only text nodes are created from the source.
  function mdRender(src) {
    const root = h("div", { class: "md" });
    const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n");
    let i = 0, para = [];
    const flush = () => { if (para.length) { root.append(h("p", {}, inline(para.join(" ")))); para = []; } };
    while (i < lines.length) {
      const l = lines[i];
      if (/^```/.test(l)) { flush(); const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; root.append(h("pre", {}, buf.join("\n"))); continue; }
      const hm = /^(#{1,6})\s+(.*)$/.exec(l);
      if (hm) { flush(); root.append(h("h" + Math.min(hm[1].length, 4), {}, inline(hm[2].replace(/\s+#+\s*$/, "")))); i++; continue; }
      if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(l)) { flush(); root.append(h("hr")); i++; continue; }
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
        flush();
        const cells = (s) => s.trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim());
        const head = cells(l); i += 2;
        const body = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(cells(lines[i++]));
        root.append(h("table", {}, h("thead", {}, h("tr", {}, head.map(c => h("th", {}, inline(c))))), h("tbody", {}, body.map(r => h("tr", {}, r.map(c => h("td", {}, inline(c))))))));
        continue;
      }
      if (/^\s*>/.test(l)) { flush(); const buf = []; while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, "")); root.append(h("blockquote", {}, inline(buf.join(" ")))); continue; }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
        flush();
        const ordered = /^\s*\d+[.)]/.test(l);
        const list = h(ordered ? "ol" : "ul");
        while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) {
          let item = lines[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, "");
          while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) item += " " + lines[i++].trim();
          list.append(h("li", {}, inline(item.replace(/^\[ \]\s*/, "☐ ").replace(/^\[x\]\s*/i, "☑ "))));
        }
        root.append(list); continue;
      }
      if (!l.trim()) { flush(); i++; continue; }
      para.push(l.trim()); i++;
    }
    flush();
    return root;
  }
  function inline(text) {
    const out = [];
    // images are never loaded: they become a plain link the person can choose to open
    const re = /(\*\*[^*]+\*\*|`[^`]+`|!\[[^\]]*\]\([^)\s]+\)|\[[^\]]+\]\([^)\s]+\))/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index));
      const t = m[0];
      if (t.startsWith("**")) out.push(h("strong", {}, t.slice(2, -2)));
      else if (t.startsWith("`")) out.push(h("code", {}, t.slice(1, -1)));
      else if (t.startsWith("!")) { const im = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(t); const label = `［图片：${(im && im[1]) || "未命名"}］`; out.push(im && externalUrl(im[2]) ? h("a", { href: im[2], class: "md-a" }, label) : label); }
      else { const lm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t); out.push(lm && externalUrl(lm[2]) ? h("a", { href: lm[2], class: "md-a" }, lm[1]) : (lm ? lm[1] : t)); }
      last = m.index + t.length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  // ---------------------------------------------------------------- compose (new task)
  const taskOf = (d) => ({ title: d.title.replace(/\s+/g, " ").trim(), detail: d.detail.trim(), engine: d.engine, department: d.dept });
  const taskPrint = (p) => JSON.stringify([p.title, p.detail, p.engine, p.department]);
  // An edited copy of the same task, or another task written in the same form? The same if at least half of
  // the shorter title (or description) is still there, counted from both ends.
  const near = (a, b) => {
    const n = Math.min(a.length, b.length); let i = 0, j = 0;
    while (i < n && a[i] === b[i]) i++;
    while (j < n - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    return n > 0 && (i + j) * 2 >= n;
  };
  const sameTask = (a, b) => near(a.title, b.title) || near(a.detail, b.detail);
  function openCompose(deptPreset, words) {
    const m = $("#compose");
    const d = S.composeDraft || { title: "", detail: "", engine: "auto", dept: deptPreset || "auto" };
    if (words && !d.title.trim() && !d.detail.trim()) Object.assign(d, words); // never over something already written
    if (deptPreset && (!S.composeDraft || (!d.title.trim() && !d.detail.trim()))) d.dept = deptPreset; // an empty draft follows the department it was opened from
    S.composeDraft = d;
    const title = h("input", { class: "c-title", maxlength: 80, placeholder: "任务名称", "aria-label": "任务名称", autocomplete: "off" });
    const detail = h("textarea", { class: "c-detail", maxlength: 4000, rows: 6, placeholder: "补充背景、范围、交付物和截止时间（可选）。请勿粘贴密码或密钥。", "aria-label": "说明" });
    title.value = d.title; detail.value = d.detail;
    const titleErr = h("div", { class: "c-title-err", id: "c-title-err", "aria-live": "polite" }); // the title rule's message sits under the title and leaves once it is met
    title.setAttribute("aria-describedby", "c-title-err");
    title.addEventListener("input", () => { d.title = title.value; keepDrafts(); if (titleErr.firstChild && title.value.replace(/\s+/g, " ").trim().length >= 2) { titleErr.replaceChildren(); title.removeAttribute("aria-invalid"); } });
    detail.addEventListener("input", () => { d.detail = detail.value; keepDrafts(); });
    if (!d.engineTouched && DEPT[d.dept]) d.engine = DEPT[d.dept].engine || "auto";
    const radio = (name, val, label, ic, small) => h("label", {}, h("input", { type: "radio", name, value: val, checked: d[name === "c-engine" ? "engine" : "dept"] === val ? true : null, on: { change: () => {
      if (name === "c-engine") { d.engine = val; d.engineTouched = true; keepDrafts(); return; }
      d.dept = val;
      if (!d.engineTouched) { // a department's default executor applies until the person picks one
        d.engine = (DEPT[val] && DEPT[val].engine) || "auto";
        const el = m.querySelector(`input[name="c-engine"][value="${d.engine}"]`); if (el) el.checked = true;
      }
      keepDrafts();
    } } }),
      h("span", {}, ic ? icon(ic) : null, label, small ? h("small", {}, small) : null));
    const out = h("div", { "aria-live": "polite" });
    const fm = S.data && S.data.firstmate;
    const btn = h("button", { class: "btn dark", type: "button" }, "创建任务", h("kbd", {}, "⌘↵"));
    const submit = async () => {
      if (btn.disabled) return;
      const payload = taskOf(d);
      if (payload.title.length < 2) { titleErr.replaceChildren(receipt({ cls: "bad", text: "任务名称至少 2 个字" })); title.setAttribute("aria-invalid", "true"); title.focus(); return; }
      payload.requestId = attemptId("task", taskPrint(payload));
      const turn = d.turn = (d.turn || 0) + 1;
      btn.disabled = true; btn.firstChild.textContent = "提交中…";
      const res = await post("/api/tasks", payload);
      btn.disabled = false; btn.firstChild.textContent = "创建任务";
      const o = outcome(res);
      // The copy of this same task that failed before: only the newest one may still be sent.
      const failed = d.failed !== payload.requestId && S.unsent.get(d.failed), older = failed && sameTask(failed, payload) ? failed : null;
      if (o.saved) {
        if (S.attempts.get("task")?.requestId === payload.requestId) S.attempts.delete("task");
        S.unsent.delete(payload.requestId);
        if (older) S.unsent.delete(older.requestId);
        d.failed = null; d.savedTurn = turn;
        const edited = S.composeDraft === d && !sameFields(taskOf(d), payload, ["title", "detail"]);
        if (edited) out.replaceChildren(receipt({ cls: "ok", text: "已按提交时的内容创建。后续修改仍保留在此，再次提交将另建任务" }));
        else if (S.composeDraft === d) { S.composeDraft = null; closeModal(m); }
        keepDrafts();
        if (older) toast("ok", `未送达的旧稿“${clip(older.title, 16)}”已由本次提交取代`, { label: "恢复旧稿", fn: () => { S.unsent.set(older.requestId, older); keepDrafts(); renderAll(); } });
        toast(o.cls, o.announce ? "任务已保存，但通知未发出" : o.text === "已提交，Mach 已收到" ? "任务已提交，等待接单" : o.text, o.announce ? { label: "重新通知", fn: () => announce(o.noteId) } : { label: "查看", fn: () => go("#/submissions/" + enc("sub:" + o.noteId)) });
        load(true);
      } else {
        if (!(turn < d.savedTurn)) { // a late failure of a copy that has been sent since is no news
          if (older) S.unsent.delete(older.requestId);
          S.unsent.set(payload.requestId, payload); d.failed = payload.requestId;
          keepDrafts();
        }
        out.replaceChildren(receipt(o));
        sayFailure(out, m, () => S.unsent.has(payload.requestId) && !btn.disabled, () => toast("bad", `新任务“${clip(payload.title, 16)}”未送达：${o.text}`, { label: "重试", fn: () => retryUnsent(payload.requestId) }));
        if (S.route.view === "submissions") renderList();
      }
    };
    btn.addEventListener("click", submit);
    m.onkeydown = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } };
    const deptChoices = [radio("c-dept", "auto", "自动分配", "i-auto"), ...activeDepts().map(x => radio("c-dept", x.id, x.full, x.icon))];
    fill(m, h("div", { class: "dialog" },
      h("div", { class: "dialog-h" }, h("div", { class: "crumbs" }, icon("i-plus", "sm"), h("h2", { id: "compose-title" }, "新建任务")),
        h("button", { class: "icon-btn", type: "button", "data-act": "close-modal", "aria-label": "关闭 (Esc)" }, icon("i-x"))),
      h("div", { class: "dialog-b" }, title, titleErr, detail,
        h("div", { class: "c-opts" },
          h("div", { role: "radiogroup", "aria-labelledby": "c-dept-l" }, h("div", { class: "c-label", id: "c-dept-l" }, "归属部门"), h("div", { class: "choice" }, deptChoices)),
          h("div", { role: "radiogroup", "aria-labelledby": "c-eng-l" }, h("div", { class: "c-label", id: "c-eng-l" }, "执行方式"), h("div", { class: "choice" },
            radio("c-engine", "auto", "自动", "i-auto", "按任务选择"), radio("c-engine", "claude", "Claude Code", "i-terminal"), radio("c-engine", "codex", "Codex", "i-code")))),
        out),
      h("div", { class: "dialog-f" },
        fm && !fm.canReceive ? h("span", { class: "hint c-note" }, icon("i-clock", "sm"), "Firstmate 暂未在线，任务将排队") : S.data && S.data.degraded.includes("ready") ? h("span", { class: "hint c-note" }, icon("i-alert", "sm"), "暂时无法确认 Firstmate 是否在线") : h("span", { class: "hint" }, "提交后由 Firstmate 按部门派工"),
        h("button", { class: "btn", type: "button", "data-act": "close-modal" }, "取消"), btn)));
    openModal(m, title);
  }

  // ---------------------------------------------------------------- modal plumbing
  function openModal(m, focusEl) {
    S.lastFocus = document.activeElement;
    m.hidden = false;
    requestAnimationFrame(() => (focusEl || m.querySelector("button, input, textarea, a[href]")).focus());
  }
  function keyLink(k) { return $(`#view [data-key="${cssEsc(k)}"]:not([data-entry]) a[href]`); }
  function closeModal(m, force) {
    if (!m || m.hidden) return;
    if (!force && typeof m._beforeClose === "function" && !m._beforeClose()) return;
    m._beforeClose = null;
    m.hidden = true;
    if (m.id === "compose" && /[?&]new=1|^#\/?new$/.test(location.hash)) history.replaceState(history.state, "", location.hash.replace(/[?&]new=1/, "").replace(/^#\/?new$/, "#/inbox"));
    const lf = S.lastFocus;
    if (lf && document.contains(lf) && shown(lf)) lf.focus();
    else (shown($("#menu-btn")) ? $("#menu-btn") : $("#title")).focus({ preventScroll: true });
  }
  // Is a message written into this element one that the reader can see now? `layer` is the window it sits in.
  const inSight = (el, layer) => el.isConnected && shown(el) && !chatOpen() && (openModalEl() || null) === (layer || null);
  // A failure is written beside the form. If nobody can see it there, or it goes out of sight before it can
  // have been read, it is said as a notice instead, as long as it is still true.
  function sayFailure(el, layer, still, say) {
    if (!el || !inSight(el, layer)) { if (still()) say(); return; }
    const mine = el.firstChild, until = Date.now() + 4000;
    const watch = setInterval(() => {
      const replaced = el.isConnected && el.firstChild && el.firstChild !== mine;
      if (!replaced && still() && Date.now() < until && inSight(el, layer)) return;
      clearInterval(watch);
      if (!replaced && still() && !inSight(el, layer)) say();
    }, 200);
  }
  function openModalEl() { return ["#orgedit", "#compose", "#reader", "#keys"].map(s => $(s)).find(m => m && !m.hidden) || null; }
  function trapFocus(e, m) {
    const f = [...m.querySelectorAll("button:not([disabled]), input, textarea, a[href], [tabindex]:not([tabindex='-1'])")].filter(x => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function openKeys() {
    const m = $("#keys");
    const k = (keys, label) => [h("span", {}, label), h("span", {}, keys.map(x => h("kbd", {}, x)))];
    fill(m, h("div", { class: "dialog" },
      h("div", { class: "dialog-h" }, h("div", { class: "crumbs" }, icon("i-keyboard", "sm"), h("h2", { id: "keys-title" }, "键盘快捷键")),
        h("button", { class: "icon-btn", type: "button", "data-act": "close-modal", "aria-label": "关闭 (Esc)" }, icon("i-x"))),
      h("div", { class: "dialog-b" }, h("div", { class: "keys-list" },
        k(["J", "K"], "下一件 / 上一件"), k(["↓", "↑"], "切换列表条目，或滚动详情"), k(["↵"], "打开详情"), k(["Esc"], "关闭详情或弹窗"), k(["/"], "搜索"), k(["C"], "新建任务"), k(["R"], "刷新"),
        k(["1", "4"], "选择对应选项"), k(["G", "I"], "待我处理"), k(["G", "P"], "进行中"), k(["G", "D"], "已完成"), k(["G", "S"], "提交记录"), k(["⌘", "↵"], "提交答复或任务")))));
    openModal(m);
  }

  // ---------------------------------------------------------------- toasts
  function toast(cls, text, action) {
    const box = $("#toasts");
    const t = h("div", { class: "toast " + cls }, icon(cls === "ok" ? "i-check" : "i-alert"), h("span", {}, text),
      action ? h("button", { type: "button", on: { click: () => { action.fn(); t.remove(); } } }, action.label) : null);
    box.append(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => t.remove(), action ? 9000 : 4500);
  }

  // ---------------------------------------------------------------- routing glue
  function onRoute(initial) {
    const prev = S.route;
    if (S.closing) { // back on the entry the detail was opened from: show the list as it is now
      const want = S.closing; S.closing = null;
      if (location.hash !== want && pathOf(location.hash) === pathOf(want)) history.replaceState(history.state, "", want);
    }
    const r = parseHash();
    if (history.state === null) { // a new entry: note how many steps back its list is
      S.back = initial === true || !r.key || basePath(prev) !== basePath(r) ? 0 : !prev.key ? 1 : S.back && S.back + 1;
      try { history.replaceState({ back: S.back }, ""); } catch {}
    } else S.back = r.key && history.state.back || 0;
    if(prev.key && prev.key!==r.key)rememberSource(true);
    if (prev.key !== r.key || r.view !== "office") $("#app").classList.remove("office-browse");
    // The right fold belongs to this history entry only. Another task opens for reading.
    if (initial !== true) S.detailFolded = history.state?.detailFolded === true && history.state.key === r.key;
    if (prev.key !== r.key) S.resumeDetail = 0;
    if (S.sent && r.key !== S.sent.key) S.sent.left = true;
    if (prev.view !== r.view || prev.dept !== r.dept) sweepNews(true);
    S.route = { view: r.view, dept: r.dept, key: r.key };
    S.q = r.q; S.f = r.f; S.mode = r.mode; S.wd = r.wd; S.tlr = r.tlr;
    const projection = new URLSearchParams(location.hash.split("?")[1]).get("view");
    S.officeView = r.view === "office" && ["room", "flow"].includes(projection) ? projection : null;
    const q = $("#q"); if (document.activeElement !== q) q.value = S.q;
    if (prev.view !== r.view) S.shut = null;
    if (prev.view !== r.view || prev.dept !== r.dept) closeSide($("#title"));
    S.replyKey = !history.state?.lk && /[?&]reply=1(?:&|$)/.test(location.hash) ? r.key : null;
    renderAll();
    // Back and every other way to another address closes the layer that was open on the last one.
    // Nothing written in it is lost: new tasks and changes to the organisation are kept as drafts.
    if (initial !== true) {
      const layer = openModalEl(), org = layer === $("#orgedit") && S.orgDraft;
      closeModal(layer, true);
      if (org) toast("warn", "组织修改未保存，内容已保留", { label: "继续编辑", fn: openOrgEditor });
    }
    if (r.compose) openCompose(r.view === "dept" ? r.dept : r.wd);
    if (r.chat && r.key) chatFromKey(r.key);
    if (!r.key && prev.key) { // closing the detail returns focus to the row it came from
      const el = keyLink(prev.key);
      if (el && !document.activeElement?.closest("#view [data-key]")) el.focus({ preventScroll: true });
    }
  }
  const pathOf = (hash) => { const p = hash.split("?")[0]; return p === "" || p === "#" || p === "#/" ? "#/inbox" : p; };
  // Closing goes back to the entry the detail was opened from, so the browser's Back does not reopen what
  // was just closed. A detail opened from its own address has no such entry: the list takes its place.
  function stepsToList() {
    const nav = window.navigation, here = S.back && nav?.currentEntry;
    if (!here) return S.back;
    const e = nav.entries()[here.index - S.back]; // where the browser can tell, make sure it is that list
    return e && (e.url === null || pathOf(new URL(e.url).hash) === basePath()) ? S.back : 0;
  }
  function closeDetail() {
    if (S.closing) return;
    S.shut = S.route.view;
    const list = hrefFor(null), n = stepsToList();
    if (!n) return go(list, true);
    S.closing = list;
    history.go(-n);
    setTimeout(() => { if (S.closing === list) { S.closing = null; go(list, true); } }, 800);
  }
  function move(delta) {
    const keys = S.visible.filter(k => !k.startsWith("unsent:"));
    if (!keys.length) return;
    const cur = S.route.key || (document.activeElement && document.activeElement.closest && document.activeElement.closest("#view [data-key]") && document.activeElement.closest("[data-key]").dataset.key);
    let i = keys.indexOf(cur);
    i = i < 0 ? (delta > 0 ? 0 : keys.length - 1) : Math.max(0, Math.min(keys.length - 1, i + delta));
    if (S.route.key) go(hrefFor(keys[i]), true);
    const el = keyLink(keys[i]);
    if (el) { el.focus({ preventScroll: true }); el.closest("[data-key]").scrollIntoView({ block: "nearest", inline: "nearest" }); }
  }
  function openSide() { $("#side").classList.add("open"); $("#scrim").hidden = false; $("#menu-btn").setAttribute("aria-expanded", "true"); requestAnimationFrame(() => $("#side .nav-item").focus()); }
  // Closing the narrow drawer never leaves focus on an item that slid off screen: it moves to the page title
  // after a page change, else to the menu button.
  function closeSide(focusTo) {
    if (!$("#side").classList.contains("open")) return;
    const inside = $("#side").contains(document.activeElement);
    $("#side").classList.remove("open"); $("#scrim").hidden = true; $("#menu-btn").setAttribute("aria-expanded", "false");
    if (inside) (focusTo instanceof HTMLElement ? focusTo : $("#menu-btn")).focus({ preventScroll: true });
  }
  function shown(el) { if (!el || !el.getClientRects().length) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.right > 0 && r.left < innerWidth; }
  function togglePop(show) {
    const pop = $("#me-pop"), me = $("#me");
    const on = show === undefined ? pop.hidden : show;
    pop.hidden = !on; me.setAttribute("aria-expanded", String(on));
    if (on) { renderPop(); requestAnimationFrame(() => { const b = pop.querySelector("button"); if (b) b.focus(); }); }
  }

  // ---------------------------------------------------------------- events
  function wire() {
    window.addEventListener("hashchange", onRoute);
    // The answer to a message whose conversation layer is closed by now (chat.js)
    window.addEventListener("machchat:result", e => {
      const { task, saved, announced, noteId } = e.detail || {};
      if (!task) return;
      const name = clip(titleForTask(task) || task, 18);
      const show = () => { const href = hrefForTask(task); go(href + (href.includes("?") ? "&" : "?") + "chat=1"); };
      if (saved && announced) toast("ok", `发给“${name}”的消息已送达`, { label: "查看", fn: show });
      else if (saved) toast("warn", `发给“${name}”的消息已保存，但通知未发出`, { label: "重新通知", fn: () => announce(noteId) });
      else toast("bad", `发给“${name}”的消息未送达，原文保留在对话中`, { label: "打开对话", fn: show });
    });
    document.addEventListener("click", e => { S.opening = e.target.closest("#view [data-key]"); }, true);
    $("#toggle-side").addEventListener("click", () => togglePanel(true));
    $("#toggle-detail").addEventListener("click", () => togglePanel(false));
    $("#office-reader").addEventListener("click", () => {
      $("#app").classList.remove("office-browse");
      $("#detail .office-list-link")?.focus({preventScroll:true});
    });
    // The selected row may already be the exact URL, so there is no hashchange.
    $("#view").addEventListener("click", e => {
      const link = e.target.closest("a[href]");
      if (link && !e.defaultPrevented && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey &&
          S.route.view === "office" && link.hash === location.hash) $("#app").classList.remove("office-browse");
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ||
          !link || !S.route.key || link.hash !== location.hash || (!desktop.matches && S.route.view!=="office")) return;
      e.preventDefault();
      if (S.detailFolded) togglePanel(false);
      if (/[?&]reply=1(?:&|$)/.test(link.hash)) {
        if (link.closest(".mx")) $("#d-compose textarea")?.dispatchEvent(new Event("visual-question"));
        jumpToReply();
      }
    });
    $("#refresh").addEventListener("click", () => load(true));
    $("#new-btn").addEventListener("click", () => openCompose(S.route.view === "dept" ? S.route.dept : null));
    $("#new-btn-2").addEventListener("click", () => openCompose(S.route.view === "dept" ? S.route.dept : null));
    $("#menu-btn").addEventListener("click", openSide);
    $("#side-close").addEventListener("click", closeSide);
    $("#scrim").addEventListener("click", closeSide);
    $("#me").addEventListener("click", () => togglePop());
    let qt = null;
    $("#q").addEventListener("input", (e) => {
      S.q = e.target.value.trim().slice(0, 120);
      clearTimeout(qt);
      qt = setTimeout(() => history.replaceState(history.state, "", hrefFor(S.route.key)), 250);
      renderList();
    });
    $("#q").addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); if (e.target.value) { e.target.value = ""; S.q = ""; history.replaceState({ back: S.back }, "", hrefFor(S.route.key)); renderList(); } else e.target.blur(); }
      if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); const el = $("#view .row-link"); if (el) el.focus(); }
    });
    $("#q").addEventListener("blur", () => { if (window.matchMedia("(max-width: 760px)").matches && !$("#q").value) $(".search").classList.remove("open"); });
    $(".search").addEventListener("click", () => { if (window.matchMedia("(max-width: 760px)").matches) { $(".search").classList.add("open"); $("#q").focus(); } });

    // remember list scroll per list (memory + history state so reload/back restores it)
    let st = null;
    $("#app").addEventListener("scroll", e => {
      if (!e.target.matches("#content, .iso-panel, #d-body")) return;
      if (e.target.id === "d-body") { S.resumeDetail = 0; saveLine(e.target); }
      if (e.target.id === "content" && !e.target.scrollTop) $("#view").style.minHeight = "";
      if (st) return;
      st = requestAnimationFrame(() => { st = null; rememberList(); });
    }, { passive: true, capture: true });

    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-act],[data-filter],[data-fold],[data-more],[data-report],[data-artifact],[data-retry],[data-drop],[data-org],[data-tlr],[data-mark],[data-remind]");
      if (!$("#me-pop").hidden && !e.target.closest("#me-pop") && !e.target.closest("#me")) togglePop(false);
      if (!t) return;
      if (t.dataset.tlr) { S.tlr = t.dataset.tlr; history.replaceState({ back: S.back }, "", hrefFor(S.route.key)); renderList(); const b = $(`[data-tlr="${cssEsc(S.tlr)}"]`); if (b) b.focus(); return; }
      if (t.dataset.org) { const id = t.dataset.org; if (S.orgClosed.has(id)) S.orgClosed.delete(id); else S.orgClosed.add(id); renderSide(); const b = $(`#org [data-org="${cssEsc(id)}"]`); if (b) b.focus(); return; }
      if (t.dataset.filter) { S.f = t.dataset.filter; history.replaceState({ back: S.back }, "", hrefFor(S.route.key)); renderList(); return; }
      if (t.dataset.fold) { const id = t.dataset.fold; if (S.folds.has(id)) S.folds.delete(id); else S.folds.add(id); renderList(t); return; }
      if (t.dataset.more) { const id = t.dataset.more; if (S.showAll.has(id)) S.showAll.delete(id); else S.showAll.add(id); if (id.startsWith("ev:")) renderDetail(); else renderList(); return; }
      if (t.dataset.report) { e.preventDefault(); readReport(t.dataset.report); return; }
      if (t.dataset.artifact) { e.preventDefault(); readArtifact(t.dataset.artifact, t.dataset.title || "交付文件"); return; }
      if (t.dataset.retry) { retryUnsent(t.dataset.retry); return; }
      if (t.dataset.mark) { e.preventDefault(); markSub(t.dataset.mark, t.dataset.do); return; }
      if (t.dataset.remind) { e.preventDefault(); remind(t.dataset.remind.split(" ")); return; }
      if (t.dataset.drop) { S.unsent.delete(t.dataset.drop); keepDrafts(); renderList(); return; }
      const act = t.dataset.act;
      if (act === "refresh") { togglePop(false); load(true); }
      else if (act === "keys") { togglePop(false); openKeys(); }
      else if (act === "close") closeDetail();
      else if (act === "prev") move(-1);
      else if (act === "next") move(1);
      else if (act === "wide") toggleWide();
      else if (act === "org-edit") { closeSide(); openOrgEditor(); }
      else if (act === "new-in-dept") openCompose(S.route.dept);
      else if (act === "chat") openChat(t.dataset.task);
      else if (act === "close-modal") closeModal(t.closest(".modal"));
    });
    document.querySelectorAll(".modal").forEach(m => m.addEventListener("mousedown", (e) => { if (e.target === m) closeModal(m); }));

    let gPending = 0;
    document.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || chatOpen()) return; // the conversation layer owns the keyboard while open
      const m = openModalEl();
      if (m) { if (e.key === "Escape") { e.preventDefault(); closeModal(m); } else if (e.key === "Tab") trapFocus(e, m); return; }
      if (e.key === "Escape" && !$("#me-pop").hidden) { togglePop(false); $("#me").focus(); return; }
      if (e.key === "Escape" && $("#side").classList.contains("open")) { closeSide(); $("#menu-btn").focus(); return; }
      const typing = e.target.closest && e.target.closest("input, textarea, select, [contenteditable]");
      if (typing || e.metaKey || e.ctrlKey || e.altKey) {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("#q").focus(); $("#q").select(); }
        if (typing && e.key === "Escape" && e.target.tagName === "TEXTAREA") {
          e.target.blur();
          if (e.target.closest("#detail")) $("#d-body")?.focus({ preventScroll: true }); // done writing, still reading this task
        }
        return;
      }
      const k = e.key;
      if (gPending && Date.now() - gPending < 1200) {
        gPending = 0;
        const map = { i: "#/inbox", p: "#/progress", d: "#/done", s: "#/submissions" };
        if (map[k.toLowerCase()]) { e.preventDefault(); go(map[k.toLowerCase()]); }
        return;
      }
      if (k === "g") { gPending = Date.now(); return; }
      if ((k === "ArrowDown" || k === "ArrowUp") && e.target.closest && e.target.closest("#detail")) {
        // Reading: the arrows scroll. Only J and K leave this task from here.
        const body = $("#d-body");
        if (body && !body.contains(e.target)) { e.preventDefault(); body.scrollBy(0, k === "ArrowDown" ? 40 : -40); }
      }
      else if (k === "j" || k === "ArrowDown") { e.preventDefault(); move(1); }
      else if (k === "k" || k === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (k === "/") { e.preventDefault(); if (window.matchMedia("(max-width: 760px)").matches) $(".search").classList.add("open"); $("#q").focus(); }
      else if (k === "c") { e.preventDefault(); openCompose(S.route.view === "dept" ? S.route.dept : null); }
      else if (k === "r") { e.preventDefault(); load(true); }
      else if (/^[1-4]$/.test(k) && S.route.key) { const b = document.querySelectorAll("#d-compose .opt")[k - 1]; if (b) { e.preventDefault(); b.click(); b.focus({ preventScroll: true }); } }
      else if (k === "?") { e.preventDefault(); openKeys(); }
      else if (k === "Escape" && S.route.key && !(desktop.matches && S.detailFolded)) { e.preventDefault(); closeDetail(); }
      else if (k === "o" || (k === "Enter" && !(e.target.closest && e.target.closest("a, button")))) {
        const row = document.activeElement && document.activeElement.closest && document.activeElement.closest("#view [data-key]");
        if (row && row.dataset.key) { e.preventDefault(); go(hrefFor(row.dataset.key)); }
      }
    });
  }
  async function retryUnsent(rid) {
    const p = S.unsent.get(rid); if (!p) return;
    const res = await post("/api/tasks", p);
    const o = outcome(res);
    if (o.saved) {
      S.unsent.delete(rid);
      const d = S.composeDraft; // the form still holds this very text: it is sent now
      if (d && $("#compose").hidden && taskPrint(taskOf(d)) === taskPrint(p)) { S.composeDraft = null; S.attempts.delete("task"); }
      keepDrafts();
      toast(o.cls, o.announce ? "任务已保存，但通知未发出" : "任务已提交", o.announce ? { label: "重新通知", fn: () => announce(o.noteId) } : null); load(true); }
    else toast("bad", o.text, { label: "重试", fn: () => retryUnsent(rid) });
  }

  // Older builds of this page kept unsent text in localStorage. Move it into this tab once and remove it.
  function migrateLegacy() {
    try {
      const raw = window.localStorage && localStorage.getItem("desk.pending.v1");
      if (raw === null || raw === undefined) return;
      localStorage.removeItem("desk.pending.v1");
      const p = JSON.parse(raw || "{}");
      for (const [k, v] of Object.entries(p || {})) {
        if (k.startsWith("task:") && v && v.payload && typeof v.payload.title === "string" && /^desk-[a-z0-9-]{8,64}$/.test(v.payload.requestId || "")) S.unsent.set(v.payload.requestId, { requestId: v.payload.requestId, title: v.payload.title.slice(0, 80), detail: String(v.payload.detail || "").slice(0, 4000), engine: ENGINES[v.payload.engine] ? v.payload.engine : "auto", department: "auto" });
        else if (k.startsWith("answer:") && v && typeof v.text === "string") {
          const m = /^answer:([a-z0-9][a-z0-9._-]{0,79})(?::(.*))?$/.exec(k);
          if (!m) continue;
          const key = m[2] !== undefined ? `lane:${m[1]}:${m[2]}` : `fm:${m[1]}`;
          S.drafts.set("ans:" + key, v.text.slice(0, 4000));
          if (/^desk-[a-z0-9-]{8,64}$/.test(v.requestId || "")) S.attempts.set("ans:" + key, { fp: v.text.trim(), requestId: v.requestId });
        } else if (k.startsWith("reconcile:") && v && /^desk-[a-z0-9-]{8,64}$/.test(v.requestId || "")) S.attempts.set("rec:" + k.slice(10), { fp: k.slice(10), requestId: v.requestId });
      }
      keepDrafts();
    } catch {}
  }

  document.addEventListener("DOMContentLoaded", () => {
    setOrg(null);
    restoreDrafts();
    migrateLegacy();
    wire();
    if (history.scrollRestoration) history.scrollRestoration = "manual";
    onRoute(true);
    session().catch(() => {});
    load(false);
    loadOrg().then(() => { if (S.orgDraft && S.org.editable && !openModalEl()) toast("warn", "上次的组织修改未保存，内容已保留", { label: "继续编辑", fn: openOrgEditor }); });
    // keep fresh while visible; typing in a reply is preserved (see detailCard)
    setInterval(() => { if (!document.hidden) load(false); }, 15000);
    watchNews();
    document.addEventListener("visibilitychange", () => { if (!document.hidden && S.data) { sweepNews(true); renderList(); } if (!document.hidden && S.syncedAt && Date.now() - S.syncedAt > 15000) load(false); });
  });
})();
