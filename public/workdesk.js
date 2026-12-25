// Mach · Agent 工位（workdesk）
// Opens one task's "desk": what was done, the questions and findings, the sites and sources (an access is only
// claimed when the Agent wrote, in one clause, that it finished reading it), where the files are with inline preview, the recorded
// cross-department flows and the task's own actions. Read-only: GET /api/context, /api/report, /api/artifact
// for the ONE task that was clicked, plus /api/org for department names. Never posts anything.
//
// Contract with iso.js:
//   window.MachDesk.open({ task: "<task id>", href: "#/<route>/<key>" })   open the desk for that task
//   window.MachDesk.close()                                                close it, focus goes back
//   window.MachDesk.flows   the handovers on record, read-only. They are kept in flows.js, which also says
//                           what each field means and what counts as proof.
(() => {
  "use strict";
  const SVGNS = "http://www.w3.org/2000/svg";
  const TASK_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
  const DEPT_RE = /^(ceo|product|dataops|quality|personal|dept-[0-9a-f]{8})$/;

  // ---------------------------------------------------------------- recorded flows (flows.js)
  const FLOWS = Object.freeze((Array.isArray(window.MachFlows) ? window.MachFlows : []).map(f => Object.freeze({ ...f })));
  const FLOW_KIND = { review: ["已提出复核意见", "对方是否查看，记录未注明"], sent: ["已发出", "对方是否接收，记录未注明"], received: ["对方已接收", "不代表批准"] };

  // ---------------------------------------------------------------- tiny DOM helpers (text only, never HTML)
  const $ = (s, r = document) => r.querySelector(s);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === "href") setHref(el, v);
      else el.setAttribute(k, v === true ? "" : String(v));
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false && kid !== "") el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    return el;
  }
  function s(tag, attrs, ...kids) {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null) el.setAttribute(k, String(v));
    for (const kid of kids) if (kid) el.append(kid);
    return el;
  }
  function icon(name, cls) {
    const e = s("svg", { class: "i" + (cls ? " " + cls : ""), "aria-hidden": "true", focusable: "false" });
    const u = document.createElementNS(SVGNS, "use"); u.setAttribute("href", "#" + name); e.append(u);
    return e;
  }
  const enc = encodeURIComponent;
  const clip = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
  const hashN = (x) => { let n = 7; for (const ch of String(x)) n = (n * 31 + ch.codePointAt(0)) >>> 0; return n; };
  // absolute home paths never show; the API already masks secrets, this is a second, display-only guard
  const tidy = (t) => String(t || "").replace(/\/(Users|home)\/[^\s/]+(\/[^\s，。；、)）]*)?/g, "…").replace(/\b(token|password|passwd|secret|api[_-]?key|验证码|口令)\s*[:=：]\s*\S+/gi, "$1: ［已隐藏］");

  // ---------------------------------------------------------------- links: in-app routes, this task's files, safe web pages
  const SENSITIVE_Q = /token|code|key|sig|secret|pass|auth|session|ticket|verify|otp|cred|cookie|jwt|nonce/i;
  function privateHost(host) {
    return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?|169\.254\.)/i.test(host) || /\.(local|internal|lan)$/i.test(host);
  }
  // A clean, shareable copy of a web address, or null. Credentials, non-http(s), masked text and private hosts are refused.
  function safeWeb(raw) {
    let u; try { u = new URL(String(raw)); } catch { return null; }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    if (/［|%EF%BC%BB/.test(u.href)) return null;
    for (const k of [...u.searchParams.keys()]) if (SENSITIVE_Q.test(k)) u.searchParams.delete(k);
    if (/(^|&)(access_token|id_token|code)=/i.test(u.hash.slice(1))) u.hash = "";
    return u;
  }
  function setHref(el, v) {
    const u = String(v || "");
    if (/^#\/[^\s<>"'`]*$/.test(u)) { el.setAttribute("href", u); return; }
    if (/^\/api\/(artifact|report)\?task=[a-z0-9._-]+(&file=[^\s<>"'`]+)?$/.test(u)) { el.setAttribute("href", u); el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); return; }
    const w = safeWeb(u);
    if (w && !privateHost(w.hostname)) { el.setAttribute("href", w.href); el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); el.setAttribute("referrerpolicy", "no-referrer"); }
  }
  const safeRoute = (href) => typeof href === "string" && /^#\/[^\s<>"'`]{0,600}$/.test(href) ? href : "";
  const withParam = (href, kv) => href ? href + (href.includes("?") ? "&" : "?") + kv : "";
  // the detail route for a task opened from inside the desk (keeps the current view and its filters)
  function routeForTask(id) {
    const m = /^#\/(work|office|inbox|progress|done|submissions|dept\/[a-z0-9-]{1,40})(?:\/[^?]*)?(\?.*)?$/.exec(location.hash);
    return (m ? "#/" + m[1] : "#/work") + "/" + enc("task:" + id) + (m && m[2] ? m[2] : "");
  }

  // ---------------------------------------------------------------- time
  const pad = (n) => String(n).padStart(2, "0");
  const ts = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? t : null; };
  function fmtAt(t) { if (t == null) return "时间未注明"; const d = new Date(t); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function fmtDur(ms) {
    if (!(ms >= 0)) return "";
    const m = Math.floor(ms / 60000); if (m < 1) return "不到 1 分钟"; if (m < 60) return m + " 分钟";
    const hr = Math.floor(m / 60); if (hr < 24) return hr + " 小时" + (hr < 6 && m % 60 >= 5 ? " " + (m % 60) + " 分" : "");
    return Math.floor(hr / 24) + " 天" + (hr % 24 && hr < 72 ? " " + (hr % 24) + " 小时" : "");
  }
  const rel = (t) => t == null ? "时间未注明" : fmtDur(Date.now() - t) + "前";
  function timeEl(t) { return t == null ? h("span", { class: "wd-t none" }, "时间未注明") : h("time", { class: "wd-t", datetime: new Date(t).toISOString(), title: new Date(t).toLocaleString("zh-CN") }, fmtAt(t)); }

  // ---------------------------------------------------------------- network: one task at a time, checked ids, stale answers dropped
  const S = { open: false, task: null, href: "", gen: 0, ctrl: null, stack: [], opener: null, openerTask: null, timers: [], peek: null, org: null, cache: new Map() };
  // Ends with the layer (its own signal), or after half a minute without an answer.
  function deadline(signal) {
    const c = new AbortController();
    setTimeout(() => c.abort(new Error("timeout")), 30000);
    if (signal?.aborted) c.abort(); else signal?.addEventListener("abort", () => c.abort(), { once: true });
    return c.signal;
  }
  async function getJSON(url, signal) {
    const r = await fetch(url, { credentials: "same-origin", cache: "no-store", signal: deadline(signal) });
    let j = null; try { j = await r.json(); } catch { /* not JSON */ }
    return { ok: r.ok, status: r.status, j };
  }
  async function loadOrg() {
    if (S.org) return S.org;
    try { const { ok, j } = await getJSON("/api/org"); if (ok && j && Array.isArray(j.departments)) S.org = new Map(j.departments.filter(d => d && DEPT_RE.test(d.id)).map(d => [d.id, String(d.name || d.id)])); } catch { /* names fall back below */ }
    return S.org || new Map();
  }
  const DEPT_FALLBACK = { ceo: "CEO 统筹", product: "产品部", dataops: "数据与运营部", quality: "质量管理部", personal: "个人事务组" };
  const deptName = (id) => (S.org && S.org.get(id)) || DEPT_FALLBACK[id] || id || "未分配";
  const DEPT_ICON = { ceo: "i-ceo", product: "i-product", dataops: "i-dataops", quality: "i-quality", personal: "i-personal" };

  async function loadTask(task, signal) {
    const hit = S.cache.get(task);
    if (hit && Date.now() - hit.at < 30000) return hit;
    const c = await getJSON("/api/context?task=" + enc(task), signal);
    if (!c.ok) return { error: c.status === 404 ? "missing" : "fail", status: c.status };
    if (!c.j || c.j.task !== task) return { error: "mismatch" };            // never show another task's answer
    let report = "", reportPath = "";
    if (c.j.reportAvailable) {
      const r = await getJSON("/api/report?task=" + enc(task), signal).catch(() => ({ ok: false }));
      if (r.ok && r.j && r.j.task === task && typeof r.j.text === "string") { report = r.j.text; reportPath = typeof r.j.path === "string" ? r.j.path : ""; }
    }
    const out = { ctx: c.j, report, reportPath, at: Date.now() };
    S.cache.set(task, out);
    if (S.cache.size > 12) S.cache.delete(S.cache.keys().next().value);
    return out;
  }

  // ---------------------------------------------------------------- reading the record honestly
  const WORKER = "工人", W = window.MachWords; // the same words as on every other page
  function evs(ctx) { return (Array.isArray(ctx.events) ? ctx.events : []).filter(e => e && typeof e.text === "string").map((e, i) => ({ ...e, t: ts(e.at), i })); }
  // Where the task stands, only from its own record. Nothing is "running" without a recent worker line.
  function standing(ctx, list) {
    let open = null, last = null, lastWorker = null, call = null, came = null;
    for (const e of list) {
      const k = String(e.kind || "");
      if (k === "call") call = e;
      if (k.startsWith("result:") && e.about === "answer") { came = e; if (/done|none/.test(k) && open && open.t != null && e.t >= open.t) open = null; }
      if (!k.startsWith("status:")) continue;
      last = e; if (e.author === WORKER) lastWorker = e;
      const st = k.slice(7);
      if (st === "needs-decision" || st === "blocked" || st === "captain-held") open = e;
      else if (["resolved", "done", "working", "failed"].includes(st) && open && (e.t == null || open.t == null || e.t >= open.t)) open = null;
    }
    const now = Date.now(), text = (e) => clip(tidy(W.served(e.text).replace(/^(进展|完成|待定|受阻|等待|已答复)(（[^）]*）)?[:：]\s*/, "")), 160);
    if (ctx.state === "done" || ctx.state === "archived") return { key: "done", label: W.word("done"), line: "任务已结束，保留交付物。", at: last && last.t };
    if (open) {
      const st = String(open.kind).slice(7);
      if (st === "blocked") return { key: "bad", label: W.word("blocked"), line: text(open), at: open.t, since: open.t };
      return { key: "ask", label: W.word("ask"), line: text(open), at: open.t, since: open.t };
    }
    if (ctx.state === "queued") {
      if (call) return { key: "ask", label: W.word("registered"), line: text(call), at: call.t, since: call.t };
      return { key: "queued", label: W.word("queued"), line: W.why("queued"), at: null };
    }
    if (!lastWorker) return { key: "off", label: ctx.state === "in_flight" ? W.word("handed") : "暂无进度", line: "尚未读取到执行端的进度记录。", at: last && last.t };
    const st = String(lastWorker.kind).slice(7), age = lastWorker.t == null ? Infinity : now - lastWorker.t;
    if (st === "done") return { key: "delivered", label: W.word("delivered"), line: text(lastWorker), at: lastWorker.t };
    if (st === "failed") return { key: "bad", label: W.word("failed"), line: text(lastWorker), at: lastWorker.t };
    if (st === "paused") return { key: "wait", label: W.word("paused"), line: text(lastWorker), at: lastWorker.t };
    // What it had stopped for is closed by now, or it would be open above. The next line has to come from the worker.
    const state = came && came.t >= (lastWorker.t || 0) ? W.RESULT[String(came.kind).slice(7)] : null;
    if (state && ["needs-decision", "blocked", "captain-held"].includes(st))
      return { key: { handling: "wait", undone: "bad" }[state] || "delivered", label: W.word(state), line: String(came.text).replace(/^处理结果（[^）]*）：/, ""), at: came.t };
    if (["needs-decision", "blocked", "captain-held"].includes(st)) return { key: "wait", label: W.word("settled"), line: W.why("settled"), at: last.t };
    // A line without a time says nothing about how long ago it was written.
    if (st !== "working" || lastWorker.t == null || age < 0) return { key: "off", label: W.word("unread"), line: text(lastWorker), at: lastWorker.t };
    if (age >= 2*3600e3) return { key: "off", label: W.word("stale"), line: text(lastWorker), at: lastWorker.t };
    return { key: "run", label: W.word("run"), line: text(lastWorker), at: lastWorker.t };
  }

  // Report → titled sections, so questions, findings, method, gaps and advice can be shown apart.
  function sections(md) {
    const out = []; let cur = { head: "", level: 0, lines: [] }; let fence = false;
    for (const l of String(md || "").replace(/\r\n?/g, "\n").split("\n")) {
      if (/^```/.test(l)) { fence = !fence; cur.lines.push(l); continue; }
      const m = !fence && /^(#{1,4})\s+(.*)$/.exec(l);
      if (m) { out.push(cur); cur = { head: m[2].replace(/\s+#+\s*$/, "").trim(), level: m[1].length, lines: [] }; continue; }
      cur.lines.push(l);
    }
    out.push(cur);
    return out.filter(x => x.head || x.lines.some(l => l.trim()));
  }
  const CAT = [
    ["q", "调研问题", /问题|要回答|调研目标|研究目标|目标|范围|背景|question|scope|goal/i],
    ["f", "主要发现", /结论|发现|摘要|tl;?dr|summary|finding|答案|判断|结果|verdict/i],
    ["m", "方法与过程", /做了什么|怎么做|方法|过程|步骤|可复现|核对|method|how|steps|evidence|证据/i],
    ["g", "缺口与限制", /缺口|限制|风险|不足|局限|口径|未覆盖|gap|limit|caveat|risk/i],
    ["a", "建议", /建议|下一步|推荐|recommend|next/i],
  ];
  function digest(md) {
    const secs = sections(md), got = {};
    for (const sec of secs) {
      if (!sec.head) continue;
      for (const [k, , re] of CAT) if (!got[k] && re.test(sec.head)) { got[k] = sec; break; }
    }
    return got;
  }
  // the first few meaningful lines of a section, as plain text items (code fences dropped)
  function points(sec, max) {
    const items = []; let fence = false, para = [];
    const flush = () => { if (para.length) { items.push(para.join(" ")); para = []; } };
    for (const raw of sec.lines) {
      if (/^```/.test(raw)) { fence = !fence; flush(); continue; }
      if (fence) continue;
      const l = raw.trim();
      if (!l) { flush(); continue; }
      if (/^\|?\s*:?-{2,}/.test(l)) continue;
      const li = /^([-*+]|\d+[.)、])\s+(.*)$/.exec(l);
      if (li) { flush(); items.push(li[2]); } else para.push(l);
      if (items.length >= max) break;
    }
    flush();
    return items.slice(0, max).map(t => clip(tidy(plain(t)), 260)).filter(Boolean);
  }
  const plain = (t) => String(t).replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1").replace(/\*\*|__|`/g, "").replace(/^\|\s*|\s*\|$/g, "").replace(/\s*\|\s*/g, " · ");

  // Sources. "访问" only when the Agent's own words say, in ONE short clause, that it has finished reading that
  // exact address (or its document id): "已打开 X" / "读取了 X" / "fetched X" / "`… +fetch X`：存为 a.json".
  // Negations, plans, failures, examples, "仅供参考", and clauses naming two targets never count; the address
  // itself is masked before looking for verbs, so ".../open/..." is not an action. Everything else is 引用/输入.
  const URL_RE = /https?:\/\/[^\s<>"'（）()\[\]【】，。；、`*]+/g;
  const IDTOK = (u) => (u.pathname.split("/").filter(p => /^[A-Za-z0-9_-]{12,}$/.test(p)));
  const V_CN = "访问|打开|读取|拉取|抓取|获取|下载|浏览|查看|核对|拉";
  const DONE_RE = new RegExp(`(已经?|均已|都已|业已)\\s*(${V_CN})|(${V_CN})(了|过|完毕|完成|成功)|\\b(fetched|opened|visited|loaded|downloaded|retrieved|navigated\\s+to|read\\s+back)\\b`, "i");
  const CMD_RE = /(\+fetch|\bcurl\b|\bwget\b|\bnewpage\b|\bGET\b|\bfetch\b)/i;
  const SAVED_RE = /(存为|保存为|存到|保存到|落盘为|另存为|saved\s+(to|as))\s*\S+/i;
  const NOT_RE = /未|没|不|无法|勿|别|禁止|拒绝|\bnot\b|n't\b|\bnever\b|\bno\b|\bwithout\b/i;
  const PLAN_RE = /准备|将要|将会|计划|打算|待办|稍后|下一步|需要|应当|应该|请|拟|要去|会去|\bwill\b|\bplan|\btodo\b|\bshould\b|\bgoing to\b|\bneed to\b|尝试|试图/i;
  const FAIL_RE = /失败|报错|错误|超时|受阻|连不上|打不开|EPERM|EACCES|\b40[0-9]\b|\b50[0-9]\b|\berror\b|\bfail|\btimeout\b|\bdenied\b|\brefused\b|\bblocked\b|could not|unable/i;
  const EXAMPLE_RE = /例如|比如|示例|样例|举例|形如|格式为|仅供参考|供参考|参考用|参见|见附|\be\.g\.|\bexample\b|\bfor instance\b/i;
  // One complete, shareable address and any unambiguous document identifiers.
  // Returns true only for an explicit, completed, unambiguous read of exactly that target.
  function visitProof(text, targets) {
    const mark = "\u0000T\u0000", other = "\u0000O\u0000";
    let t = String(text || "").replace(/^\s*(进展|完成|待定|受阻|等待|已答复)(（[^）]*）)?[:：]\s*/, "");
    const tg = [...new Set((targets || []).filter(x => typeof x === "string" && x.length >= 8))].sort((a, b) => b.length - a.length);
    // mask every web address first (the target as T, any other as O), then bare document ids of the target
    const addresses=tg.filter(x=>/^https?:/.test(x)).map(safeWeb).filter(Boolean);
    t = t.replace(URL_RE, raw=>{
      const u=safeWeb(raw.replace(/[.,;:]+$/,""));
      if(!u)return other;
      return addresses.some(a=>a.href===u.href)?mark:other;
    });
    for(const x of tg) if(/^[a-zA-Z0-9_-]+$/.test(x)){
      t=t.replace(new RegExp("(^|[^a-zA-Z0-9_-])"+x+"(?![a-zA-Z0-9_-])","g"),(_,lead)=>lead+mark);
    }
    for(const sentence of t.split(/[。；;！!？?\n]/)) {
      // "已打开 X，读取失败" does not demonstrate a successful read.
      if(!sentence.includes(mark) || FAIL_RE.test(sentence) || EXAMPLE_RE.test(sentence))continue;
      for(const clause of sentence.split(/，|,\s|、(?=[^\s])|\s-\s/)) {
        if(!clause.includes(mark) || clause.includes(other) || clause.split(mark).length!==2)continue;
        const bare=clause.replace(mark," ");
        if(NOT_RE.test(bare) || PLAN_RE.test(bare))continue;
        if(DONE_RE.test(bare) || (CMD_RE.test(bare) && SAVED_RE.test(bare)))return true;
      }
    }
    return false;
  }
  function sourcesOf(ctx, list, report, cats) {
    const map = new Map();
    const add = (raw, how, ev) => {
      const u = safeWeb(String(raw).replace(/[.,;:]+$/, "")); if (!u) return;
      const key = u.href;
      const cur = map.get(key) || { u, how: new Set(), visits: [], from: [] };
      cur.how.add(how); if (ev) cur.from.push(ev);
      map.set(key, cur);
    };
    for (const e of list) {
      const by = e.author === WORKER ? "worker" : "input";
      for (const m of e.text.matchAll(URL_RE)) add(m[0], by === "worker" ? "worker" : "input", e);
    }
    for (const m of String(report).matchAll(URL_RE)) add(m[0], "cite", null);
    for (const l of Array.isArray(ctx.links) ? ctx.links : []) if (l && l.url) add(l.url, "link", null);
    // candidate lines written by the Agent itself: its status lines and every report line (code fences included,
    // since commands live there); Firstmate's and the user's words are instructions, never proof of a visit
    const lines = [];
    for (const e of list) if (e.author === WORKER) for (const l of e.text.split("\n")) lines.push({ text: l, who: "Agent 进展", t: e.t });
    let head = "";
    for (const l of String(report).split("\n")) { const m = /^#{1,4}\s+(.*)$/.exec(l); if (m) { head = m[1]; continue; } if (l.trim()) lines.push({ text: l, who: "报告" + (head ? "“" + clip(head, 12) + "”" : ""), t: null }); }
    const ids=new Map(),paths=new Map();
    for(const src of map.values()) {
      for(const id of new Set(IDTOK(src.u)))ids.set(id,(ids.get(id)||0)+1);
      const path=src.u.origin+src.u.pathname;
      if(!paths.has(path))paths.set(path,[]);
      paths.get(path).push(src);
    }
    for (const src of map.values()) {
      const path=src.u.origin+src.u.pathname, siblings=paths.get(path);
      if(siblings.length>1)src.variant=(siblings.indexOf(src)+1)+"/"+siblings.length;
      const toks=[src.u.href,...IDTOK(src.u).filter(id=>ids.get(id)===1)];
      for (const p of lines) if ((p.text.includes(path)||toks.some(x=>p.text.includes(x))) && visitProof(p.text,toks)) { src.visits.push(p); if (src.visits.length >= 2) break; }
    }
    const list2 = [...map.values()].map(x => ({ ...x, visited: x.visits.length > 0 }));
    list2.sort((a, b) => (b.visited - a.visited) || (b.how.has("input") - a.how.has("input")) || a.u.hostname.localeCompare(b.u.hostname));
    // completed reads that name no web address (local databases, command-line readers): listed apart, never as sites
    const usedText = new Set([...map.values()].flatMap(x => x.visits.map(p => p.text)));
    const other = cats.m ? cats.m.lines.filter(l => !usedText.has(l) && !/https?:\/\//.test(l) && l.trim() && !/^```/.test(l) && (DONE_RE.test(l) || (CMD_RE.test(l) && SAVED_RE.test(l))) && !NOT_RE.test(l) && !PLAN_RE.test(l) && !FAIL_RE.test(l) && !EXAMPLE_RE.test(l))
      .slice(0, 8).map(l => ({ text: l, who: "报告“" + clip(cats.m.head, 12) + "”", t: null })) : [];
    return { list: list2, other };
  }

  // ---------------------------------------------------------------- the dialog
  let root, panel, bodyEl;
  function ensureRoot() {
    if (root) return;
    root = h("div", { class: "wd-modal", id: "workdesk", hidden: true });
    panel = h("div", { class: "wd", role: "dialog", "aria-modal": "true", "aria-labelledby": "wd-title", tabindex: "-1" });
    root.append(panel);
    root.addEventListener("click", (e) => { if (e.target === root) close(); });
    // keys typed inside the desk never reach the page's own shortcuts (j/k/r/c, /)
    root.addEventListener("keydown", (e) => { if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation(); });
    document.body.append(root);
  }
  document.addEventListener("keydown", (e) => {
    if (!S.open) return;
    if (e.key === "Escape") {
      e.preventDefault(); e.stopImmediatePropagation();
      if (S.peek) closePeek(); else close();
    } else if (e.key === "Tab") {
      const scope = S.peek ? S.peek : panel;
      const f = [...scope.querySelectorAll("button:not([disabled]), a[href], input, [tabindex]:not([tabindex='-1'])")].filter(x => x.offsetParent !== null || x === document.activeElement);
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f[f.length - 1];
      if (!scope.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      e.stopImmediatePropagation();
    }
  }, true);

  function clearTimers() { for (const t of S.timers) clearInterval(t); S.timers = []; }

  function open(arg) {
    const task = arg && typeof arg.task === "string" ? arg.task.trim() : "";
    if (!TASK_RE.test(task)) return false;
    ensureRoot();
    if (!S.open) {
      S.opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
      S.openerTask = task; S.stack = [];
      S.scrollY = window.scrollY;
    }
    const section = ["sum", "res", "src", "file", "flow", "log"].includes(arg.section) ? arg.section : "";
    show(task, safeRoute(arg.href) || routeForTask(task), { section, question: arg.question, reviewContext:arg.reviewContext, event: arg.event, dept:arg.dept });
    return true;
  }
  function show(task, href, entry = {}) {
    if (S.ctrl) S.ctrl.abort();
    S.ctrl = new AbortController();
    const gen = ++S.gen;
    S.task = task; S.href = href; S.open = true; closePeek(true); clearTimers();
    S.question = entry.question;
    S.reviewContext = entry.reviewContext;
    S.dept = entry.dept;
    S.event = FLOWS.includes(entry.event) ? entry.event : null;
    S.entry = entry;
    root.hidden = false; document.documentElement.classList.add("wd-lock");
    const app = $("#app"); if (app) app.setAttribute("aria-hidden", "true");
    panel.replaceChildren(head(task, null, null), h("div", { class: "wd-body wd-loading", "aria-busy": "true" },
      h("div", { class: "wd-left" }, h("div", { class: "wd-skel tall" })),
      h("div", { class: "wd-main" }, h("div", { class: "wd-skel" }), h("div", { class: "wd-skel" }), h("div", { class: "wd-skel short" }))));
    { const c = $(".wd-close", panel); if (c) c.focus({ preventScroll: true }); }        // synchronously: the page behind must not keep focus
    Promise.all([loadOrg(), loadTask(task, S.ctrl.signal)]).then(([, data]) => {
      if (gen !== S.gen || S.task !== task || !S.open) return;           // a later click won; drop this answer
      if (data.error) return renderError(task, data);
      render(task, data);
      if (entry.resume) {
        const { main, left, top, index } = entry.resume;
        $(".wd-main", panel).scrollTop = main;
        $(".wd-left", panel).scrollTop = left;
        panel.scrollTop = top;
        if (index >= 0) panel.querySelectorAll(".wd-sec .wd-link")[index]?.focus({ preventScroll: true });
      } else if (entry.section) {
        const target = $(".wd-flow.mx-event", panel) || $("#wd-s-" + entry.section, panel);
        target?.scrollIntoView({ block: "start" });
        target?.focus({ preventScroll: true });
      }
    }).catch((err) => {
      if (gen !== S.gen || !S.open || (err && err.name === "AbortError")) return;
      renderError(task, { error: "net" });
    });
  }
  function close() {
    if (!S.open) return;
    S.open = false; S.gen++; if (S.ctrl) S.ctrl.abort(); clearTimers(); closePeek(true);
    root.hidden = true; panel.replaceChildren();
    document.documentElement.classList.remove("wd-lock");
    const app = $("#app"); if (app) app.removeAttribute("aria-hidden");
    // back to where it was opened: the same element, or the same task's robot/row if the view redrew meanwhile
    const back = S.opener && document.contains(S.opener) ? S.opener
      : (S.opener?.dataset.viz && document.querySelector(`[data-viz="${CSS.escape(S.opener.dataset.viz)}"]`))
        || document.querySelector(`[data-task="${CSS.escape(S.openerTask || "")}"][tabindex], [data-task="${CSS.escape(S.openerTask || "")}"] a[href], a[href*="${CSS.escape(enc(S.openerTask || "~"))}"]`);
    if (back && typeof back.focus === "function") back.focus({ preventScroll: true });
    if (typeof S.scrollY === "number" && Math.abs(window.scrollY - S.scrollY) > 2) window.scrollTo(0, S.scrollY);
    S.opener = null; S.task = null; S.reviewContext=null; S.question=null; S.stack=[];
  }
  function switchTo(id) {
    if (!TASK_RE.test(id) || id === S.task) return;
    const resume = { top: panel.scrollTop, main: $(".wd-main", panel).scrollTop, left: $(".wd-left", panel).scrollTop,
      index: [...panel.querySelectorAll(".wd-sec .wd-link")].indexOf(document.activeElement) };
    S.stack.push({ task: S.task, href: S.href, question: S.question, reviewContext:S.reviewContext, event: S.event, dept:S.dept, resume, title: $("#wd-title", panel) ? $("#wd-title", panel).textContent : S.task });
    if (S.stack.length > 8) S.stack.shift();
    show(id, routeForTask(id), { section: S.event ? "flow" : "", event: S.event });
  }
  function goBack() { const p = S.stack.pop(); if (p) show(p.task, p.href, p); }

  // The work result, in one glance, named by where it comes from. Never promotes a report excerpt to a review.
  function outcomeOf(ctx, list, st) {
    if (ctx.review && ctx.review.summary) return { from: "Firstmate 审核", text: ctx.review.summary, cls: "review" };
    if (ctx.reportSummary && ctx.reportSummary.text) return { from: "报告摘要（自动摘录，非审核）", text: ctx.reportSummary.text, cls: "report" };
    const d = list.filter(e => e.author === WORKER && e.kind === "status:done").pop();
    if (d) return { from: "执行端交付说明", text: window.MachIso?.progressText?.(d.text) || "已记录交付，完整说明见过程记录。", cls: "agent" };
    return { from:"暂无摘要",text:ctx.reportAvailable?"已登记报告，可打开查看原文。":"记录中无成果摘要。",cls:"none" };
  }
  function outcomeEl(task, ctx, oc, nFiles) {
    return h("div", { class: "wd-outcome o-" + oc.cls, role: "group", "aria-label": "工作成果" },
      h("div", { class: "wd-outcome-h" }, icon(oc.cls === "review" ? "i-approve" : oc.cls === "none" ? "i-queue" : "i-done", "sm"), h("b", {}, oc.from)),
      h("p", {}, tidy(oc.text)),
      h("div", { class: "wd-outcome-a" },
        ctx.reportAvailable ? h("button", { class: "wd-btn sm", type: "button", on: { click: () => peekReport(task, ctx) } }, icon("i-board", "sm"), "查看报告") : null,
        nFiles ? h("button", { class: "wd-btn sm ghost", type: "button", on: { click: () => { const t = $("#wd-s-file", panel); if (t) { t.scrollIntoView({ block: "start" }); t.focus({ preventScroll: true }); } } } }, icon("i-file", "sm"), `交付文件 ${nFiles}`) : null));
  }
  function head(task, ctx, st, outcome) {
    const prev = S.stack[S.stack.length - 1];
    const dept = ctx && DEPT_RE.test(ctx.department) ? ctx.department : null;
    return h("header", { class: "wd-h" },
      h("div", { class: "wd-crumbs" },
        prev ? h("button", { class: "wd-back", type: "button", on: { click: goBack }, title: "返回上一工位：" + prev.title }, icon("i-chev-l", "sm"), clip(prev.title, 14)) : null,
        h("span", { class: "wd-tag" }, icon("i-team", "sm"), "工位"),
        dept ? h("span", { class: "wd-dept d-" + dept }, icon(DEPT_ICON[dept] || "i-team", "sm"), ctx.departmentName || deptName(dept)) : null,
        st ? h("span", { class: "wd-state s-" + st.key, "data-intent": st.kind || null }, h("i", { class: "dot", "aria-hidden": "true" }), st.label) : null),
      h("div", { class: "wd-titles" },
        h("h2", { id: "wd-title" }, ctx ? (String(ctx.title || "").replace(/(?:\s+blocked-by:\s+mach-r\d+-[a-z0-9][a-z0-9._-]*)+\s*$/, "").trim() || ctx.title || task) : "正在打开工位…"),
        h("div", { class: "wd-sub" }, h("code", { title: "任务标识" }, task),
          ctx && ctx.assignmentBasis ? h("span", {}, "归属：" + clip(ctx.assignmentBasis, 40)) : null,
          st && st.at != null ? h("span", {}, "最近记录 ", timeEl(st.at)) : null)),
      outcome || null,
      h("button", { class: "icon-btn wd-close", type: "button", "aria-label": "关闭工位 (Esc)", title: "关闭 (Esc)", on: { click: close } }, icon("i-x")));
  }

  function renderError(task, d) {
    const msg = d.error === "missing" ? ["任务未登记，无法打开工位", "可能已移出任务清单，或属于不展示的旧系统。"]
      : d.error === "mismatch" ? ["返回内容与所选任务不符，已丢弃", "为避免任务混淆，未显示任何内容，可重试。"]
      : ["暂时无法读取该工位", "无法连接 Mach 本机服务，或服务返回错误。"];
    // A missing historical task does not invalidate the specific receipt
    // already shown in the replay. Never derive an event from task names.
    const f=d.error==="missing" && FLOWS.includes(S.event) && [S.event.fromTask,S.event.toTask].includes(task)?S.event:null;
    if(f){
      const kind=FLOW_KIND[f.kind];
      panel.replaceChildren(head(task,{title:"历史交接 · 人工补录"},null),
        h("section",{class:"wd-replay-proof"},
          h("p",{class:"wd-unavailable"},icon("i-alert","sm"),"未找到原任务资料。此处仅展示所选回放的补录依据。"),
          h("div",{class:"wd-flow-route"},
            h("b",{},deptName(f.fromDept)),h("span",{},f.kind==="review"?"复核对象":"→"),h("b",{},deptName(f.toDept))),
          h("p",{class:"wd-proof-kind"},f.kind==="received"?"经 Firstmate 转达 · 对方已接收":kind[0]+" · "+kind[1]),
          h("h3",{},f.summary),h("p",{class:"wd-evi"},f.evidence),
          h("button",{class:"wd-btn",type:"button",on:{click:close}},icon("i-chev-l","sm"),"返回交接回放")));
    }else{
      panel.replaceChildren(head(task,{title:"无法打开工位"},null), h("div", { class: "wd-body" }, h("div", { class: "wd-empty wide" }, icon("i-alert"), h("b", {}, msg[0]), h("span", {}, msg[1]),
        h("div", { class: "wd-retry" },
          // A task that is not registered stays that way; everything else may well work the next time.
          d.error === "missing" ? null : h("button", { class: "wd-btn primary", type: "button", on: { click: () => show(task, S.href, S.entry) } }, icon("i-refresh", "sm"), "重试"),
          S.href ? h("a", { class: "wd-btn", href: S.href, on: { click: () => close() } }, icon("i-chev-r", "sm"), "打开任务详情") : null))));
    }
    const c = $(".wd-retry button", panel) || $(".wd-close", panel); if (c) c.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- render one task
  function deskMaterial(task,data) {
    const ctx=data.ctx;
    const owned=item=>item && (!item.task || item.task===task);
    const artifacts=(Array.isArray(ctx.artifacts)?ctx.artifacts:[]).filter(a=>{
      if(!owned(a) || typeof a.url!=="string" || !a.url.startsWith("/api/artifact?") || a.url.includes("#"))return false;
      const q=new URLSearchParams(a.url.slice(a.url.indexOf("?")+1));
      return q.getAll("task").length===1 && q.get("task")===task && q.getAll("file").length===1 && !!q.get("file");
    });
    return {...ctx,artifacts,links:(Array.isArray(ctx.links)?ctx.links:[]).filter(owned),
      events:(Array.isArray(ctx.events)?ctx.events:[]).filter(owned),
      review:owned(ctx.review)?ctx.review:null,reportSummary:owned(ctx.reportSummary)?ctx.reportSummary:null};
  }
  // Only a label and a public hostname or a permitted file basename leave
  // the desk. No web requests or report fetches are necessary for this cue.
  function materialHint(task,input,section) {
    if(!input || input.task!==task)return "";
    const ctx=deskMaterial(task,{ctx:input});
    if(section==="file"){
      const f=ctx.artifacts.find(f=>f.title && (!ctx.reportAvailable || f.title!=="report.md"));
      if(f)return "任务资料夹 · "+clip(tidy(String(f.title).split("/").pop()),52);
      return ctx.reportAvailable?"已登记结果报告":"当前记录未列出文件";
    }
    if(section!=="src")return "";
    const sites=sourcesOf(ctx,evs(ctx),"",{}).list;
    const place=sites.find(x=>!privateHost(x.u.hostname));
    return place?sourceLabel(place)+" · "+place.u.hostname:"当前记录未列出公开网址";
  }
  function sourceLabel(x){
    return x.visited?"自述已读":x.how.has("input")?"输入网址":x.how.has("worker")?"执行端提及":x.how.has("cite")?"报告引用":"记录链接";
  }
  function render(task, data) {
    const ctx = deskMaterial(task,data), list = evs(ctx), cats = digest(data.report);
    // The desk can also open a historical, related task. Personal prompts
    // and the review of a particular decision need the host's card identity.
    if(typeof S.reviewContext==="function"){
      const scoped=S.reviewContext(ctx);
      ctx.review=scoped.review;
      S.question=scoped.question;
    }else if(ctx.review?.decisionKey)ctx.review=null;
    let st = standing(ctx, list);
    // A status line or a historical call alone cannot authorize a personal prompt.
    if (S.question?.task === task && S.question.href === S.href && S.question.text && !["done","archived"].includes(ctx.state)) {
      st = { key: "ask", kind: S.question.kind, label: W.word("ask", S.question.kind), line: S.question.text, at: st.at, since: ts(S.question.since) };
    } else if (st.key === "ask") {
      st = { ...st, key: "wait", label: W.word("registered") };
    }
    const arts = ctx.artifacts;
    const src = sourcesOf(ctx, list, data.report, cats);
    // The result report is shown once: when the task's own file list holds that exact file (same folder, same
    // name, by the path /api/report gives), it becomes the report row; report.md files in sub-folders stay listed.
    const repRel = reportRel(task, data.reportPath || (ctx.reportSummary && ctx.reportSummary.path) || "");
    const repArt = ctx.reportAvailable && repRel ? arts.find(a => a.title === repRel) || null : null;
    const files = repArt ? arts.filter(a => a !== repArt) : arts;
    const nFiles = files.length + (ctx.reportAvailable ? 1 : 0);          // one count for every place that shows it
    const flows = FLOWS.filter(f => f.fromTask === task || f.toTask === task);
    const relIds = [...new Set([ctx.parentTaskId, ctx.sourceTask, ...(Array.isArray(ctx.relatedTaskIds) ? ctx.relatedTaskIds : [])].filter(x => typeof x === "string" && TASK_RE.test(x) && x !== task))];
    const parts = [
      ["sum", "概要", null], ["res", "调研", null], ["src", "来源", src.list.length], ["file", "文件", nFiles],
      ["flow", "协作", flows.length + relIds.length], ["log", "记录", list.length],
    ];
    const oc = outcomeEl(task, ctx, outcomeOf(ctx, list, st), nFiles);
    const main = h("div", { class: "wd-main" },
      h("nav", { class: "wd-tabs", "aria-label": "工位分区" }, parts.map(([k, label, n]) => h("button", { type: "button", "data-sec": k, on: { click: () => { const t = $("#wd-s-" + k, panel); if (t) { t.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); t.focus({ preventScroll: true }); } } } }, label, n != null ? h("span", { class: "n" }, n) : null))),
      secSummary(ctx, list, st, oc),
      secResearch(ctx, cats, data.report),
      secSources(src),
      secFiles(task, ctx, files, repArt, repRel),
      secFlows(task, ctx, flows, list, relIds),
      secLog(list));
    const keep = panel.contains(document.activeElement) || document.activeElement === document.body || !document.activeElement;
    panel.replaceChildren(head(task, ctx, st), h("div", { class: "wd-body" }, sideCol(task, ctx, st, nFiles, src, list), main));
    const sc = $(".wd-main", panel); if (sc) sc.scrollTop = 0;
    panel.scrollTop = 0;                                                    // narrow screens scroll the whole sheet
    const tabs=$(".wd-tabs",main), sections=[...main.querySelectorAll(".wd-sec")], keys=[...tabs.querySelectorAll("[data-sec]")];
    const highlight=()=>{
      const top=tabs.getBoundingClientRect().bottom+22;
      const nearest=sections.findLastIndex(sec=>sec.getBoundingClientRect().top<=top);
      const last=sections.at(-1).getBoundingClientRect().bottom;
      const bottom=last<=Math.min(innerHeight,panel.getBoundingClientRect().bottom)+1;
      const i=bottom && (main.scrollTop>1||panel.scrollTop>1)?sections.length-1:Math.max(0,nearest);
      keys.forEach((b,j)=>{
        if(j===i)b.setAttribute("aria-current","location");
        else b.removeAttribute("aria-current");
      });
    };
    // The panel scrolls on phones, its article scrolls on desktops.
    const options={passive:true,signal:S.ctrl.signal};
    for(const el of [main,panel])el.addEventListener("scroll",highlight,options);
    window.addEventListener("resize",highlight,options);
    highlight();
    if (keep) { const c = $(".wd-close", panel); if (c) c.focus({ preventScroll: true }); }   // the redraw replaced the focused button
  }

  // ---------------------------------------------------------------- left column: the desk itself
  const IDLE = [["coffee", "喝咖啡"], ["plant", "为绿植浇水"], ["plane", "折纸飞机"], ["pen", "转笔"], ["stretch", "伸展身体"]];
  function sideCol(task, ctx, st, nFiles, src, list) {
    const n = hashN(task);
    const lastT = list.reduce((m, e) => (e.t != null && e.t > m ? e.t : m), -1);
    const closeup = window.MachIso?.closeup;
    const isCeo = (S.dept || ctx.department) === "ceo";
    const scene = closeup ? closeup(task, st.key, nFiles > 0, !isCeo && list.some(e => e.author === WORKER && String(e.kind).startsWith("status:")), S.timers, S.dept || ctx.department)
      : deskScene(st, Math.min(nFiles, 9), lastT > 0 ? lastT : null, ctx.department);
    const mood = h("p", { class: "wd-mood" });
    const waiting = st.key === "ask" || st.key === "wait" || st.key === "queued";
    const setIdle = (i) => {
      const [k, label] = IDLE[i % IDLE.length];
      scene.setAttribute("data-idle", k);
      mood.replaceChildren(icon("i-clock", "sm"), h("span", {}, st.key === "ask" ? "等待答复期间：" : "空闲期间：", h("b", {}, label)), h("em", {}, "（装饰动画，不代表实际工作）"));
    };
    if (closeup) {
      mood.append(icon("i-clock", "sm"), h("span", {}, "画面仅为示意，非实况", lastT > 0 ? [" · 最近记录 ", timeEl(lastT)] : []));
    } else if (waiting) {
      let i = n % IDLE.length; setIdle(i);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) S.timers.push(setInterval(() => { i += 1 + (Math.random() * 3 | 0); setIdle(i); }, 9000));
    } else {
      const line = { run: "依据最近进展记录，任务正在执行。", delivered: "成果已交付，等待 Firstmate 归档。", done: "任务已结束，保留交付物。", bad: "受阻或执行失败，等待处理。", off: "暂无可证明其在线的新记录。" }[st.key] || "";
      mood.replaceChildren(icon(st.key === "run" ? "i-progress" : st.key === "bad" ? "i-alert" : "i-done", "sm"), h("span", {}, line));
    }
    const box = h("aside", { class: "wd-left", "aria-label": "工位" }, h("figure", { class: "wd-scene-wrap" }, scene,
      h("figcaption", { class: "visually-hidden" }, `工位插画：${st.label}，桌上 ${nFiles} 份文件`)), mood);
    if (closeup && (src.list.length || nFiles)) {
      const jump = id => {
        const sec = $("#wd-s-" + id, panel);
        sec?.scrollIntoView({ block: "start" }); sec?.focus({ preventScroll: true });
      };
      const source = src.list.find(x => !privateHost(x.u.hostname));
      const tool = (sec, ic, label, text) => h("button", { type: "button", class: "mx-tool", on: { click: () => jump(sec) } },
        icon(ic), h("span", {}, h("small", {}, label), h("b", {}, text)), icon("i-chev-r", "sm"));
      box.append(h("div", { class: "mx-traces" },
        source ? tool("src", "i-link", sourceLabel(source), source.u.hostname) : null,
        nFiles ? tool("file", "i-archive", "交付物 · " + nFiles, task + "/") : null));
    }
    // the nudge: only from a real open question, with the real waiting time
    if (st.key === "ask" || st.key === "bad") {
      const wait = st.since != null ? Date.now() - st.since : null, hrs = wait != null ? wait / 3600e3 : null;
      const tone = hrs != null && hrs >= 0 && st.key === "ask" ? "已等待 " + fmtDur(wait) : "";
      const pending=W.word("ask",S.question?.kind), marked=window.MachAsk.parse(st.line);
      const nudge=h("div",{class:"wd-nudge",role:"note","data-intent":st.kind || null},
        h("div",{class:"wd-nudge-h"},icon(st.key==="bad"?"i-blocked":"i-hourglass","sm"),
          h("b",{},st.key==="bad"?st.label:pending),tone?h("span",{title:fmtAt(st.since)},tone):st.since!=null?h("span",{},timeEl(st.since)):null),
        h("p",{class:"wd-nudge-q"},marked?marked.title:st.line || "（记录未注明问题内容）"),
        marked?.options.length?h("ul",{class:"wd-nudge-o"},marked.options.map(o=>h("li",{},h("b",{},o.id),o.label))):null);
      box.prepend(nudge);
    }
    const acts = h("div", { class: "wd-actions" },
      st.key === "ask" && S.href && !/\/task%3A/.test(S.href) ? h("a", { class: "wd-btn primary", href: withParam(S.href, "reply=1"), on: { click: () => close() } }, icon("i-reply", "sm"), S.question?.kind==="supply"?"补充":"答复") : null,
      S.href ? h("a", { class: "wd-btn"+(st.key==="ask"?"":" primary"), href: S.href, on: { click: () => close() } }, icon("i-file", "sm"), "任务详情") : null,
      S.href ? h("a", { class: "wd-btn", href: withParam(S.href, "chat=1"), on: { click: () => close() } }, icon("i-chat", "sm"), "查看对话") : null,
      ctx.reportAvailable ? h("button", { class: "wd-btn", type: "button", on: { click: () => peekReport(task, ctx) } }, icon("i-board", "sm"), "查看完整报告") : null);
    const facts = h("dl", { class: "wd-facts" },
      fact("当前状态", st.label),
      fact("交付文件", nFiles ? nFiles + " 份" + (ctx.reportAvailable ? "（含报告）" : "") : "无"),
      fact("网页来源", src.list.length ? `${src.list.length} 个（自述已读 ${src.list.filter(x => x.visited).length}）` : "无"),
      fact("记录", list.length + " 条"));
    const call=$(".wd-nudge",box);
    if(call)call.after(acts);else mood.after(acts);
    box.append(facts,h("p",{class:"wd-note"},"工位页只读，请在任务详情答复。"));
    return box;
  }
  const who = (a) => a === WORKER ? "执行端" : (a || "记录");
  const fact = (k, v) => [h("dt", {}, k), h("dd", {}, v)];

  // An original desk scene, drawn from real facts: state → pose, files → paper stack height,
  // the wall clock stops at the last recorded time, an open question puts a note on the monitor.
  function deskScene(st, sheets, lastT, dept) {
    const svg = s("svg", { class: "wd-scene p-" + st.key + " d-" + (dept || "x"), viewBox: "0 0 320 190", role: "img", "aria-hidden": "true" });
    const hour = lastT != null ? new Date(lastT).getHours() : 12, night = hour < 7 || hour >= 19;
    svg.append(s("rect", { class: "sc-wall", x: 0, y: 0, width: 320, height: 150 }), s("rect", { class: "sc-floor", x: 0, y: 150, width: 320, height: 40 }));
    const win = s("g", { class: "sc-window" + (night ? " night" : "") });
    win.append(s("rect", { x: 22, y: 20, width: 62, height: 48, rx: 4 }), s("path", { d: "M53,20 V68 M22,44 H84" }), s("circle", { class: "sc-sun", cx: night ? 70 : 38, cy: 32, r: 5 }));
    svg.append(win);
    // clock
    const ck = s("g", { class: "sc-clock", transform: "translate(276,34)" }); ck.append(s("circle", { r: 13 }));
    if (lastT != null) {
      const d = new Date(lastT), ma = d.getMinutes() * 6, ha = (d.getHours() % 12) * 30 + d.getMinutes() / 2;
      ck.append(s("line", { class: "hh", x1: 0, y1: 0, x2: 0, y2: -6.5, transform: `rotate(${ha})` }), s("line", { class: "mh", x1: 0, y1: 0, x2: 0, y2: -10, transform: `rotate(${ma})` }), s("title", {}, document.createTextNode("时钟显示最后一条记录的时间 " + fmtAt(lastT))));
    } else ck.append(s("text", { x: 0, y: 4 }, document.createTextNode("?")));
    svg.append(ck);
    // pinned notes on the wall: one per kind of thing on the desk (decor)
    svg.append(s("rect", { class: "sc-pin a", x: 120, y: 26, width: 20, height: 18, rx: 2, transform: "rotate(-4 130 35)" }), s("rect", { class: "sc-pin b", x: 146, y: 22, width: 18, height: 16, rx: 2, transform: "rotate(5 155 30)" }));
    // desk
    svg.append(s("rect", { class: "sc-desk", x: 96, y: 112, width: 200, height: 9, rx: 2 }), s("rect", { class: "sc-leg", x: 104, y: 121, width: 6, height: 36 }), s("rect", { class: "sc-leg", x: 282, y: 121, width: 6, height: 36 }));
    // monitor
    const mon = s("g", { class: "sc-mon" });
    mon.append(s("rect", { class: "sc-mon-f", x: 176, y: 62, width: 66, height: 44, rx: 4 }), s("rect", { class: "sc-screen", x: 180, y: 66, width: 58, height: 34, rx: 2 }),
      s("rect", { class: "sc-stand", x: 205, y: 106, width: 8, height: 6 }));
    for (let i = 0; i < 3; i++) mon.append(s("rect", { class: "sc-line l" + i, x: 185, y: 72 + i * 8, width: 30 + ((i * 13) % 18), height: 3, rx: 1.5 }));
    if (st.key === "ask") mon.append(s("g", { class: "sc-sticky" }, s("rect", { x: 230, y: 58, width: 16, height: 15, rx: 1.5, transform: "rotate(8 238 65)" }), s("text", { x: 238, y: 69.5 }, document.createTextNode("!"))));
    svg.append(mon);
    // keyboard
    svg.append(s("rect", { class: "sc-kbd", x: 186, y: 108, width: 40, height: 4, rx: 1.5 }));
    // paper stack = real number of deliverables (max 9 drawn)
    const stack = s("g", { class: "sc-stack" });
    for (let i = 0; i < sheets; i++) stack.append(s("rect", { x: 254 + (i % 2), y: 108 - i * 2.6, width: 26, height: 3.2, rx: .6 }));
    if (sheets) stack.append(s("title", {}, document.createTextNode(`桌上 ${sheets} 份交付物`)));
    svg.append(stack);
    // mug and plant
    svg.append(s("g", { class: "sc-mug" }, s("rect", { x: 150, y: 100, width: 10, height: 12, rx: 2 }), s("path", { class: "h", d: "M160,103 q5,0 5,4 q0,4 -5,4" }), s("path", { class: "steam", d: "M153,96 q-2,-4 1,-7 M157,96 q-2,-4 1,-7" })));
    svg.append(s("g", { class: "sc-plant" }, s("path", { class: "pot", d: "M106,100 h16 l-2,12 h-12 z" }), s("path", { class: "leaf", d: "M114,100 q-10,-14 -2,-22 M114,100 q2,-16 10,-18 M114,100 q-4,-8 -12,-8" })));
    // chair + robot
    svg.append(s("rect", { class: "sc-chair", x: 122, y: 118, width: 34, height: 6, rx: 2 }), s("rect", { class: "sc-chair", x: 136, y: 124, width: 5, height: 28 }), s("rect", { class: "sc-chair back", x: 118, y: 86, width: 6, height: 36, rx: 2 }));
    const bot = s("g", { class: "sc-bot", transform: "translate(140,116)" });
    const armL = s("g", { class: "arm l" }, s("path", { d: "M-8,-20 L-2,-12" }), s("circle", { cx: -1.5, cy: -11.5, r: 2 }));
    const armR = s("g", { class: "arm r" }, s("path", { d: "M8,-20 L14,-12" }), s("circle", { cx: 14.5, cy: -11.5, r: 2 }));
    bot.append(s("rect", { class: "body", x: -9, y: -26, width: 18, height: 16, rx: 4.5 }), s("circle", { class: "led", cx: 0, cy: -18, r: 2.2 }), armL, armR);
    const headG = s("g", { class: "head" });
    headG.append(s("line", { class: "ant", x1: 0, y1: -40, x2: 0, y2: -46 }), s("circle", { class: "tip", cx: 0, cy: -47.5, r: 2.2 }),
      s("rect", { class: "skull", x: -10, y: -41, width: 20, height: 14, rx: 5 }), s("rect", { class: "visor", x: -7.5, y: -38, width: 15, height: 7, rx: 3.5 }),
      s("circle", { class: "eye", cx: -3.2, cy: -34.5, r: 1.3 }), s("circle", { class: "eye", cx: 3.2, cy: -34.5, r: 1.3 }));
    bot.append(headG);
    // state props
    if (st.key === "ask") bot.append(s("g", { class: "bubble" }, s("rect", { x: 8, y: -66, width: 16, height: 14, rx: 5 }), s("text", { x: 16, y: -55.5 }, document.createTextNode("?"))));
    if (st.key === "bad") bot.append(s("g", { class: "bubble bad" }, s("rect", { x: 8, y: -66, width: 16, height: 14, rx: 5 }), s("text", { x: 16, y: -55.5 }, document.createTextNode("!"))));
    if (st.key === "off") bot.append(s("g", { class: "bubble off" }, s("text", { x: 14, y: -50 }, document.createTextNode("z")), s("text", { x: 20, y: -58 }, document.createTextNode("z"))));
    if (st.key === "done" || st.key === "delivered") bot.append(s("g", { class: "parcel" }, s("rect", { x: -26, y: -16, width: 12, height: 9, rx: 1.2 }), s("path", { d: "M-23.5,-11.5 l2,2 l4,-4" })));
    svg.append(bot);
    // idle props (shown by data-idle via CSS)
    svg.append(s("g", { class: "idle-can" }, s("path", { d: "M100,74 h10 v8 h-10 z M110,76 l6,-4" })), s("g", { class: "idle-plane" }, s("path", { d: "M0,0 l14,5 l-14,5 l3,-5 z" })), s("g", { class: "idle-pen" }, s("rect", { x: -7, y: -1, width: 14, height: 2, rx: 1 })));
    return svg;
  }

  // ---------------------------------------------------------------- sections
  function sec(id, title, ...kids) {
    return h("section", { class: "wd-sec", id: "wd-s-" + id, tabindex: "-1", "aria-labelledby": "wd-h-" + id }, h("h3", { id: "wd-h-" + id }, title), ...kids);
  }
  const missing = (text) => h("p", { class: "wd-missing" }, icon("i-queue", "sm"), text);
  function more(items, first, render, label) {
    const ul = h("ul", { class: "wd-list" });
    let shown = 0;
    const btn = h("button", { class: "wd-more", type: "button" });
    const step = () => {
      const next = items.slice(shown, shown + first);
      for (const it of next) ul.append(render(it));
      shown += next.length;
      if (shown >= items.length) btn.remove(); else btn.textContent = `再显示 ${Math.min(first, items.length - shown)} ${label}（共 ${items.length}）`;
    };
    btn.addEventListener("click", () => { const before = ul.children.length; step(); const f = ul.children[before]; if (f) { const a = f.querySelector("a, button"); if (a) a.focus(); } });
    step();
    return [ul, shown < items.length ? btn : null];
  }

  function secSummary(ctx, list, st, outcome) {
    const kids=[outcome];
    const rv=ctx.review;
    if(rv && st.key==="ask"){
      const facts=h("dl",{class:"wd-review-notes"});
      const seen=new Set([st.line,rv.summary]);
      for(const [key,title] of [["decision","整理的问题"],["recommendation","建议"],["rationale","理由"],["impact","影响"],["evidence","依据"]]){
        const value=rv[key];
        if(typeof value!=="string" || !value.trim() || seen.has(value))continue;
        seen.add(value);
        facts.append(h("dt",{},title),h("dd",{},tidy(value)));
      }
      if(facts.childElementCount)kids.push(facts);
    }
    if(!["ask","bad"].includes(st.key)){
      const line=window.MachIso?.progressText?.(st.line);
      kids.push(h("div",{class:"wd-now s-"+st.key},h("b",{},st.label),
        line?h("span",{},line):null,st.at!=null?h("span",{class:"wd-dim"}," · ",timeEl(st.at)):null));
    }
    const done = list.filter(e => e.author === WORKER && /^status:(done|working)$/.test(e.kind)).slice(-4).reverse();
    if (done.length) kids.push(h("details", {class:"wd-intent"},h("summary",{},"近期执行汇报 · "+done.length+" 条"),h("ul", { class: "wd-list compact" }, done.map(e => h("li", {}, timeEl(e.t), h("span", {}, tidy(window.MachAsk.plain(e.text))))))));
    if (ctx.intent) kids.push(h("details", { class: "wd-intent" }, h("summary", {}, "需求原文"), h("p", {}, tidy(window.MachAsk.plain(ctx.intent)))));
    return sec("sum", "概要", ...kids);
  }

  function secResearch(ctx, cats, report) {
    const kids = [];
    const qs = window.MachAsk.plain(ctx.intent).split(/\n+|(?<=[？?])/).map(t => t.trim()).filter(t => /[？?]$/.test(t) && t.length > 3).slice(0, 5);
    if (qs.length) kids.push(h("div", { class: "wd-card q" }, h("div", { class: "wd-card-h" }, icon("i-user", "sm"), "原文中的问题"), h("ul", {}, qs.map(q => h("li", {}, tidy(clip(q, 160)))))));
    if (!report) {
      kids.push(missing("暂无报告，调研问题、发现和方法暂缺，不作推测。"));
      return sec("res", "调研问题与发现", ...kids);
    }
    let any = false;
    for (const [k, label] of CAT) {
      const sc = cats[k]; if (!sc) continue;
      const pts = points(sc, k === "m" ? 6 : 5); if (!pts.length) continue;
      any = true;
      kids.push(h("div", { class: "wd-card c-" + k }, h("div", { class: "wd-card-h" }, label, h("small", {}, "摘自报告“" + clip(sc.head, 18) + "”")), h("ul", {}, pts.map(p => h("li", {}, p)))));
    }
    if (!any) kids.push(missing("报告未按问题、结论或方法分节，无法单独摘录，请查看完整报告。"));
    return sec("res", "调研问题与发现", ...kids);
  }

  function secSources(src) {
    const kids = [h("p", { class: "wd-hint" }, "“自述已读”依据执行进展和报告中的读取描述，未核验浏览器日志。输入网址、提及和引用单列。本机地址不提供链接。")];
    if (!src.list.length && !src.other.length) { kids.push(missing("记录中无网页来源。")); return sec("src", "站点与参考来源", ...kids); }
    const tag = (x) => x.visited ? h("span", { class: "wd-badge ok" }, icon("i-check", "sm"), "自述已读")
      : h("span", { class: "wd-badge" }, sourceLabel(x));
    const [ul, btn] = more(src.list, 12, (x) => {
      const local = privateHost(x.u.hostname), label = x.u.host + clip(decodeURIComponentSafe(x.u.pathname === "/" ? "" : x.u.pathname), 46)+(x.variant?" · 同路径 "+x.variant:"");
      const proof = x.visits[0];
      return h("li", { class: "wd-src" + (x.visited ? " visited" : "") },
        h("span", { class: "wd-fav", "aria-hidden": "true" }, x.u.hostname.replace(/^www\./, "").slice(0, 1).toUpperCase()),
        h("div", { class: "wd-src-b" },
          local ? h("span", { class: "wd-src-t" }, label, h("small", {}, " 本机地址，未链接")) : h("a", { class: "wd-src-t", href: x.u.href, title: x.u.href }, label, icon("i-external", "sm")),
          proof ? h("span", { class: "wd-proof" }, proof.who, proof.t != null ? " " + fmtAt(proof.t) : "", "：", clip(tidy(proof.text), 110)) : null),
        tag(x));
    }, "个来源");
    kids.push(ul, btn);
    if (src.other.length) kids.push(h("div", { class: "wd-sub-h" }, "其他读取动作（无网址，非网站）"),
      h("ul", { class: "wd-list compact" }, src.other.map(p => h("li", {}, h("span", { class: "wd-dim" }, p.who + (p.t != null ? " " + fmtAt(p.t) : "")), h("span", {}, clip(tidy(plain(p.text.replace(/^\s*[-*]\s+/, ""))), 160))))));
    return sec("src", "站点与参考来源", ...kids);
  }
  function decodeURIComponentSafe(t) { try { return decodeURIComponent(t); } catch { return t; } }

  const KIND_ICON = { image: "i-file", text: "i-file", pdf: "i-file" };
  const fmtSize = (n) => !(n >= 0) ? "" : n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB" : (n / 1048576).toFixed(1) + " MB";
  // "data/<task>/sub/report.md" → "sub/report.md" when it lies in this task's own folder, else "" (another folder)
  function reportRel(task, path) {
    const p = String(path || "").replace(/^homes\/[^/]+\//, ""), pre = "data/" + task + "/";
    return p.startsWith(pre) && !p.slice(pre.length).split("/").includes("..") ? p.slice(pre.length) : "";
  }
  function secFiles(task, ctx, arts, repArt, repRel) {
    const kids = [h("p", { class: "wd-hint" }, "存放在任务资料夹 ", h("code", {}, task + "/"), " 下；经 Mach 本机接口读取，文本已脱敏。网页、表格等原件仅供下载。")];
    if (ctx.reportAvailable) kids.push(h("div", { class: "wd-file report" }, icon("i-board"), h("div", { class: "wd-file-b" }, h("b", {}, "结果报告"), h("small", {}, repRel ? task + "/" + repRel : "位于登记的来源资料夹")),
      h("button", { class: "wd-btn sm", type: "button", on: { click: () => peekReport(task, ctx) } }, "预览"),
      repArt ? h("a", { class: "wd-btn sm ghost", href: repArt.url, "aria-label": "打开原件：" + repRel }, icon("i-external", "sm")) : null));
    if (!arts.length) { kids.push(missing(ctx.reportAvailable ? "除报告外未列出交付文件。" : "该任务未列出交付文件。")); return sec("file", "文件与交付物", ...kids); }
    const folders = new Map();
    for (const a of arts) { const t = String(a.title || ""), i = t.lastIndexOf("/"), f = i > 0 ? t.slice(0, i) : ""; if (!folders.has(f)) folders.set(f, []); folders.get(f).push(a); }
    const listBox = h("div", { class: "wd-files" });
    const draw = (q) => {
      listBox.replaceChildren();
      let total = 0;
      for (const [f, items] of [...folders].sort((a, b) => (a[0] === "") - (b[0] === "") || a[0].localeCompare(b[0]))) {
        const hit = q ? items.filter(a => String(a.title).toLowerCase().includes(q)) : items;
        if (!hit.length) continue; total += hit.length;
        const imgs = hit.filter(a => a.type === "image").length;
        const [ul, btn] = more(hit, 12, (a) => fileRow(task, a), "个文件");
        listBox.append(h("details", { class: "wd-folder", open: folders.size <= 3 || !!q }, h("summary", {}, icon("i-archive", "sm"), h("span", {}, f ? f + "/" : "资料夹根目录"), h("small", {}, `${hit.length} 个${imgs ? "，图片 " + imgs : ""}`)), ul, btn));
      }
      if (!total) listBox.append(missing("未找到匹配的文件。"));
    };
    if (arts.length > 10) {
      const inp = h("input", { type: "search", class: "wd-filter", placeholder: `在 ${arts.length} 个文件中筛选`, "aria-label": "筛选文件", autocomplete: "off", spellcheck: "false" });
      let tm; inp.addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(() => draw(inp.value.trim().toLowerCase()), 120); });
      kids.push(inp);
    }
    draw("");
    kids.push(listBox);
    return sec("file", "文件与交付物", ...kids);
  }
  function fileRow(task, a) {
    const name = String(a.title || ""), base = name.split("/").pop();
    const inline = a.disposition === "inline", canPeek = inline && (a.type === "image" || a.type === "text") && !(a.type === "text" && a.size > 600000);
    return h("li", { class: "wd-file" },
      a.type === "image" ? h("img", { class: "wd-thumb", src: a.url, alt: "", loading: "lazy", decoding: "async", width: 44, height: 32 }) : icon(KIND_ICON[a.type] || "i-file"),
      h("div", { class: "wd-file-b" }, h("b", { title: name }, base), h("small", {}, [a.type === "image" ? "图片" : a.type === "pdf" ? "PDF" : a.type === "text" ? "文本" : "附件", fmtSize(a.size)].filter(Boolean).join(" · "))),
      canPeek ? h("button", { class: "wd-btn sm", type: "button", on: { click: () => peekArtifact(task, a) } }, "预览") : null,
      h("a", { class: "wd-btn sm ghost", href: a.url, download: inline ? null : base, "aria-label": (inline ? "打开原件：" : "下载：") + base }, icon(inline ? "i-external" : "i-download", "sm")));
  }

  function secFlows(task, ctx, flows, list, relIds) {
    const kids = [];
    if (flows.length) {
      kids.push(h("p", { class: "wd-hint" }, "依据记录补录的交接。提出复核不代表对方已查看，对方接收不代表批准或发布。"));
      kids.push(h("ol", { class: "wd-flows" }, flows.map(f => {
        const out = f.fromTask === task, other = out ? f.toTask : f.fromTask, K = FLOW_KIND[f.kind] || [f.kind, ""];
        return h("li", { class: "wd-flow k-" + f.kind + (S.event === f ? " mx-event" : ""), tabindex: S.event === f ? "-1" : null },
          h("div", { class: "wd-flow-route" },
            h("span", { class: "wd-dept d-" + f.fromDept }, icon(DEPT_ICON[f.fromDept] || "i-team", "sm"), deptName(f.fromDept)),
            h("span", { class: "wd-arrow", "aria-label": "到" }, "→"),
            h("span", { class: "wd-dept d-" + f.toDept }, icon(DEPT_ICON[f.toDept] || "i-team", "sm"), deptName(f.toDept)),
            h("span", { class: "wd-badge k" }, K[0]), h("small", { class: "wd-dim" }, K[1])),
          h("p", {}, f.what + "：" + f.says + "。"), h("p", { class: "wd-evi" }, icon("i-link", "sm"), f.evidence),
          h("button", { class: "wd-link", type: "button", on: { click: () => switchTo(other) } }, out ? "前往对方工位：" : "前往来源工位：", h("code", {}, other), icon("i-chev-r", "sm")));
      })));
      // what this task's own record says about the other side (quoted, never upgraded)
      const others = new Set(flows.map(f => f.fromTask === task ? f.toTask : f.fromTask));
      const clues = list.filter(e => [...others].some(o => e.text.includes(o))).slice(-4);
      if (clues.length) kids.push(h("div", { class: "wd-sub-h" }, "交接线索（本任务记录原文，仅供核对，不作为送达依据）"),
        h("ul", { class: "wd-list compact" }, clues.map(e => h("li", {}, timeEl(e.t), h("span", { class: "wd-who" }, who(e.author)), h("span", {}, clip(tidy(W.served(e.text)), 180))))));
    }
    if (relIds.length) {
      kids.push(h("div", { class: "wd-sub-h" }, "任务关系（登记的上下级/来源/关联，不是反馈记录）"),
        h("ul", { class: "wd-list compact" }, relIds.map(id => h("li", {}, h("span", { class: "wd-who" }, id === ctx.parentTaskId ? "上级" : id === ctx.sourceTask ? "来源" : "关联"),
          h("button", { class: "wd-link", type: "button", on: { click: () => switchTo(id) } }, h("code", {}, id), icon("i-chev-r", "sm"))))));
    }
    if (!kids.length) kids.push(missing("未登记与其他组的复核、反馈或接收记录，也未登记任务关系。"));
    return sec("flow", "协作与流向", ...kids);
  }

  const KIND_LABEL = { intent: "需求", call: "待定", note: "备注", supplement: "追加指令", reply: "回复" };
  function secLog(list) {
    if (!list.length) return sec("log", "过程记录", missing("暂无过程记录。"));
    const rows = list.slice().reverse();
    const [ul, btn] = more(rows, 10, (e) => {
      const k = String(e.kind || ""), lab = k.startsWith("status:") ? ({ working: "进展", done: "完成", "needs-decision": "待定", blocked: "受阻", resolved: "已答复", paused: "等待", "captain-held": "待决定", failed: "失败" }[k.slice(7)] || k.slice(7)) : k.startsWith("submission:") ? "你的提交" : k.startsWith("result:") ? "处理结果" : (KIND_LABEL[k] || k || "记录");
      const full = tidy(window.MachAsk.plain(W.served(e.text))), short = clip(full, 220);
      const p = h("p", {}, short);
      return h("li", { class: "wd-ev a-" + (e.author === WORKER ? "w" : e.author === "Firstmate" ? "f" : e.author === "本人" ? "me" : "x") },
        h("div", { class: "wd-ev-h" }, timeEl(e.t), h("span", { class: "wd-who" }, who(e.author)), h("span", { class: "wd-kind" }, lab)),
        p, full.length > short.length ? h("button", { class: "wd-link", type: "button", "aria-expanded": "false", on: { click: (ev) => { const b = ev.currentTarget, openNow = b.getAttribute("aria-expanded") === "true"; p.textContent = openNow ? short : full; b.setAttribute("aria-expanded", String(!openNow)); b.textContent = openNow ? "展开全文" : "收起"; } } }, "展开全文") : null);
    }, "条");
    return sec("log", "过程记录", h("p", { class: "wd-hint" }, "最新在前；已去除内部指令格式和敏感字段。"), ul, btn);
  }

  // ---------------------------------------------------------------- preview pane (inside the desk; Esc closes it first)
  function peekShell(title, sub, openHref) {
    closePeek(true);
    const body = h("div", { class: "wd-peek-b", tabindex: "0" }, h("div", { class: "wd-skel" }), h("div", { class: "wd-skel short" }));
    const pane = h("div", { class: "wd-peek", role: "region", "aria-label": "预览：" + title },
      h("div", { class: "wd-peek-h" }, h("button", { class: "wd-btn sm", type: "button", on: { click: () => closePeek() } }, icon("i-chev-l", "sm"), "返回工位"),
        h("b", { title }, title), sub ? h("small", {}, sub) : null,
        openHref ? h("a", { class: "wd-btn sm ghost", href: openHref, "aria-label": "在新标签页打开原件" }, icon("i-external", "sm"), "原件") : null), body);
    pane._from = document.activeElement;
    panel.append(pane); S.peek = pane;
    requestAnimationFrame(() => { const b = pane.querySelector("button"); if (b) b.focus(); });
    return body;
  }
  function closePeek(silent) {
    const p = S.peek; if (!p) return;
    S.peek = null; p.remove();
    if (!silent && p._from && document.contains(p._from)) p._from.focus();
  }
  async function peekReport(task, ctx) {
    const gen = S.gen, body = peekShell(ctx.title ? "结果报告 · " + clip(ctx.title, 24) : "结果报告", "自动脱敏", "");
    const d = await loadTask(task).catch(() => null);
    if (gen !== S.gen || S.task !== task || !S.peek || !body.isConnected) return;
    body.replaceChildren(d && d.report ? md(d.report) : missing("报告暂时无法读取。"));
  }
  async function peekArtifact(task, a) {
    const gen = S.gen, name = String(a.title || ""), body = peekShell(name.split("/").pop(), name.includes("/") ? name : "", a.url);
    if (a.type === "image") { body.replaceChildren(h("img", { class: "wd-peek-img", src: a.url, alt: name })); return; }
    try {
      const r = await fetch(a.url, { credentials: "same-origin", cache: "no-store", signal: deadline(S.ctrl?.signal) });
      if (gen !== S.gen || S.task !== task || !body.isConnected) return;
      const type = r.headers.get("content-type") || "";
      if (!r.ok || !/^text\/plain/.test(type)) { body.replaceChildren(missing("该文件不支持预览，可在右上角打开原件。")); return; }
      const text = await r.text();
      if (gen !== S.gen || S.task !== task || !body.isConnected) return;
      body.replaceChildren(/\.md$/i.test(name) ? md(text) : h("pre", { class: "wd-raw" }, text.length > 200000 ? text.slice(0, 200000) + "\n…（过长，已截断）" : text));
    } catch (e) { if (gen === S.gen && body.isConnected && e.name !== "AbortError") body.replaceChildren(missing("无法连接 Mach 本机服务。")); }
  }

  // Minimal markdown → DOM. Every piece of source text becomes a text node; links pass the same checks as above.
  function md(src) {
    const root = h("div", { class: "md wd-md" });
    const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n");
    let i = 0, para = [];
    const flush = () => { if (para.length) { root.append(h("p", {}, inline(para.join(" ")))); para = []; } };
    while (i < lines.length) {
      const l = lines[i];
      if (/^```/.test(l)) { flush(); const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; root.append(h("pre", {}, buf.join("\n"))); continue; }
      const hm = /^(#{1,6})\s+(.*)$/.exec(l);
      if (hm) { flush(); root.append(h("h" + Math.min(hm[1].length + 1, 5), {}, inline(hm[2].replace(/\s+#+\s*$/, "")))); i++; continue; }
      if (/^\s*\|.*\|\s*$/.test(l)) {
        flush(); const rows = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { if (!/^\s*\|?\s*:?-{2,}/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim())); i++; }
        const t = h("table", {}, rows.map((r, ri) => h("tr", {}, r.map(c => h(ri === 0 ? "th" : "td", {}, inline(c))))));
        root.append(h("div", { class: "wd-tbl" }, t)); continue;
      }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
        flush(); const ordered = /^\s*\d/.test(l), ul = h(ordered ? "ol" : "ul");
        while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) { ul.append(h("li", {}, inline(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, "")))); i++; }
        root.append(ul); continue;
      }
      if (/^>\s?/.test(l)) { flush(); root.append(h("blockquote", {}, inline(l.replace(/^>\s?/, "")))); i++; continue; }
      if (!l.trim()) { flush(); i++; continue; }
      para.push(l.trim()); i++;
    }
    flush();
    return root;
  }
  function inline(t) {
    const out = [], re = /(`[^`]+`)|(\*\*[^*]+\*\*)|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>"'（）()\[\]【】，。；、`*]+)/g;
    let last = 0, m;
    while ((m = re.exec(t))) {
      if (m.index > last) out.push(t.slice(last, m.index));
      if (m[1]) out.push(h("code", {}, m[1].slice(1, -1)));
      else if (m[2]) out.push(h("strong", {}, m[2].slice(2, -2)));
      else { const label = m[3] || m[5], url = m[4] || m[5], w = safeWeb(url); out.push(w && !privateHost(w.hostname) ? h("a", { href: w.href }, label) : label); }
      last = m.index + m[0].length;
    }
    if (last < t.length) out.push(t.slice(last));
    return out;
  }

  // visitProof is pure (text in, boolean out) and exported only so the isolated tests can check it
  window.MachDesk = Object.freeze({ open, close, flows: FLOWS, visitProof, materialHint });
})();
