// Motion of the app. The page knows nothing of it: this file runs in a world of its own, looks at what the
// page has just drawn, and moves it from where it was. It never holds the page up and never takes a click:
// the page is already in its new state when a movement begins.
//
// Every movement answers something that happened, lasts 150 to 450 ms, and gives way to the next one.
(() => {
  "use strict";
  if (globalThis.machMotion) return;
  // slow: only the recording changes it. The clock goes on without a step when it does.
  let pace = 1, shifted = 0;
  const now = () => performance.now() / pace + shifted;
  const M = globalThis.machMotion = { on: globalThis.machMotionOn !== false, get slow() { return pace; }, set slow(v) { shifted = now() - performance.now() / v; pace = v; } };
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const may = () => M.on && !calm.matches && !document.hidden;
  const $ = (s, root = document) => root.querySelector(s), all = (s, root = document) => [...root.querySelectorAll(s)];

  // ---------------------------------------------------------------- how things move
  // A spring as an easing curve: damping 1 comes to rest without passing its place, less passes it a little.
  const spring = damping => {
    const points = 40, z = Math.min(damping, .999), decay = 5.5, w = decay / z, wd = w * Math.sqrt(1 - z * z);
    return "linear(" + Array.from({ length: points + 1 }, (_, i) => {
      const t = i / points;
      return i === points ? 1 : +(1 - Math.exp(-decay * t) * (Math.cos(wd * t) + decay / wd * Math.sin(wd * t))).toFixed(4);
    }).join(",") + ")";
  };
  // Three curves for everything. EASE: whatever changes its place, off at once and softly into place.
  // OUT: whatever only appears. LIGHT: small things that say "here": a number, a dot, a bubble.
  const LIGHT = spring(.62), OUT = "cubic-bezier(.22,.8,.26,1)", EASE = "cubic-bezier(.32,.72,0,1)";
  // How much of the way is left on EASE after the part t of the time.
  const left = t => {
    if (t >= 1) return 0;
    if (t <= 0) return 1;
    let u = t;
    for (let i = 0; i < 8; i++) u -= (3 * .32 * u * (1 - u) ** 2 + u ** 3 - t) / Math.max(.05, 3 * .32 * (1 - u) * (1 - 3 * u) + 3 * u * u);
    return 1 - (3 * .72 * u * (1 - u) ** 2 + 3 * u * u * (1 - u) + u ** 3);
  };
  const running = new WeakMap();
  // name: a second movement of the same kind on the same element takes the place of the first.
  function move(el, name, frames, ms, easing = EASE, more = {}) {
    const mine = running.get(el) || running.set(el, new Map()).get(el);
    mine.get(name)?.cancel();
    const { at = 0, delay = 0, ...rest } = more;
    const a = el.animate(frames, { duration: ms * M.slow, delay: delay * M.slow, easing, fill: "backwards", ...rest });
    if (at) a.currentTime = at * M.slow;
    mine.set(name, a);
    a.finished.then(() => { if (mine.get(name) === a) mine.delete(name); }, () => {});
    return a;
  }

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    /* Nothing here may touch the page while nothing moves: a layer of its own around the sidebar once put the
       panel of its lowest button under the list. The mark needs one, for as long as it glides. */
    #side:has(> .mach-mark) { isolation: isolate; z-index: 2; }
    #app:has(> #detail[data-mach-coming]) { overflow-x: clip; }
    .mach-mark { position: fixed; z-index: -1; pointer-events: none; }
    #content:has(> #view[data-mach-aside]) { overflow-x: hidden; }
    .mach-fly { position: fixed; z-index: 60; pointer-events: none; transform-origin: 0 0; filter: drop-shadow(0 6px 14px rgba(30,36,56,.22)); }
    .mach-sheet { width: 100%; height: 100%; box-sizing: border-box; overflow: hidden; border-radius: 11px; background: var(--review-paper, var(--bg)); color: var(--t1); }
    .mach-sheet:not(:has(li)) { padding: 10px 14px; white-space: nowrap; text-overflow: ellipsis; font-weight: 600; font-size: 14px; }
    #detail[data-mach-leaving] { display: flex !important; position: fixed !important; inset: auto !important; left: var(--mach-x) !important; top: var(--mach-y) !important;
      width: var(--mach-w) !important; height: var(--mach-h) !important; margin: 0 !important; z-index: 30 !important; pointer-events: none !important; }
    .mach-letter { position: absolute; z-index: 5; width: 18px; height: 13px; margin: -6px 0 0 -9px; pointer-events: none; background: #fff; border: 1.5px solid #1b1a35; box-sizing: border-box; box-shadow: inset 0 -2px #7cf2c4; }
  `);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  // ---------------------------------------------------------------- what was there a moment ago
  let view, detail, app, side, content;
  const was = { page: null, lk: null, x: null, rows: new Map(), marker: null, open: false, body: null, number: null, panel: null, steps: new Map(), office: null };
  let sent = null, lit = null;

  const pageOf = lk => lk.split("|").slice(0, 2).join("|");
  const path = () => location.hash.split("?")[0];
  const box = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  const rowsNow = () => {
    const at = view.getBoundingClientRect(), got = new Map(), blocks = new Map();
    // Groups move as a whole, with their heading. A row then only moves by what is left over.
    for (const el of view.children) {
      const r = el.getBoundingClientRect(), name = "block:" + (el.getAttribute("aria-label") || el.querySelector("[data-fold]")?.dataset.fold || el.querySelector(".group-h b, .group-h span")?.textContent || el.className);
      if (!r.height || got.has(name) || el.classList.contains("iso")) continue;
      got.set(name, { el, x: r.left - at.left, y: r.top - at.top, top: r.top, h: r.height, block: null, whole: true, tall: el.querySelector(":scope > ul.rows")?.offsetHeight ?? 0 });
      blocks.set(el, name);
    }
    for (const el of all("li.row[data-key], .mx-card[data-key], .kcard[data-key]", view)) {
      if (got.has(el.dataset.key)) continue;
      const r = el.getBoundingClientRect();
      if (!r.height) continue;
      let up = el; while (up.parentNode !== view) up = up.parentNode;
      got.set(el.dataset.key, { el, x: r.left - at.left, y: r.top - at.top, top: r.top, h: r.height, block: blocks.get(up) ?? null });
    }
    return got;
  };

  // Where things are matters only for the next change, so measuring waits until the new page is there.
  let noting = 0, busy = 0; // busy: until then rows are on their way, and where they are seen is not where they belong
  function note() {
    clearTimeout(noting);
    noting = setTimeout(() => {
      if (now() < busy) return note();
      if (!view.dataset.lk) return;
      was.rows = rowsNow(); was.x = view.getBoundingClientRect().left;
    }, 260);
  }
  const noteLater = () => { was.rows = new Map(); note(); };

  // ---------------------------------------------------------------- another view
  // The new content rises or sinks into place by a few pixels, from the side its entry has in the navigation. It is
  // there from the first picture on: an empty one in between would flicker.
  function enter(from, to) {
    const order = all(".nav-item, .org-item", side).map(a => a.getAttribute("href").split("?")[0]);
    const place = p => { const [v, d] = (p || "").split("|"); return order.indexOf(v === "dept" ? "#/dept/" + d : "#/" + v); };
    const up = from !== null && place(to) < place(from) ? -1 : 1;
    move(view, "enter", [{ opacity: .3, transform: `translateY(${10 * up}px)` }, { opacity: 1, transform: "none" }], 240, OUT);
  }
  const markOf = a => a && a.getAttribute("href").split("?")[0];
  function glide() {
    const cur = $('[aria-current="page"]', side), to = markOf(cur), from = was.marker;
    if (to === from) return;
    was.marker = to;
    if (!from || !to || !may() || innerWidth <= 760) return;
    const old = all(".nav-item, .org-item", side).find(a => markOf(a) === from);
    if (!old) return;
    const live = $(".mach-mark", side), a = live ? box(live) : box(old), b = box(cur), look = getComputedStyle(cur);
    if (!a.h || !b.h) return;
    live?.remove();
    const g = document.createElement("div");
    g.className = "mach-mark"; g.setAttribute("aria-hidden", "true");
    Object.assign(g.style, { left: b.x + "px", top: b.y + "px", width: b.w + "px", height: b.h + "px", background: look.backgroundColor, borderRadius: look.borderRadius, boxShadow: look.boxShadow, transformOrigin: "0 0" });
    side.append(g);
    const bare = { backgroundColor: "transparent", boxShadow: "none" };
    move(cur, "bare", [bare, bare], GO, "linear");
    const m = move(g, "glide", [{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${a.w / b.w}, ${a.h / b.h})` }, { transform: "none" }], GO);
    m.finished.then(() => g.remove(), () => g.remove());
  }

  // ---------------------------------------------------------------- the panel on the right
  const isOpen = () => !detail.hidden && app.classList.contains("with-detail") && detail.getClientRects().length > 0;
  // Its place, also while it is sliding: what moves is only the picture.
  const placeOf = () => { const b = box(detail), t = new DOMMatrix(getComputedStyle(detail).transform); return { ...b, x: b.x - t.m41 }; };
  // The list makes room for the panel. It goes along instead of jumping to its new edge.
  function aside(ms) {
    const still = parseFloat(getComputedStyle(view).translate) || 0, x = view.getBoundingClientRect().left - still, d = was.x === null ? 0 : was.x + still - x; // still: left over from the last time
    was.x = x;
    if (Math.abs(d) < 3 || Math.abs(d) > 200 || innerWidth <= 760) return;
    view.dataset.machAside = "";
    const end = () => { if (!running.get(view)?.has("aside")) delete view.dataset.machAside; };
    move(view, "aside", [{ translate: `${d}px 0` }, { translate: "0 0" }], ms).finished.then(end, end);
  }
  function panel(changedView) {
    const open = isOpen(), body = open ? $("#d-body", detail) : null;
    if (open && !was.open) {
      const back = detail.dataset.machLeaving !== undefined && was.panel ? was.panel.x + out() : null; // it was still on its way out
      stay();
      if (may()) {
        detail.dataset.machComing = "";
        const end = () => { if (!running.get(detail)?.has("slide")) delete detail.dataset.machComing; };
        const here = placeOf();
        slide(back === null ? here.w + 16 : back - here.x, 0, 320).finished.then(end, end);
        if (!changedView) aside(320);
      }
    } else if (!open && was.open) {
      if (detail.hidden && was.panel && may()) { leave(was.panel); if (!changedView) aside(280); }
    } else if (open && body && was.body && body !== was.body && !changedView && may() && title() !== was.title)
      move(body, "swap", [{ opacity: .3, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], 180, OUT);
    was.open = open; was.body = body; was.title = open ? title() : null;
    if (open) was.panel = placeOf();
  }
  // Where the panel is seen on its way, counted from its place.
  let way = null;
  const out = () => way ? way.to + (way.from - way.to) * left((now() - way.t0) / way.ms) : 0;
  function slide(from, to, ms) {
    way = { from, to, ms, t0: now() };
    return move(detail, "slide", [{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], ms);
  }
  const title = () => path().split("/").slice(0, 3).join("/");
  // The page has put the panel away already. It is shown once more, over the list, on its way out.
  function leave(r) {
    for (const [k, v] of [["x", r.x], ["y", r.y], ["w", r.w], ["h", r.h]]) detail.style.setProperty("--mach-" + k, v + "px");
    detail.dataset.machLeaving = "";
    slide(running.get(detail)?.has("slide") ? out() : 0, r.w + 24, 280).finished.then(stay, () => {});
  }
  function stay() {
    if (detail.dataset.machLeaving === undefined) return;
    delete detail.dataset.machLeaving;
    running.get(detail)?.get("slide")?.cancel();
    for (const k of "xywh") detail.style.removeProperty("--mach-" + k);
  }

  // ---------------------------------------------------------------- the list
  // What has gone closes up, what has come waits until its place is free, and nothing passes over anything else on
  // the way: everything that keeps its order moves on the same curve in the same time, so the order holds in every
  // picture. What changed its order or its column appears in the new place instead.
  const GO = 280, FREE = 170;
  function act(r, el, name, frames, ms, easing, more = {}) { // noted, so that it goes on when the page is drawn again meanwhile
    (r.did ||= []).push({ part: el === r.el ? "" : el.matches(".group-h") ? ":scope > .group-h" : ":scope > ul.rows", name, frames, ms, easing, more, t0: now() - (more.at || 0) });
    busy = Math.max(busy, now() + ms + (more.delay || 0));
    move(el, name, frames, ms, easing, more);
  }
  const appear = (r, el, delay) => act(r, el, "arrive", [{ opacity: 0 }, { opacity: 1 }], 180, OUT, { delay });
  const arrive = (r, delay) => act(r, r.el, "arrive", [{ opacity: 0, transform: "translateY(-10px) scale(.985)" }, { opacity: 1, transform: "none" }], 280, EASE, { delay });
  function list() {
    const old = was.rows, t = now();
    for (const o of old.values()) if (o.did) for (const e of [o.el, ...o.el.querySelectorAll(":scope > .group-h, :scope > ul.rows")]) for (const a of ["shift", "arrive", "skin"]) running.get(e)?.get(a)?.cancel();
    const next = rowsNow();
    was.rows = next; was.x ??= view.getBoundingClientRect().left;
    if (!old.size || !may()) return;
    const close = (a, b) => Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1 && Math.abs(a.h - b.h) <= 1;
    // Drawn again with nothing changed: what is on its way goes on from where it is.
    if (next.size === old.size && [...next].every(([k, r]) => old.has(k) && close(old.get(k), r))) {
      for (const [k, r] of next) { const o = old.get(k); r.go = o.go; for (const d of o.did || []) { const el = d.part ? r.el.querySelector(d.part) : r.el, at = t - d.t0; if (el && at < d.ms + (d.more.delay || 0)) act(r, el, d.name, d.frames, d.ms, d.easing, { ...d.more, at }); } }
      return;
    }
    const added = [...next].filter(([k, r]) => !old.has(k) && !r.whole);
    if (added.length > 6) return;
    const inSight = r => r.top < innerHeight + 80 && r.top + r.h > -80, rows = [...next].filter(([, r]) => !r.whole);
    // Where it was seen a moment ago, which may have been on the way already.
    const from = (o, r) => { const u = o.go ? left((t - o.go.t0) / GO) : 0; return { x: o.x + u * (o.go?.x || 0) - r.x, y: o.y + u * (o.go?.y || 0) - r.y }; };
    const stays = new Set(), columns = new Map();
    for (const [k, r] of rows) if (old.has(k)) {
      const d = from(old.get(k), r);
      if (Math.abs(d.x) <= 40 && Math.abs(d.y) < innerHeight) { const c = Math.round(r.x / 40); (columns.get(c) || columns.set(c, []).get(c)).push({ k, y: r.y, was: r.y + d.y, d }); }
    }
    for (const c of columns.values()) { // the longest run that keeps its order
      c.sort((a, b) => a.y - b.y);
      let best = null;
      c.forEach((e, i) => { e.n = 1; for (let j = 0; j < i; j++) if (c[j].was < e.was && c[j].n >= e.n) { e.n = c[j].n + 1; e.before = c[j]; } if (!best || e.n > best.n) best = e; });
      for (let e = best; e; e = e.before) stays.add(e.k);
    }
    const far = d => Math.hypot(d.x, d.y) > 1;
    const blocks = new Map(); // the way each group goes, null for one that has only just come
    for (const [k, g] of next) if (g.whole) {
      const first = rows.find(([key, r]) => r.block === k && stays.has(key));
      const d = old.has(k) ? from(old.get(k), g) : first ? from(old.get(first[0]), first[1]) : null;
      blocks.set(k, d && Math.abs(d.y) < innerHeight ? { ...d, x: Math.abs(d.x) > 40 ? 0 : d.x } : d && { x: 0, y: 0 });
    }
    const shift = (r, d) => { if (far(d) && inSight({ top: r.top + Math.min(0, d.y), h: r.h + Math.abs(d.y) })) act(r, r.el, "shift", [{ translate: `${d.x}px ${d.y}px` }, { translate: "0 0" }], GO, EASE); };
    const moves = [...blocks.values()].some(d => d && far(d)) || [...stays].some(k => far(from(old.get(k), next.get(k)))), wait = moves ? FREE : 0;
    for (const [k, g] of next) if (g.whole) {
      const d = blocks.get(k), o = old.get(k), list = g.el.querySelector(":scope > ul.rows"), head = g.el.querySelector(":scope > .group-h");
      if (!d) { if (inSight(g)) g.tall ? arrive(g, wait) : appear(g, g.el, wait && wait + 60); continue; }
      g.go = { ...d, t0: t };
      shift(g, d);
      if (!o && head) appear(g, head, wait);
      // The card around the rows is already as small as it will be. Until the rows are inside, it is drawn down to the last of them.
      if (o && list && g.tall && o.tall - g.tall > 1) {
        const c = getComputedStyle(list), line = `0 ${o.tall - g.tall}px 0 0 ${c.borderBottomColor}`, fill = `0 ${o.tall - g.tall}px 0 -1px ${c.backgroundColor}`;
        act(g, list, "skin", [{ boxShadow: `${fill}, ${line}`, borderBottomColor: "transparent" }, { boxShadow: `0 0 0 -1px ${c.backgroundColor}, 0 0 0 0 ${c.borderBottomColor}`, borderBottomColor: "transparent" }], GO, EASE);
      }
      // The other way round: it opens as far as the things under it have made room.
      if (o && list && o.tall && g.tall - o.tall > 1) act(g, list, "skin", [{ clipPath: `inset(0 0 ${g.tall - o.tall}px 0 round 11px)` }, { clipPath: "inset(0 0 0 0 round 11px)" }], GO, EASE);
    }
    for (const [k, r] of rows) {
      const g = blocks.has(r.block) ? blocks.get(r.block) : { x: 0, y: 0 }, o = old.get(k);
      if (!g) continue; // it comes with its group
      if (!o) { if (inSight(r)) arrive(r, wait); continue; }
      if (!stays.has(k)) { if (inSight(r)) appear(r, r.el, wait); continue; }
      const d = from(o, r);
      r.go = { ...d, t0: t };
      shift(r, { x: d.x - g.x, y: d.y - g.y });
      const came = o.did?.find(a => a.name === "arrive" && !a.part && t - a.t0 < a.ms + (a.more.delay || 0)); // still on its way in
      if (came) act(r, r.el, "arrive", came.frames, came.ms, came.easing, { ...came.more, at: t - came.t0 });
    }
  }
  function number() {
    const n = $("#n-inbox"), text = n?.textContent ?? null;
    if (text === was.number) return;
    const before = was.number;
    was.number = text;
    if (before === null || !text || text === "—" || before === "—" || !may()) return;
    move(n, "bounce", [{ transform: "scale(1.38)" }, { transform: "scale(1)" }], 360, LIGHT);
  }

  // ---------------------------------------------------------------- an answer on its way
  // The row as it looks now, with its looks written into it: outside the list the rules of the page do not reach it.
  const LOOKS = ("display box-sizing width height min-width min-height padding-top padding-right padding-bottom padding-left margin-top margin-right margin-bottom margin-left grid-template-columns grid-column-start grid-column-end " +
    "column-gap row-gap flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self justify-content justify-self position top left font-family font-size font-style font-weight font-variant-numeric line-height letter-spacing " +
    "color background-color border-top-width border-top-style border-top-color border-left-width border-left-style border-left-color border-bottom-width border-bottom-style border-bottom-color border-right-width border-right-style border-right-color " +
    "border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius white-space overflow-wrap text-overflow text-align overflow-x overflow-y -webkit-line-clamp -webkit-box-orient fill stroke stroke-width opacity vertical-align").split(" ");
  function portrait(row) {
    const copy = row.cloneNode(true), a = [row, ...row.querySelectorAll("*")], b = [copy, ...copy.querySelectorAll("*")];
    a.forEach((e, i) => {
      const c = getComputedStyle(e), to = b[i];
      for (const p of LOOKS) to.style.setProperty(p, c.getPropertyValue(p));
      for (const n of ["id", "data-key", "data-act", "tabindex", "title"]) to.removeAttribute(n);
      if (to.localName === "a") to.removeAttribute("href"); // an icon needs its own
    });
    copy.style.margin = "0";
    return copy;
  }
  function remember() {
    const key = decodeURIComponent(path().split("/")[2] || ""), row = was.rows.get(key), box0 = row?.el.isConnected ? box(row.el) : null, room = content.getBoundingClientRect();
    const there = may() && box0 && box0.y < room.bottom - 20 && box0.y + box0.h > room.top + 20 && box0.w > 40;
    const field = box($("#d-compose", detail) || detail);
    sent = { path: path(), at: now(), from: there ? box0 : { ...field, w: Math.min(field.w, 230), h: 40 }, row: there ? portrait(row.el) : null, key, title: ($(".q-title, .d-title", detail)?.textContent || "").trim(), done: false };
  }
  // The row leaves the list, draws together to its first words and goes into the entry that keeps it from now on.
  function fly() {
    const goal = $('.nav-item[data-view="submissions"]', side), f = sent.from, icon = goal && $(".i", goal);
    if (!icon || !icon.getClientRects().length || !f.w) return;
    const to = box(icon), c = document.createElement("div"), sheet = document.createElement("div");
    c.className = "mach-fly"; c.setAttribute("aria-hidden", "true"); sheet.className = "mach-sheet";
    if (sent.row) sheet.append(sent.row); else sheet.textContent = sent.title;
    c.append(sheet);
    Object.assign(c.style, { left: f.x + "px", top: f.y + "px", width: f.w + "px", height: f.h + "px" });
    document.body.append(c);
    const own = sent.row && was.rows.get(sent.key)?.el; // until the page takes it out of the list, it is not seen twice
    if (own?.isConnected) move(own, "gone", [{ opacity: 0 }, { opacity: 0 }], 450, "linear");
    const w = Math.min(f.w, 200), s = 16 / w, x = to.x + to.w / 2 - f.x - w * s / 2, y = to.y + to.h / 2 - f.y - f.h * s / 2;
    move(sheet, "fold", [{ clipPath: "inset(0 0 0 0 round 11px)" }, { clipPath: `inset(0 ${f.w - w}px 0 0 round 11px)` }], 230, "cubic-bezier(.4,0,.2,1)", { fill: "both" });
    move(c, "fly", [
      { transform: "translate(0, 0) scale(1)", opacity: 1, easing: "cubic-bezier(.2,.6,.4,1)" },
      { transform: "translate(0, -5px) scale(1)", opacity: 1, offset: .16, easing: "cubic-bezier(.5,0,.2,1)" },
      { transform: `translate(${x}px, ${y}px) scale(${s})`, opacity: 1, offset: .9, easing: "ease-out" },
      { transform: `translate(${x + 8}px, ${y + f.h * s / 2}px) scale(0)`, opacity: 0 }], 450, "linear").finished.then(() => {
      c.remove();
      if (icon.isConnected && may()) move(icon, "bounce", [{ transform: "scale(1.35)" }, { transform: "scale(1)" }], 360, LIGHT);
    }, () => c.remove());
  }
  // The stages light up when the record says so, each one after the one before it. Until its turn a stage looks as it
  // did before, so there is never a hole in the line.
  function light(land, from, to, at = 0) {
    const dim = "var(--dm-4c6b66,#b5d6c6)", pale = "var(--dm-4c6b66,#cfe5da)";
    all(".land-steps li", land).forEach((li, i) => {
      if (i < from || i > to) return;
      const delay = (i - from) * 200, dot = $("i", li);
      if (i) {
        const color = getComputedStyle(li, "::before").backgroundColor, track = { backgroundColor: pale, backgroundImage: `linear-gradient(${color}, ${color})`, backgroundRepeat: "no-repeat" };
        move(li, "line", [{ ...track, backgroundSize: "0% 100%" }, { ...track, backgroundSize: "100% 100%" }], 220, OUT, { delay, at, pseudoElement: "::before" });
      }
      if (!dot) return;
      const c = getComputedStyle(dot), lit = { backgroundColor: c.backgroundColor, borderColor: c.borderTopColor, boxShadow: c.boxShadow === "none" ? "0 0 0 0 transparent" : c.boxShadow };
      move(dot, "dot", [{ backgroundColor: "var(--bg)", borderColor: dim, boxShadow: "0 0 0 0 transparent", scale: 1, easing: "ease-out" }, { ...lit, scale: 1.3, offset: .4, easing: "ease-in-out" }, { ...lit, scale: 1 }], 320, "linear", { delay: delay + (i ? 150 : 0), at });
    });
  }
  function stages() {
    const land = $(".land", detail), here = path();
    if (!land) return;
    const step = all(".land-steps li", land).findIndex(li => li.classList.contains("now")), before = was.steps.get(here);
    const fresh = sent && !sent.done && sent.path === here && now() - sent.at < 20000;
    was.steps.set(here, step);
    if (!may() || step < 0) return;
    if (fresh) { sent.done = true; fly(); lit = { here, from: 0, to: step, at: now(), land }; light(land, 0, step); }
    else if (before !== undefined && step > before) { lit = { here, from: before + 1, to: step, at: now(), land }; light(land, lit.from, step); }
    else if (lit && lit.here === here && lit.land !== land && now() - lit.at < 800) { lit.land = land; light(land, lit.from, lit.to, now() - lit.at); } // drawn again meanwhile: go on from there
  }

  // ---------------------------------------------------------------- the office
  // Arriving, leaving and handing over are the room's own. The app adds what floats above it.
  function office() {
    const layer = $(".mx-office .mx-labels", view);
    if (!layer) { was.office = null; return; }
    const asks = new Set(all("a.mx-talk", layer).map(a => a.dataset.key || a.getAttribute("href")));
    const old = was.office;
    was.office = { asks, lead: old?.lead ?? null, count: old?.count ?? null };
    // Everybody has a place only after the room is laid out. A person is known by the nameplate: the task the
    // page names on the figure changes with whatever comes first.
    requestAnimationFrame(() => {
      if (!was.office || !layer.isConnected) return;
      const before = was.office.count, next = new Map();
      for (const a of all(".mx-actor", layer)) {
        const plate = plateOf(layer, a), n = +a.dataset.count || 0;
        if (!plate) continue;
        next.set(plate.textContent, n);
        if (before && n > (before.get(plate.textContent) ?? n) && may()) letter(layer, a, plate);
      }
      was.office.count = next;
    });
    const lead = () => {
      const t = $("a.mx-talk.lead", layer), id = t && (t.dataset.key || t.getAttribute("href"));
      if (!id || !was.office) return;
      // The room lets its speaker appear again at every redraw. Whoever is speaking already just goes on.
      if (may() && (id === was.office.lead || !old?.asks.has(id) && old)) t.getAnimations().forEach(a => { if (a.animationName === "mx-speak") a.finish(); });
      was.office.lead = id;
    };
    lead(); requestAnimationFrame(lead);
    if (!old || !may()) return;
    for (const t of all("a.mx-talk", layer)) if (!t.hidden && !old.asks.has(t.dataset.key || t.getAttribute("href")))
      move(t, "pop", [{ scale: .5, opacity: 0 }, { scale: 1, opacity: 1 }], 380, LIGHT);
  }
  const plateOf = (layer, actor) => {
    const to = box(actor), off = p => { const r = box(p); return Math.hypot(r.x + r.w / 2 - to.x - to.w / 2, r.y - to.y - to.h); };
    return all(".mx-nameplate:not(.mx-bye)", layer).filter(p => p.getClientRects().length).sort((a, b) => off(a) - off(b))[0];
  };
  // A task comes in: a sheet goes from the door to the desk, and the name above it looks up.
  function letter(layer, actor, plate) {
    const to = box(actor), l = box(layer), canvas = $("canvas", layer.parentNode);
    if (!to.w || !canvas) return;
    const s = document.createElement("span"), x = to.x + to.w / 2 - l.x, y = to.y + to.h * .4 - l.y, dx = 245 / canvas.width * l.w - x, dy = .96 * l.h - y;
    s.className = "mach-letter"; s.setAttribute("aria-hidden", "true");
    s.style.left = x + "px"; s.style.top = y + "px";
    layer.append(s);
    // Every step names both properties: WebKit draws a step with a gap almost transparent while it runs.
    move(s, "fly", [{ transform: `translate(${dx}px, ${dy}px) scale(.8)`, opacity: 0 }, { transform: `translate(${dx * .85}px, ${dy * .85 - 8}px) scale(.9)`, opacity: 1, offset: .15 },
      { transform: `translate(${dx * .4}px, ${dy * .4 - 26}px) scale(1.1)`, opacity: 1, offset: .6 }, { transform: "none", opacity: 1, offset: .94 }, { transform: "scale(.6)", opacity: 0 }], 450, "cubic-bezier(.4,0,.4,1)")
      .finished.then(() => {
        s.remove();
        if (plate && may()) move(plate, "hop", [{ translate: "0 0" }, { translate: "0 -7px", offset: .35, easing: "ease-in" }, { translate: "0 0", offset: .7 }, { translate: "0 -2px", offset: .85 }, { translate: "0 0" }], 380, "ease-out");
      }, () => s.remove());
  }

  // ---------------------------------------------------------------- the structure chart
  // It moves its cards, lines and window by itself, all in one step, so the app keeps out of that. It adds what the page
  // cannot do, a tick on the trackpad when a card finds a place, and lets the card come up softly when it is taken.
  let drag = null;
  const tell = what => { try { webkit.messageHandlers.machTick.postMessage(what); } catch {} };
  function chart() {
    const oc = $("#orgedit .oc"), ghost = $("#orgedit .oc-ghost");
    if (!oc || !ghost) { drag = null; return; }
    if (!drag) {
      drag = { place: "|" };
      if (may()) move(ghost.firstElementChild, "lift", [{ scale: .94 }, { scale: 1 }], 180, OUT);
    }
    const into = $(".oc-card.into", oc), bar = $(".oc-bar", oc), place = [into?.dataset.id, bar && !bar.hidden ? bar.style.left + bar.style.top : ""].join("|");
    if (place !== drag.place) { drag.place = place; if (place !== "|" && may()) tell("place"); }
  }

  // ---------------------------------------------------------------- after each change of the page
  function look(records) {
    const lk = view.dataset.lk || "", drawn = records.some(r => r.target === view);
    let changed = false;
    if (lk && drawn) {
      const page = pageOf(lk);
      changed = page !== was.page;
      if (changed) { if (may()) enter(was.page, page); was.page = page; noteLater(); was.office = null; }
      else if (lk !== was.lk) noteLater(); // searched or filtered: that is no arrival
      else list();
      was.lk = lk;
      office();
    }
    glide(); number(); panel(changed); stages();
  }

  function begin() {
    [view, detail, app, side, content] = ["view", "detail", "app", "side", "content"].map(id => document.getElementById(id));
    if (!view || !detail || !app || !side) return;
    const o = new MutationObserver(look);
    o.observe(view, { childList: true, attributes: true, attributeFilter: ["data-lk"] });
    o.observe(detail, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    o.observe(app, { attributes: true, attributeFilter: ["class"] });
    for (const id of ["nav", "org"]) { const el = document.getElementById(id); if (el) o.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current"] }); }
    const edit = document.getElementById("orgedit");
    if (edit) new MutationObserver(chart).observe(edit, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
    // A new width moves everything. Where things are is noted again, once, when it has come to rest.
    let t; new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { if (now() < busy || running.get(view)?.size) return note(); if (view.dataset.lk) { was.rows = rowsNow(); was.x = view.getBoundingClientRect().left; } if (isOpen()) was.panel = placeOf(); }, 200); }).observe(content || view);
    addEventListener("click", e => { if (e.target.closest?.("#d-compose .btn.primary")) remember(); }, true);
    addEventListener("keydown", e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && e.target.closest?.("#d-compose")) remember(); }, true);
  }
  M.set = on => { M.on = on; };
  if (document.readyState === "loading") document.addEventListener("readystatechange", begin, { once: true }); else begin();
})();
