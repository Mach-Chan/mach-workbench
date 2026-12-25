/* Mach — full task conversation layer.
   window.MachChat.open(taskId) builds a full-screen reading layer over the page:
   the task's real conversation (GET /api/conversation), its task record (GET /api/context,
   shown apart and labelled as a record, never as conversation), find, copy, refresh, paging
   back through all history, and a composer that sends an ordinary follow-up message
   (POST /api/messages). A follow-up is not an approval, not an answer to a pending decision and
   authorizes nothing; the page shows only the delivery state the server reports.
   Text is always set with textContent; no HTML from the server is ever parsed. */
(function () {
  "use strict";
  if (window.MachChat) return;

  const SVG = "http://www.w3.org/2000/svg";
  const ICONS = {
    back: ["M9.75 3.75 5.5 8l4.25 4.25"],
    search: ["M11.45 7.1a4.35 4.35 0 1 1-8.7 0 4.35 4.35 0 0 1 8.7 0z", "m10.35 10.35 3.15 3.15"],
    refresh: ["M13.1 8.5A5.15 5.15 0 1 1 11.6 4.4", "M12.25 1.9v2.85H9.4"],
    up: ["m3.75 9.75 4.25-4.25 4.25 4.25"],
    down: ["m3.75 6.25 4.25 4.25 4.25-4.25"],
    send: ["M13.75 2.25 2.25 6.9l4.6 2.25 2.25 4.6z", "M13.75 2.25 6.85 9.15"],
    copy: ["M5.75 5.75h6.5a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-6.5a1 1 0 0 1-1-1v-6.5a1 1 0 0 1 1-1z", "M2.75 10.25v-6.5a1 1 0 0 1 1-1h6.5"],
    check: ["m3.5 8.4 2.9 2.9 6.1-6.6"],
    x: ["m4.5 4.5 7 7M11.5 4.5l-7 7"],
    alert: ["M7.13 2.5a1 1 0 0 1 1.74 0l5.2 9.25a1 1 0 0 1-.87 1.5H2.8a1 1 0 0 1-.87-1.5z", "M8 6.25v3M8 11.1v.02"],
    flag: ["M3.5 14V2.5", "M3.5 3h8.25l-1.75 3 1.75 3H3.5"],
    doc: ["M4.25 1.75h5.1l3.4 3.4v8.1a1 1 0 0 1-1 1h-7.5a1 1 0 0 1-1-1v-10.5a1 1 0 0 1 1-1z", "M9.1 1.85v3.4h3.5M5.75 8.25h4.5M5.75 10.75h3"],
    terminal: ["M3.25 2.75h9.5a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5h-9.5a1.5 1.5 0 0 1-1.5-1.5v-7.5a1.5 1.5 0 0 1 1.5-1.5z", "m4.75 6.25 1.9 1.75-1.9 1.75M8.25 10h3"],
  };
  const ROLE_NAME = { captain: "本人", firstmate: "Firstmate", user: "终端输入", desk: "Mach", marker: "" };
  const DELIVERY = {
    queued: ["已送达 Firstmate 收件箱，等待处理", "wait"], unannounced: ["已保存，但尚未通知 Firstmate", "warn"],
    read: ["Firstmate 已读", "wait"], replied: ["Firstmate 已回复", "ok"], recorded: ["Firstmate 已记录", "ok"],
    accepted: ["Firstmate 已接单", "ok"], "accepted-unverified": ["Firstmate 已回复接单，任务清单中未找到", "warn"], refused: ["Firstmate 未接受", "bad"],
    "result-doing": ["处理中", "wait"], "result-done": ["已完成", "ok"], "result-none": ["无须操作", "ok"], "result-failed": ["未完成", "bad"],
  };

  // ---------------------------------------------------------------- tiny DOM helpers
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : String(v));
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
    return n;
  }
  function icon(name, cls) {
    const s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 16 16"); s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false");
    s.setAttribute("class", "mc-i" + (cls ? " " + cls : ""));
    for (const d of ICONS[name] || []) { const p = document.createElementNS(SVG, "path"); p.setAttribute("d", d); s.append(p); }
    return s;
  }
  const pad = n => String(n).padStart(2, "0");
  function dayKey(iso) { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function dayLabel(iso) {
    const d = new Date(iso), now = new Date();
    const y = new Date(now); y.setDate(now.getDate() - 1);
    const wk = "日一二三四五六"[d.getDay()];
    if (dayKey(iso) === dayKey(now.toISOString())) return `今天 · ${d.getMonth() + 1}月${d.getDate()}日 周${wk}`;
    if (dayKey(iso) === dayKey(y.toISOString())) return `昨天 · ${d.getMonth() + 1}月${d.getDate()}日 周${wk}`;
    return `${d.getFullYear() !== now.getFullYear() ? d.getFullYear() + "年" : ""}${d.getMonth() + 1}月${d.getDate()}日 周${wk}`;
  }
  const hm = iso => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const full = iso => { const d = new Date(iso); return `${dayKey(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

  // ---------------------------------------------------------------- markdown-lite (DOM only)
  function inline(text, into) {
    const re = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]{1,300}\]\([^)\s]{1,500}\))/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) into.append(text.slice(last, m.index));
      if (m[1]) into.append(el("code", { text: m[1].slice(1, -1) }));
      else if (m[2]) into.append(el("strong", { text: m[2].slice(2, -2) }));
      else { const t = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(m[3]); into.append(el("span", { class: "mc-link", title: t[2], text: t[1] })); }
      last = re.lastIndex;
    }
    if (last < text.length) into.append(text.slice(last));
    return into;
  }
  function markdown(src) {
    const root = el("div", { class: "mc-md" });
    const lines = src.replace(/\r\n?/g, "\n").split("\n");
    let i = 0, para = [];
    const flush = () => { if (para.length) { root.append(inline(para.join("\n"), el("p"))); para = []; } };
    while (i < lines.length) {
      const l = lines[i];
      const fence = /^\s*(```+|~~~+)\s*([\w+.-]*)\s*$/.exec(l);
      if (fence) {
        flush();
        const body = []; i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
        i++;
        const codeText = body.join("\n");
        const cp = el("button", { class: "mc-code-copy", type: "button", "aria-label": "复制代码", title: "复制代码" }, icon("copy"), el("span", { text: "复制" }));
        cp.addEventListener("click", async () => {
          const ok = await copyText(codeText);
          cp.replaceChildren(icon(ok ? "check" : "x"), el("span", { text: ok ? "已复制" : "复制失败" })); cp.classList.toggle("done", ok);
          setTimeout(() => { cp.replaceChildren(icon("copy"), el("span", { text: "复制" })); cp.classList.remove("done"); }, 1400);
        });
        root.append(el("div", { class: "mc-codeblock" },
          el("div", { class: "mc-code-h" }, el("span", { class: "mc-code-lang", text: fence[2] || "代码" }), cp),
          el("pre", { class: "mc-code", "data-lang": fence[2] || null, tabindex: "0", "aria-label": `${fence[2] || ""} 代码块，可横向滚动` }, el("code", { text: codeText }))));
        continue;
      }
      if (/^\s*$/.test(l)) { flush(); i++; continue; }
      const h = /^(#{1,4})\s+(.+)$/.exec(l);
      if (h) { flush(); root.append(inline(h[2], el(`h${Math.min(4, h[1].length + 2)}`))); i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); root.append(el("hr")); i++; continue; }
      if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
        flush();
        const row = s => s.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
        // column alignment from the separator row (---: right, :---: centre), as classes (CSP)
        const align = row(lines[i + 1]).map(c => (/^:-+:$/.test(c) ? "mc-ac" : /^-+:$/.test(c) ? "mc-ar" : null));
        const table = el("table"), thead = el("thead"), tbody = el("tbody");
        thead.append(el("tr", null, row(l).map((c, k) => inline(c, el("th", { class: align[k] })))));
        i += 2;
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) tbody.append(el("tr", null, row(lines[i++]).map((c, k) => inline(c, el("td", { class: align[k] })))));
        table.append(thead, tbody);
        root.append(el("div", { class: "mc-table", tabindex: "0", "aria-label": "表格，可横向滚动" }, table));
        continue;
      }
      if (/^\s*>/.test(l)) {
        flush();
        const q = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ""));
        root.append(inline(q.join("\n"), el("blockquote")));
        continue;
      }
      const li = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(l);
      if (li) {
        flush();
        const ordered = /\d/.test(li[2]);
        const list = el(ordered ? "ol" : "ul");
        if (ordered && li[2] !== "1." && li[2] !== "1)") list.setAttribute("start", parseInt(li[2], 10));
        while (i < lines.length) {
          const m = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(lines[i]);
          if (m && /\d/.test(m[2]) === ordered) {
            const nested = m[1].length >= 2;
            const t = m[3].replace(/^\[( |x|X)\]\s+/, (_, c) => (c.trim() ? "☑ " : "☐ "));
            list.append(inline(t, el("li", { class: nested ? "mc-nested" : null })));
            i++;
          } else if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && list.lastChild) {
            list.lastChild.append("\n" + lines[i].trim()); i++;
          } else break;
        }
        root.append(list);
        continue;
      }
      para.push(l); i++;
    }
    flush();
    return root;
  }

  // ---------------------------------------------------------------- network
  let csrf = null;
  // A request that is never answered must not stop the conversation from refreshing for good.
  function deadline() {
    const c = new AbortController();
    setTimeout(() => c.abort(new Error("timeout")), 30000);
    return c.signal;
  }
  async function session(force) {
    if (csrf && !force) return csrf;
    const r = await fetch("/api/session", { credentials: "same-origin", cache: "no-store", signal: deadline() });
    if (!r.ok) throw new Error("会话初始化失败");
    csrf = (await r.json()).csrf;
    return csrf;
  }
  async function getJson(url) {
    let r;
    try { r = await fetch(url, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" }, signal: deadline() }); }
    catch { return { status: 0, body: { error: "无法连接 Mach 本机服务" } }; }
    let body = null; try { body = await r.json(); } catch { body = { error: "返回内容无法解析" }; }
    return { status: r.status, body };
  }
  async function postJson(url, payload, again) {
    let token;
    try { token = await session(false); } catch { return { status: 0, body: { ok: false, error: "无法连接 Mach 本机服务", retry: "resubmit" } }; }
    let r;
    try {
      r = await fetch(url, { method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Desk-CSRF": token, Accept: "application/json" }, body: JSON.stringify(payload), signal: deadline() });
    } catch { return { status: 0, body: { ok: false, error: "网络中断，无法确认消息是否送达；重试沿用同一编号，不会重复投递", retry: "resubmit" } }; }
    let body = null; try { body = await r.json(); } catch { body = { ok: false, error: "返回内容无法解析" }; }
    if (r.status === 403 && body && body.retry === "reload" && !again) { await session(true).catch(() => {}); return postJson(url, payload, true); }
    return { status: r.status, body };
  }
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map(x => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const ta = el("textarea", { class: "mc-offscreen", readonly: true }); ta.value = text;
    document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {}
    ta.remove();
    return ok;
  }

  // ---------------------------------------------------------------- state
  // Unsent text stays in this tab (memory + sessionStorage, 24 hours at most), one entry per task.
  const drafts = new Map();          // task -> unsent text (kept across close/open and reload)
  const pendingSend = new Map();     // task -> { rid, text } of the last unconfirmed send
  const flying = new Set();          // tasks with a send whose answer is not back yet
  const TASK = /^[a-z0-9][a-z0-9._-]{0,79}$/;
  const KEEP = "mach.chat.drafts.v1", KEEP_MS = 24 * 3600e3;
  let kept = {};                     // what sessionStorage holds: task -> { at, text, rid, sent }
  function keep() {
    const next = {}, now = Date.now();
    for (const [task, text] of drafts) {
      if (!text.trim()) continue;
      const p = pendingSend.get(task), old = kept[task], rid = p ? p.rid : null, sent = p ? p.text : null;
      next[task] = old && old.text === text && old.rid === rid && old.sent === sent ? old : { at: now, text, rid, sent };
    }
    kept = next;
    try { if (Object.keys(next).length) sessionStorage.setItem(KEEP, JSON.stringify(next)); else sessionStorage.removeItem(KEEP); } catch {}
  }
  function setDraft(task, text) { if (text.trim()) drafts.set(task, text); else drafts.delete(task); keep(); }
  try {
    const now = Date.now(), str = v => typeof v === "string" && v.length <= 4000;
    for (const [task, r] of Object.entries(JSON.parse(sessionStorage.getItem(KEEP) || "null") || {})) {
      if (!TASK.test(task) || !r || !str(r.text) || !(r.at > now - KEEP_MS && r.at < now + 60000)) continue;
      drafts.set(task, r.text);
      const again = str(r.sent) && /^desk-[a-z0-9-]{8,64}$/.test(r.rid || "");
      if (again) pendingSend.set(task, { rid: r.rid, text: r.sent });
      kept[task] = { at: r.at, text: r.text, rid: again ? r.rid : null, sent: again ? r.sent : null };
    }
    keep();
  } catch {}
  // The message is saved on the other side: drop its draft, but never what was typed after sending it.
  function delivered(task, p) {
    if (pendingSend.get(task) && pendingSend.get(task).rid === p.rid) pendingSend.delete(task);
    const box = S && S.task === task ? S.ui.ta : null;
    const untouched = (box ? box.value : drafts.get(task) || "").trim() === p.text;
    if (untouched) { drafts.delete(task); if (box) { box.value = ""; grow(); } }
    keep();
    return untouched;
  }
  let S = null;                      // the open layer
  let returnFocus = null;

  function build(task) {
    const root = el("div", { class: "mc", role: "dialog", "aria-modal": "true", "aria-labelledby": "mc-title", "data-mach-chat": task });
    const back = el("button", { class: "mc-back", type: "button", "aria-label": "关闭对话，返回 (Esc)", title: "返回 (Esc)", onclick: () => close() }, icon("back"), el("span", { text: "返回" }));
    const title = el("h2", { id: "mc-title", class: "mc-title", text: task });
    const sub = el("div", { class: "mc-sub" }, el("span", { class: "mc-id", text: task }));
    const tabChat = el("button", { class: "mc-tab", type: "button", role: "tab", "aria-selected": "true", text: "对话", onclick: () => setTab("chat") });
    const tabRec = el("button", { class: "mc-tab", type: "button", role: "tab", "aria-selected": "false", text: "任务记录", onclick: () => setTab("record") });
    const q = el("input", { class: "mc-q", type: "search", placeholder: "在对话中查找", autocomplete: "off", spellcheck: "false", "aria-label": "在对话中查找 (⌘F)" });
    const qn = el("span", { class: "mc-qn", "aria-live": "polite" });
    const qPrev = el("button", { class: "mc-icon", type: "button", "aria-label": "上一个匹配 (⇧↵)", title: "上一个 (⇧↵)", onclick: () => step(-1) }, icon("up"));
    const qNext = el("button", { class: "mc-icon", type: "button", "aria-label": "下一个匹配 (↵)", title: "下一个 (↵)", onclick: () => step(1) }, icon("down"));
    const find = el("label", { class: "mc-find" }, icon("search", "mc-find-i"), q, qn, qPrev, qNext);
    const copyAll = el("button", { class: "mc-icon", type: "button", "aria-label": "复制已载入的全部对话", title: "复制已载入的全部对话", onclick: () => copyAllLoaded() }, icon("copy"));
    const refresh = el("button", { class: "mc-icon", type: "button", "aria-label": "刷新 (R)", title: "刷新", onclick: () => refreshLatest(true) }, icon("refresh"));
    const bar = el("header", { class: "mc-bar" },
      back, el("div", { class: "mc-head" }, title, sub),
      el("div", { class: "mc-tabs", role: "tablist", "aria-label": "视图" }, tabChat, tabRec),
      el("div", { class: "mc-tools" }, find, copyAll, refresh));
    const notes = el("div", { class: "mc-notes" });
    const top = el("div", { class: "mc-top" });
    const list = el("div", { class: "mc-list", role: "log", "aria-label": "对话", "aria-live": "off" });
    const thread = el("div", { class: "mc-thread" }, notes, top, list);
    const scroll = el("div", { class: "mc-scroll", tabindex: "-1" }, thread);
    const newPill = el("button", { class: "mc-new", type: "button", hidden: true, onclick: () => toBottom(true) }, icon("down"), el("span", { text: "有新消息" }));
    const record = el("div", { class: "mc-scroll mc-record", tabindex: "-1", hidden: true }, el("div", { class: "mc-thread" }));
    const ta = el("textarea", { class: "mc-ta", rows: "1", maxlength: "4000", placeholder: "向该任务发送后续消息…", "aria-label": "后续消息" });
    const sendBtn = el("button", { class: "mc-send", type: "button", "aria-label": "发送 (⌘↵)", title: "发送 (⌘↵)", disabled: true }, icon("send"));
    const status = el("div", { class: "mc-status", role: "status", "aria-live": "polite" });
    const ask = el("div", { class: "mc-ask", role: "note", hidden: true });
    const compose = el("footer", { class: "mc-compose" },
      ask,
      el("div", { class: "mc-box" }, ta, sendBtn),
      el("div", { class: "mc-compose-f" },
        el("span", { class: "mc-rule", title: "普通后续消息，由 Firstmate 转达；不是审批，也不是对待定事项的答复，不会自动执行。", text: "由 Firstmate 转达的普通消息，不是审批或答复，不会自动执行" }),
        status,
        el("span", { class: "mc-kbd", "aria-hidden": "true" }, el("kbd", { text: "⌘" }), el("kbd", { text: "↵" }), el("span", { text: "发送" }))));
    root.append(bar, el("div", { class: "mc-body" }, scroll, newPill, record), compose);
    return { root, title, sub, tabChat, tabRec, q, qn, scroll, notes, top, list, newPill, record, ta, sendBtn, status, compose, ask };
  }

  // ---------------------------------------------------------------- rendering
  function meta(m) {
    const who = m.role === "assistant" ? (m.author || "助手") : m.author || ROLE_NAME[m.role] || "";
    const bits = [el("span", { class: "mc-who", text: who })];
    if (m.source) bits.push(el("span", { class: "mc-src", text: window.MachWords.served(m.source) }));
    if (m.model) bits.push(el("span", { class: "mc-src", text: m.model }));
    if (m.phase) bits.push(el("span", { class: "mc-src", text: m.phase }));
    if (m.at) bits.push(el("time", { class: "mc-time", datetime: m.at, title: full(m.at), text: hm(m.at) }));
    return el("div", { class: "mc-meta" }, bits);
  }
  function deliveryTag(d) {
    if (!d) return null;
    const known = d.state && DELIVERY[d.state];
    const text = known ? known[0] + (/^result-/.test(d.state) && d.label ? "：" + d.label : "") : d.label || d.state;
    return text ? el("span", { class: `mc-dlv ${known ? known[1] : "wait"}`, title: window.MachWords.served(d.label), text }) : null;
  }
  function actions(m) {
    const b = el("button", { class: "mc-act", type: "button", "aria-label": "复制消息", title: "复制" }, icon("copy"));
    b.addEventListener("click", async () => {
      const ok = await copyText(m.text || "");
      b.replaceChildren(icon(ok ? "check" : "x")); b.classList.toggle("done", ok);
      setTimeout(() => { b.replaceChildren(icon("copy")); b.classList.remove("done"); }, 1400);
    });
    return el("div", { class: "mc-acts" }, b);
  }
  function renderMsg(m) {
    if (m.role === "marker") return el("div", { class: "mc-marker", "data-id": m.id }, el("span", { text: m.text }), m.at ? el("time", { datetime: m.at, title: full(m.at), text: hm(m.at) }) : null);
    const asks = window.MachAsk?.parse(m.text); // a question written with marks reads better as lines
    const body = m.role === "assistant" && !asks ? markdown(m.text || "") : el("div", { class: "mc-plain", text: asks ? window.MachAsk.plain(m.text) : m.text || "" });
    body.classList.add("mc-text");
    const kids = [meta(m), body];
    if (m.note) kids.push(el("div", { class: "mc-note", text: m.note }));
    if (m.truncated) kids.push(el("div", { class: "mc-note", text: "消息过长，仅显示开头部分。" }));
    if (m.delivery) kids.push(el("div", { class: "mc-foot" }, deliveryTag(m.delivery)));
    if (m.local) kids.push(el("div", { class: "mc-foot" }, el("span", { class: `mc-dlv ${m.local.tone}`, text: m.local.text })));
    const cls = `mc-msg mc-${m.role}${m.kind ? " mc-k-" + m.kind : ""}${m.local ? " mc-local" : ""}`;
    const avatar = m.role === "assistant" ? el("span", { class: `mc-av ${/codex/i.test(m.author || "") ? "codex" : "claude"}`, "aria-hidden": "true", text: /codex/i.test(m.author || "") ? "Cx" : "C" })
      : m.role === "firstmate" ? el("span", { class: "mc-av fm", "aria-hidden": "true" }, icon("flag"))
      : m.role === "user" ? el("span", { class: "mc-av term", "aria-hidden": "true" }, icon("terminal")) : null;
    return el("article", { class: cls, "data-id": m.id }, avatar, el("div", { class: "mc-card" }, kids, actions(m)));
  }

  function renderNotes() {
    const d = S.data;
    const n = S.ui.notes;
    n.replaceChildren();
    if (!d) return;
    for (const g of d.gaps || []) n.append(el("div", { class: "mc-gap", role: "note" }, icon("alert"), el("span", { text: g.text })));
    if (d.scope) n.append(el("p", { class: "mc-scope", text: d.scope }));
  }

  function renderTop() {
    const t = S.ui.top;
    t.replaceChildren();
    if (!S.data) return;
    if (S.loadingOlder) t.append(el("div", { class: "mc-loading", text: "正在载入更早的消息…" }));
    else if (S.nextBefore) {
      t.append(el("button", { class: "mc-older", type: "button", onclick: () => loadOlder() }, icon("up"), el("span", { text: `载入更早的消息（剩余 ${S.from} 条）` })),
        el("button", { class: "mc-older ghost", type: "button", onclick: () => loadAll() }, el("span", { text: "载入全部" })));
    } else if (S.msgs.length) t.append(el("div", { class: "mc-start", text: "已显示该任务最早的记录" }));
  }

  function renderList() {
    const list = S.ui.list;
    const frag = document.createDocumentFragment();
    let day = null, sess = null, untimedHead = false, prev = null;
    const sessions = new Map((S.data && S.data.sessions || []).map(s => [s.id, s]));
    for (const m of S.msgs) {
      let broke = false;
      if (!m.at && !untimedHead) { frag.append(el("div", { class: "mc-day" }, el("span", { text: "任务记录原文（未注明时间）" }))); untimedHead = true; broke = true; }
      if (m.at && dayKey(m.at) !== day) { day = dayKey(m.at); frag.append(el("div", { class: "mc-day" }, el("span", { text: dayLabel(m.at) }))); broke = true; }
      if (m.session && m.session !== sess) {
        sess = m.session; broke = true;
        const s = sessions.get(m.session);
        frag.append(el("div", { class: "mc-session" }, icon("terminal"),
          el("span", { title: `会话 ${s ? s.id : m.session}`, text: s ? `${s.engine} 会话 ${String(s.id).slice(0, 8)}${s.model ? " · " + s.model : ""}` : `会话 ${String(m.session).slice(0, 8)}` }),
          s && s.proof ? el("span", { class: "mc-proof", title: "该会话归属本任务的依据", text: `依据：${s.proof}` }) : null));
      }
      const node = renderMsg(m);
      // consecutive replies from the same speaker within a few minutes read as one block
      if (!broke && prev && m.role !== "marker" && prev.role === m.role && prev.author === m.author && (prev.source || "") === (m.source || "") &&
          m.at && prev.at && Date.parse(m.at) - Date.parse(prev.at) < 5 * 60000 && !m.delivery && !m.local) node.classList.add("mc-cont");
      frag.append(node);
      prev = m;
    }
    if (!S.msgs.length && S.data) {
      frag.append(el("div", { class: "mc-empty" }, el("span", { class: "mc-empty-i" }, icon("doc")), el("b", { text: "暂无可显示的对话" }),
        el("span", { text: "原因见上方，原始记录见“任务记录”。" }),
        el("div", { class: "mc-empty-acts" }, el("button", { class: "mc-btn", type: "button", onclick: () => setTab("record") }, "查看任务记录"))));
    }
    // Fold only an earlier contiguous prefix. Keep recent context, explicit
    // questions, local drafts and delivery warnings visible. Search and the
    // existing load-older controls still reach every loaded message.
    let cut=Math.max(0,S.msgs.length-5);
    const protectedAt=S.msgs.findIndex(m=>m.local || m.delivery || /needs-decision|pending|blocked/.test(m.kind || "") || /[？?]\s*$/.test(m.text || ""));
    if(protectedAt>=0)cut=Math.min(cut,protectedAt);
    if(cut>=2) {
      const me=S, prior=el("details",{class:"mc-earlier"},el("summary",{text:"较早对话 · "+cut+" 条"}));
      prior.open=!!(S.expandEarlier || S.query);
      prior.addEventListener("toggle",()=>{if(prior.isConnected && me===S)S.expandEarlier=prior.open;});
      while(cut>0 && frag.firstChild) {
        const node=frag.firstChild;
        if(node.hasAttribute("data-id"))cut--;
        prior.append(node);
      }
      frag.prepend(prior);
    }
    list.replaceChildren(frag);
    if (S.query) highlight(false);
  }

  function renderHead() {
    const d = S.data;
    if (!d) return;
    S.ui.title.textContent = d.title || S.task;
    document.title = `${d.title || S.task} · 对话 · Mach`;
    const bits = [el("span", { class: "mc-id", text: S.task })];
    if (d.engine) bits.push(el("span", { class: "mc-chip", text: d.engine }));
    const ns = (d.sessions || []).length;
    if (ns) bits.push(el("span", { class: "mc-chip", text: `${ns} 段会话` }));
    bits.push(el("span", { class: `mc-chip ${d.status === "ok" ? "ok" : d.status === "partial" ? "warn" : "mute"}`, text: d.status === "ok" ? "已证实归属" : d.status === "partial" ? "部分可读" : "未找到对话" }));
    if (d.live === false) bits.push(el("span", { class: "mc-chip mute", text: "任务已结束" }));
    if (S.page) bits.push(el("span", { class: "mc-count", text: `共 ${S.page.total} 条` }));
    S.ui.sub.replaceChildren(...bits);
  }

  // ---------------------------------------------------------------- loading & paging
  function nearBottom() { const s = S.ui.scroll; return s.scrollHeight - s.scrollTop - s.clientHeight < 120; }
  function toBottom(smooth) { const s = S.ui.scroll; s.scrollTo({ top: s.scrollHeight, behavior: smooth ? "smooth" : "auto" }); S.ui.newPill.hidden = true; }

  function apply(body, mode) {
    // mode: "replace" | "older" | "latest"
    const incoming = body.messages || [];
    const locals = S.msgs.filter(m => m.local);
    if (mode === "older") {
      const have = new Set(S.msgs.map(m => m.id));
      S.msgs = incoming.filter(m => !have.has(m.id)).concat(S.msgs);
      S.nextBefore = body.page.nextBefore; S.from = body.page.from;
    } else if (mode === "latest" && S.msgs.length && incoming.length && S.msgs.some(m => m.id === incoming[0].id)) {
      const cut = S.msgs.findIndex(m => m.id === incoming[0].id);
      S.msgs = S.msgs.slice(0, cut).filter(m => !m.local).concat(incoming);
    } else {
      S.msgs = incoming.slice();
      S.nextBefore = body.page.nextBefore; S.from = body.page.from;
    }
    // a locally confirmed send stays until the server's own record of that request arrives
    for (const l of locals) if (!S.msgs.some(m => !m.local && m.requestId === l.requestId)) S.msgs.push(l);
    // sent before a reload or a lost connection, and in the record after all: not waiting to be sent
    const p = pendingSend.get(S.task);
    if (p && !flying.has(S.task) && incoming.some(m => m.requestId === p.rid)) { delivered(S.task, p); S.ui.sendBtn.disabled = !S.ui.ta.value.trim(); }
    S.data = body; S.page = body.page;
  }

  // A decision waiting on the user for exactly this task, from the live to-do list (GET /api/alerts:
  // current, actionable cards only), never inferred from old record events. One card and a complete
  // list → that card's answer box; several, or an incomplete list → the to-do list; none or an
  // unreadable list → nothing. The follow-up composer below stays an ordinary message.
  async function loadAsk() {
    if (!S) return;
    const me = S, task = S.task;
    const { status, body } = await getJson("/api/alerts");
    if (S !== me) return;
    const box = S.ui.ask;
    const items = status === 200 && body && Array.isArray(body.items)
      ? body.items.filter(x => x && x.id === task && typeof x.key === "string" && x.key) : [];
    if (!items.length) { box.hidden = true; box.replaceChildren(); return; }
    const one = items.length === 1 && body.complete === true;
    const href = one ? `#/inbox/${encodeURIComponent(items[0].key)}?reply=1` : "#/inbox";
    const text = one ? "该任务有 1 件待答复事项" : items.length > 1 ? `该任务有 ${items.length} 件待处理事项` : "该任务可能有待处理事项";
    box.replaceChildren(icon("flag"), el("span", { class: "mc-ask-t", text }),
      el("button", { class: "mc-btn primary sm", type: "button", "data-href": href, onclick: () => { close(false); location.hash = href; } }, one ? "答复" : "待我处理"));
    box.hidden = false;
  }

  async function loadFirst() {
    loadAsk();
    const me = S, task = S.task;   // replies land only in the layer that asked (not a later one)
    S.ui.list.replaceChildren(el("div", { class: "mc-loading big", text: "正在读取对话…" }));
    const { status, body } = await getJson(`/api/conversation?task=${encodeURIComponent(task)}`);
    if (S !== me) return;
    if (status !== 200 || !body || body.ok === false) return fail(status, body);
    apply(body, "replace");
    renderHead(); renderNotes(); renderTop(); renderList();
    S.stick = true;
    requestAnimationFrame(() => { if (!S) return; toBottom(false); setTimeout(() => { if (S) S.ready = true; }, 300); });
    schedule();
  }
  function fail(status, body) {
    const msg = status === 503 ? "完整对话模块正在接入，请稍后重试。" : status === 404 ? "未找到该登记任务。" : (body && body.error) || "对话读取失败。";
    S.ui.list.replaceChildren(el("div", { class: "mc-empty bad", role: "alert" }, el("span", { class: "mc-empty-i" }, icon("alert")), el("b", { text: "暂时无法读取对话" }), el("span", { text: msg }),
      el("div", { class: "mc-empty-acts" },
        el("button", { class: "mc-btn primary", type: "button", onclick: () => loadFirst() }, icon("refresh"), "重试"),
        el("button", { class: "mc-btn", type: "button", onclick: () => setTab("record") }, "查看任务记录"))));
  }
  async function loadOlder() {
    if (!S || !S.nextBefore || S.loadingOlder) return false;
    S.expandEarlier=true;
    const me = S, task = S.task, sc = S.ui.scroll, h0 = sc.scrollHeight, t0 = sc.scrollTop;
    S.loadingOlder = true; renderTop();
    const { status, body } = await getJson(`/api/conversation?task=${encodeURIComponent(task)}&before=${encodeURIComponent(S.nextBefore)}`);
    if (S !== me) return false;
    S.loadingOlder = false;
    if (status !== 200 || !body || body.ok === false) {
      if (status === 400) { await refreshLatest(false, true); return false; } // the cursor went stale: start over from the newest
      renderTop(); S.ui.top.prepend(el("div", { class: "mc-gap", text: (body && body.error) || "更早的消息载入失败" })); return false;
    }
    apply(body, "older"); renderHead(); renderTop(); renderList();
    sc.scrollTop = t0 + (sc.scrollHeight - h0);
    return true;
  }
  async function loadAll() {
    for (let i = 0; i < 200 && S && S.nextBefore; i++) if (!(await loadOlder())) break;
  }
  async function refreshLatest(manual, hard) {
    if (!S) return;
    const me = S, task = S.task, stick = nearBottom();
    loadAsk();
    const { status, body } = await getJson(`/api/conversation?task=${encodeURIComponent(task)}`);
    if (S !== me) return;
    if (status !== 200 || !body || body.ok === false) { if (manual) setStatus((body && body.error) || "刷新失败", "bad"); return; }
    const before = S.msgs.length && S.msgs[S.msgs.length - 1].id;
    apply(body, hard ? "replace" : "latest");
    renderHead(); renderNotes(); renderTop(); renderList();
    const after = S.msgs.length && S.msgs[S.msgs.length - 1].id;
    if (stick || manual) toBottom(!manual); else if (after !== before) S.ui.newPill.hidden = false;
    if (manual) setStatus("已刷新", "mute", 1600);
  }
  function schedule() {
    clearTimeout(S.timer);
    S.timer = setTimeout(async () => {
      if (!S) return;
      // text being selected in the conversation is left alone, for three rounds (a minute) at most
      const sel = getSelection(), busy = !sel.isCollapsed && S.ui.list.contains(sel.anchorNode);
      S.waited = busy ? (S.waited || 0) + 1 : 0;
      if (S.waited > 3) S.waited = 0;
      if (!document.hidden && S.tab === "chat" && !S.query && !S.waited) await refreshLatest(false);
      if (S) schedule();
    }, 20000);
  }

  // ---------------------------------------------------------------- find
  function clearMarks() {
    for (const m of S.ui.list.querySelectorAll("mark.mc-hit")) { const p = m.parentNode; p.replaceChild(document.createTextNode(m.textContent), m); p.normalize(); }
    S.hits = []; S.hit = -1;
  }
  function highlight(jump) {
    clearMarks();
    const q = S.query;
    if (!q) { S.ui.qn.textContent = ""; return; }
    const prior=S.ui.list.querySelector(".mc-earlier");
    if(prior)prior.open=true;
    const needle = q.toLowerCase();
    const walker = document.createTreeWalker(S.ui.list, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest(".mc-text, .mc-meta") && !n.parentElement.closest(".mc-code-h") && n.nodeValue.toLowerCase().includes(needle) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const text = node.nodeValue, low = text.toLowerCase();
      const frag = document.createDocumentFragment();
      let i = 0, j;
      while ((j = low.indexOf(needle, i)) !== -1) {
        if (j > i) frag.append(text.slice(i, j));
        const mk = el("mark", { class: "mc-hit", text: text.slice(j, j + q.length) });
        frag.append(mk); S.hits.push(mk); i = j + q.length;
      }
      if (i < text.length) frag.append(text.slice(i));
      node.parentNode.replaceChild(frag, node);
    }
    if (jump && S.hits.length) { S.hit = S.hits.length - 1; focusHit(); } else counter();
  }
  function counter() {
    const more = S.nextBefore ? "（更早的消息未载入）" : "";
    S.ui.qn.textContent = S.query ? (S.hits.length ? `${S.hit + 1}/${S.hits.length}${more}` : `无匹配${more}`) : "";
  }
  function focusHit() {
    S.hits.forEach((m, k) => m.classList.toggle("cur", k === S.hit));
    const m = S.hits[S.hit];
    if (m) m.scrollIntoView({ block: "center", behavior: "smooth" });
    counter();
  }
  function step(dir) {
    if (!S.hits.length) return;
    S.hit = (S.hit + dir + S.hits.length) % S.hits.length;
    focusHit();
  }

  // ---------------------------------------------------------------- task record tab (a record, not the conversation)
  async function loadRecord() {
    const box = S.ui.record.firstChild;
    box.replaceChildren(el("div", { class: "mc-loading big", text: "正在读取任务记录…" }));
    const me = S, task = S.task;
    const { status, body } = await getJson(`/api/context?task=${encodeURIComponent(task)}`);
    if (S !== me) return;
    if (status !== 200 || !body) { box.replaceChildren(el("div", { class: "mc-empty" }, icon("alert"), el("b", { text: "任务记录无法读取" }), el("span", { text: (body && body.error) || "" }))); return; }
    const kids = [el("div", { class: "mc-gap info", role: "note" }, icon("doc"), el("span", { text: "Firstmate 的任务记录，包括本人原始需求、给执行端的指令、执行端状态和本页提交，不是对话原文。" }))];
    if (body.intent) kids.push(el("section", { class: "mc-rec-intent" }, el("h3", { text: "本人原始需求" }), el("div", { class: "mc-plain mc-text", text: body.intent })));
    const AUTH = { 本人: "captain", Firstmate: "firstmate", 工人: "worker", 记录: "record", Mach: "desk" };
    const rows = (body.events || []).map(e => el("li", { class: `mc-rec ${AUTH[e.author] || "record"}` },
      el("div", { class: "mc-meta" }, el("span", { class: "mc-who", text: window.MachWords.served(e.author) }), el("span", { class: "mc-src", text: e.kind || "" }),
        e.at ? el("time", { class: "mc-time", datetime: e.at, title: full(e.at), text: `${dayKey(e.at)} ${hm(e.at)}` }) : el("span", { class: "mc-time", text: "无时间" })),
      el("div", { class: "mc-plain mc-text", text: window.MachAsk?.plain(window.MachWords.served(e.text)) ?? e.text ?? "" })));
    kids.push(el("ol", { class: "mc-recs" }, rows.length ? rows : el("li", { class: "mc-empty", text: "暂无记录" })));
    box.replaceChildren(...kids);
    S.recordLoaded = true;
  }
  function setTab(tab) {
    if (!S) return;
    S.tab = tab;
    const chat = tab === "chat";
    S.ui.tabChat.setAttribute("aria-selected", String(chat)); S.ui.tabRec.setAttribute("aria-selected", String(!chat));
    S.ui.scroll.hidden = !chat; S.ui.record.hidden = chat;
    S.ui.root.classList.toggle("mc-on-record", !chat);
    if (!chat && !S.recordLoaded) loadRecord();
    if (!chat) S.ui.newPill.hidden = true;
  }

  // ---------------------------------------------------------------- composer
  function setStatus(text, tone, ms, action) {
    if (!S) return;
    const st = S.ui.status;
    clearTimeout(S.statusTimer);
    st.className = `mc-status ${tone || ""}`;
    st.replaceChildren(el("span", { text }), action || "");
    if (ms) S.statusTimer = setTimeout(() => { if (S && st.isConnected) st.replaceChildren(); }, ms);
  }
  function grow() { const ta = S.ui.ta; ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 220) + "px"; }
  async function send() {
    if (!S || S.sending) return;
    const task = S.task, text = S.ui.ta.value.trim();
    if (!text) return;
    let p = pendingSend.get(task);
    if (!p || p.text !== text) { p = { rid: `desk-${uuid()}`, text }; pendingSend.set(task, p); }
    S.sending = true; S.ui.sendBtn.disabled = true;
    flying.add(task); keep();
    setStatus("正在投递…", "mute");
    const { status, body } = await postJson("/api/messages", { requestId: p.rid, task, text });
    flying.delete(task);
    const done = status === 200 && !!(body && body.ok), saved = done || (status === 202 && !!(body && body.saved));
    // The draft is settled first, whether or not this conversation is still on screen.
    const untouched = saved && delivered(task, p);
    if (!S || S.task !== task) {
      if (!saved && !(status === 0 || status >= 500 || (body && body.retry === "resubmit"))) { pendingSend.delete(task); keep(); }
      window.dispatchEvent(new CustomEvent("machchat:result", { detail: { task, saved, announced: done, noteId: saved ? body.noteId : null } }));
      return;
    }
    S.sending = false;
    if (done) {
      S.msgs.push({ id: `local-${p.rid}`, requestId: p.rid, role: "captain", author: "本人", source: "网页续聊", at: new Date().toISOString(), text,
        local: { text: body.outcome === "replay" ? "此前已送达（本次未重复投递）" : "已送达 Firstmate 收件箱并已通知 · 尚无处理结果", tone: "wait" } });
      renderList(); toBottom(true);
      setStatus((window.MachWords.served(body.message) || "已送达 Firstmate 收件箱") + (untouched ? "" : "。输入框中为后续内容，尚未发送"), "ok", 6000);
      setTimeout(() => refreshLatest(false), 3500);
    } else if (saved) {
      const noteId = body.noteId;
      S.msgs.push({ id: `local-${p.rid}`, requestId: p.rid, role: "captain", author: "本人", source: "网页续聊", at: new Date().toISOString(), text, local: { text: "已保存到收件箱，但尚未通知 Firstmate", tone: "warn" } });
      renderList(); toBottom(true);
      const again = el("button", { class: "mc-btn sm", type: "button", text: "重新通知" });
      again.addEventListener("click", async () => {
        again.disabled = true;
        const r = await postJson("/api/announce", { noteId });
        if (!S) return;
        if (r.status === 200 && r.body && r.body.ok) { setStatus("已重新通知 Firstmate", "ok", 5000); refreshLatest(false); }
        else { again.disabled = false; setStatus(window.MachWords.served(r.body?.error) || "通知仍未发出，请稍后重试", "bad", 0, again); }
      });
      setStatus(window.MachWords.served(body.message) || "已保存，但通知未发出", "warn", 0, again);
    } else {
      const err = (body && body.error) || "未送达";
      const canRetry = status === 0 || status >= 500 || (body && body.retry === "resubmit");
      if (!canRetry) { pendingSend.delete(task); keep(); }
      const retry = canRetry ? el("button", { class: "mc-btn sm", type: "button", text: "重试", onclick: () => send() }) : null;
      setStatus(status === 429 ? "发送过于频繁，请稍后重试" : err, "bad", 0, retry);
    }
    S.ui.sendBtn.disabled = !S.ui.ta.value.trim();
  }

  // ---------------------------------------------------------------- open / close / keys
  function onKey(e) {
    if (!S) return;
    if(e.key==="Enter" && e.target.closest(".mc-earlier > summary")){e.stopPropagation();return;}
    const inQ = e.target === S.ui.q, inTa = e.target === S.ui.ta;
    if (e.key === "Escape") {
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (inQ && S.ui.q.value) { S.ui.q.value = ""; S.query = ""; highlight(false); return; }
      if (inQ || inTa) { e.target.blur(); S.ui.scroll.focus({ preventScroll: true }); return; }
      close(); return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") { e.preventDefault(); e.stopPropagation(); setTab("chat"); S.ui.q.focus(); S.ui.q.select(); return; }
    if (inTa && e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); return; }
    if (inQ && e.key === "Enter") { e.preventDefault(); step(e.shiftKey ? -1 : 1); return; }
    if (e.key === "Tab") { trap(e); return; }
    const typing = e.target.closest && e.target.closest("input, textarea, select, [contenteditable]");
    if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.key === "r") { e.preventDefault(); refreshLatest(true); }
      else if (e.key === "/") { e.preventDefault(); S.ui.q.focus(); }
      else if (e.key === "c" || e.key === "Enter") { e.preventDefault(); S.ui.ta.focus(); }
    }
    e.stopPropagation(); // the page underneath must not react while the layer is open
  }
  function trap(e) {
    const f = [...S.ui.root.querySelectorAll("button, input, textarea, [tabindex]:not([tabindex='-1'])")].filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function onHash() { if (S && S.deep && !/[?&]chat=1(&|$)/.test(location.hash)) close(); }

  function open(taskId) {
    const task = String(taskId || "").trim();
    if (!TASK.test(task)) throw new Error("任务编号无效");
    if (S && S.task === task) { S.ui.q.blur(); return; }
    // switching straight from another task's layer keeps the original place to return focus to
    const keepReturn = S ? returnFocus : null;
    if (S) close(true);
    returnFocus = keepReturn || document.activeElement;
    const ui = build(task);
    S = { task, ui, msgs: [], data: null, page: null, nextBefore: null, from: 0, query: "", hits: [], hit: -1, tab: "chat",
      deep: /[?&]chat=1(&|$)/.test(location.hash), prevTitle: document.title };
    document.body.append(ui.root);
    document.documentElement.classList.add("mc-lock");
    ui.root.addEventListener("keydown", onKey);
    document.addEventListener("keydown", onDocKey, true);
    window.addEventListener("hashchange", onHash);
    S.stick = true;
    ui.scroll.addEventListener("scroll", () => {
      if (!S) return;
      S.stick = nearBottom();
      if (ui.scroll.scrollTop < 160 && S.nextBefore && !S.loadingOlder && !S.query && S.ready) loadOlder();
      if (S.stick) ui.newPill.hidden = true;
    }, { passive: true });
    // keep the newest message in view while the reader is at the bottom (late layout, resizes)
    if (window.ResizeObserver) {
      S.ro = new ResizeObserver(() => { if (S && S.stick && S.tab === "chat" && !S.loadingOlder) ui.scroll.scrollTop = ui.scroll.scrollHeight; });
      S.ro.observe(ui.scroll); S.ro.observe(ui.list);
    }
    let qt = 0;
    ui.q.addEventListener("input", () => { clearTimeout(qt); qt = setTimeout(() => { if (!S) return; S.query = ui.q.value.trim(); highlight(true); }, 140); });
    ui.ta.value = drafts.get(task) || "";
    ui.sendBtn.disabled = !ui.ta.value.trim();
    if (flying.has(task)) { S.sending = true; ui.sendBtn.disabled = true; setStatus("正在投递…", "mute"); } // closed and reopened meanwhile
    ui.ta.addEventListener("input", () => { setDraft(task, ui.ta.value); ui.sendBtn.disabled = !ui.ta.value.trim() || !!(S && S.sending); grow(); });
    ui.sendBtn.addEventListener("click", send);
    requestAnimationFrame(() => { ui.root.classList.add("in"); grow(); ui.scroll.focus({ preventScroll: true }); });
    window.dispatchEvent(new CustomEvent("machchat:open", { detail: { task } }));
    loadFirst();
  }
  // capture-phase guard: while open, keys aimed outside the layer (e.g. focus lost to body) are handled here
  function onDocKey(e) {
    if (!S) return;
    if (!S.ui.root.contains(e.target)) { onKey(e); e.stopPropagation(); }
  }
  function close(silent) {
    if (!S) return;
    const { ui, task } = S;
    clearTimeout(S.timer); clearTimeout(S.statusTimer);
    if (S.ro) S.ro.disconnect();
    setDraft(task, ui.ta.value);
    document.title = S.prevTitle;
    document.removeEventListener("keydown", onDocKey, true);
    window.removeEventListener("hashchange", onHash);
    S = null;
    ui.root.classList.remove("in");
    ui.root.classList.add("out");
    const done = () => ui.root.remove();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) done(); else setTimeout(done, 160);
    document.documentElement.classList.remove("mc-lock");
    if (!silent) {
      window.dispatchEvent(new CustomEvent("machchat:close", { detail: { task } }));
      if (returnFocus && returnFocus.isConnected && typeof returnFocus.focus === "function") returnFocus.focus({ preventScroll: true });
    }
  }
  async function copyAllLoaded() {
    if (!S) return;
    const parts = S.msgs.map(m => `${m.role === "assistant" ? m.author : m.author || ROLE_NAME[m.role] || ""}${m.source ? " · " + window.MachWords.served(m.source) : ""}${m.at ? " · " + full(m.at) : ""}\n${m.text || ""}`);
    const head = `${S.data ? S.data.title : S.task}（${S.task}）${S.nextBefore ? "\n［更早的消息尚未载入］" : ""}`;
    const ok = await copyText([head, ...parts].join("\n\n"));
    setStatus(ok ? `已复制 ${S.msgs.length} 条` : "复制失败", ok ? "ok" : "bad", 2500);
  }

  window.MachChat = Object.freeze({
    open,
    close: () => close(false),
    isOpen: () => !!S,
    current: () => (S ? S.task : null),
    refresh: () => refreshLatest(true),
  });
})();
