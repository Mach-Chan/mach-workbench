import Foundation
import WebKit

/// The few lines the app runs inside the page. They live in a world of their own: they see the page's document,
/// the page sees neither them nor the app.
enum PageScripts {
    @MainActor static let world = WKContentWorld.world(name: "mach-app")

    /// Puts unsent text back where the page looks for it, before the page's own scripts run.
    static func restore(_ drafts: [String: String], origin: URL) -> String? {
        guard !drafts.isEmpty, let data = try? JSONEncoder().encode(drafts) else { return nil }
        let json = String(decoding: data, as: UTF8.self).replacingOccurrences(of: "\u{2028}", with: "\\u2028").replacingOccurrences(of: "\u{2029}", with: "\\u2029")
        return """
        if (location.origin === "\(origin.absoluteString)") for (const [k, v] of Object.entries(\(json)))
          try { if (sessionStorage.getItem(k) === null) sessionStorage.setItem(k, v); } catch {}
        """
    }

    /// Remembers when the page was last used.
    static let watch = """
    globalThis.machTouched = Date.now();
    for (const e of ["pointerdown", "keydown", "wheel", "input"]) addEventListener(e, () => { globalThis.machTouched = Date.now(); }, { capture: true, passive: true });
    """

    /// The empty parts of the page's own header are the top of the window as well: a double click there says so, a
    /// drag moves the window. Buttons, fields and words keep their clicks. Neither message says anything but that.
    static let header = """
    (() => {
      const own = "a, button, input, select, textarea, label, summary, svg, kbd, [role=button], [contenteditable]";
      const empty = e => {
        const bar = e.target instanceof Element && e.target.closest("#main > .bar");
        if (!bar || e.target.closest(own)) return false;
        const words = document.createTreeWalker(bar, NodeFilter.SHOW_TEXT), r = document.createRange();
        while (words.nextNode()) {
          r.selectNodeContents(words.currentNode);
          for (const b of r.getClientRects()) if (e.clientX >= b.left - 3 && e.clientX <= b.right + 3 && e.clientY >= b.top && e.clientY <= b.bottom) return false;
        }
        return true;
      };
      let from = null, down = false, moved = false, first = false; // first: the click before was one here too
      addEventListener("mousedown", e => { from = e.isTrusted && e.button === 0 && !e.ctrlKey && empty(e) ? e : null; down = true; moved = false; }, true);
      addEventListener("mouseup", () => { down = false; }, true);
      addEventListener("selectstart", e => { if (from) e.preventDefault(); }, true);
      addEventListener("mousemove", e => {
        if (!from || !down || moved || Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < 3) return;
        moved = true;
        webkit.messageHandlers.machDrag.postMessage(null);
      }, true);
      addEventListener("click", e => {
        const good = from && !moved && e.isTrusted && e.detail > 0 && e.detail % 2 === 0 && empty(e);
        const pair = good && first;
        first = !!from && !moved && e.isTrusted && e.detail % 2 === 1 && empty(e);
        from = null;
        if (pair) webkit.messageHandlers.machTop.postMessage(null);
      }, true);
    })();
    """

    /// What the app needs to know about the page, in one question.
    static let report = """
    const seen = e => e.getClientRects().length > 0;
    const typed = [...document.querySelectorAll("textarea, input, [contenteditable]")].some(e => {
      if (!seen(e) || e.readOnly || e.disabled) return false;
      if (e.tagName === "INPUT" && (e.type === "search" || !/^(text|email|url|number|tel|password|date|datetime-local|month|week|time|file)$/.test(e.type))) return false;
      return String(e.isContentEditable ? e.textContent : e.value).trim() !== String(e.defaultValue || "").trim();
    });
    const drafts = {};
    try { for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); if (k.startsWith("mach.")) drafts[k] = sessionStorage.getItem(k); } } catch {}
    const layer = [...document.querySelectorAll(".modal, [data-mach-chat], .mc")].some(m => !m.hidden && seen(m));
    return { typed, drafts, idle: (Date.now() - (globalThis.machTouched || 0)) / 1000, list: /^(#\\/?)?(\\?|$)|^#\\/?(inbox|mine)([\\/?]|$)/.test(location.hash) && !layer,
      ready: !!document.querySelector("#view > *"), tells: !!document.querySelector('script[src="/fresh.js"]') };
    """

    /// The page finds out by itself that there is a newer one, but only now and then. This makes it look at once.
    static let lookNow = """
    if (!document.querySelector("#banner.quiet:not([hidden])")) dispatchEvent(new Event("focus"));
    """

    /// 新建任务 keeps the department that is open. An open layer is closed by its own address instead.
    static let compose = """
    const form = document.getElementById("compose"), button = document.getElementById("new-btn");
    if (form && !form.hidden) { form.querySelector("input, textarea")?.focus(); return; }
    const layer = [...document.querySelectorAll(".modal")].some(m => !m.hidden) || document.documentElement.classList.contains("mc-lock");
    if (button && !layer) button.click(); else location.hash = "#/new";
    """

    static let search = """
    const q = document.querySelector(".mc .mc-q") || document.getElementById("q");
    if (q) { q.closest(".search")?.classList.add("open"); q.focus(); q.select(); }
    """

    static let go = "location.hash = route;"

    /// The motion of the app, a file of its own (Motion/motion.js). Without the file the page simply does not move.
    @MainActor static func motion(on: Bool) -> [WKUserScript] {
        #if DRIVER
        if ProcessInfo.processInfo.environment["MACH_TEST_PLAIN"] != nil { return [] } // the page as a browser shows it
        #endif
        guard let file = Bundle.main.url(forResource: "motion", withExtension: "js"), let text = try? String(contentsOf: file, encoding: .utf8) else { return [] }
        return [WKUserScript(source: "globalThis.machMotionOn = \(on);\n" + text, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: world)]
    }
    static let setMotion = "globalThis.machMotion?.set(on);"
}
