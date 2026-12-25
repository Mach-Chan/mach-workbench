import AppKit
import MachCore
import WebKit

/// A window around one web view. The menu's reload and zoom commands reach it through the responder chain.
@MainActor
class WebWindow: NSWindowController, NSWindowDelegate, NSMenuItemValidation {
    let pane: WebPane
    let outside: Outside
    let bar = NoticeBar()
    private var watching: [NSKeyValueObservation] = []
    private static let steps: [CGFloat] = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]
    private(set) var tint: NSColor?

    init(pane: WebPane, outside: Outside, size: NSSize, least: NSSize) {
        self.pane = pane
        self.outside = outside
        let w = AppWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: true)
        w.isReleasedWhenClosed = false
        w.isRestorable = false
        w.contentMinSize = least
        w.titlebarAppearsTransparent = true
        w.titlebarSeparatorStyle = .none
        w.backgroundColor = Look.canvas
        w.tabbingMode = .disallowed
        super.init(window: w)
        w.delegate = self
        w.topDoubleClicked = { [weak self] in self?.topDoubleClicked() }
        let root = NSView()
        w.contentView = root
        pane.view.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(pane.view)
        root.addSubview(bar)
        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: root.topAnchor), bar.leadingAnchor.constraint(equalTo: root.leadingAnchor), bar.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            pane.view.topAnchor.constraint(equalTo: bar.bottomAnchor), pane.view.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            pane.view.leadingAnchor.constraint(equalTo: root.leadingAnchor), pane.view.trailingAnchor.constraint(equalTo: root.trailingAnchor),
        ])
        pane.downloadEnded = { [weak self] file, text in self?.tell(text, file: file) }
        // The page may keep its own light or dark, so it has to go on hearing what the system has, while the
        // window around it follows the page.
        watching.append(NSApp.observe(\.effectiveAppearance, options: [.initial]) { [weak self] app, _ in
            MainActor.assumeIsolated { self?.pane.view.appearance = NSAppearance(named: app.effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) ?? .aqua) }
        })
        watching.append(pane.view.observe(\.underPageBackgroundColor, options: [.new]) { [weak self] v, _ in
            MainActor.assumeIsolated { self?.follow(v.underPageBackgroundColor) }
        })
    }
    required init?(coder: NSCoder) { fatalError() }

    func follow(_ color: NSColor?) {
        guard let c = color?.usingColorSpace(.sRGB), c.alphaComponent > 0.99, let window else { return }
        tint = c
        window.backgroundColor = c
        let light = 0.2126 * c.redComponent + 0.7152 * c.greenComponent + 0.0722 * c.blueComponent
        window.appearance = NSAppearance(named: light > 0.5 ? .aqua : .darkAqua)
    }

    private var fading: Task<Void, Never>?
    func tell(_ text: String, file: URL? = nil) {
        bar.say(text, actions: (file.map { f in [ActionButton("在访达中显示") { [weak self] in self?.outside.reveal(f) }] } ?? []) + [ActionButton("关闭") { [weak self] in self?.bar.clear() }])
        fading?.cancel()
        fading = Task { [weak self] in
            try? await Task.sleep(for: .seconds(8))
            if !Task.isCancelled, self?.bar.message == text { self?.bar.clear() }
        }
    }

    // MARK: the top of the window
    func topDoubleClicked() {
        guard let window, !window.styleMask.contains(.fullScreen) else { return }
        switch outside.topClick {
        case .fill: window.performZoom(nil)
        case .minimise: window.performMiniaturize(nil)
        case .nothing: break
        }
    }

    // MARK: commands
    @objc func reloadPage(_ sender: Any?) { pane.view.reloadFromOrigin() }
    @objc func zoomIn(_ sender: Any?) { zoom(Self.steps.first { $0 > pane.view.pageZoom + 0.01 }) }
    @objc func zoomOut(_ sender: Any?) { zoom(Self.steps.last { $0 < pane.view.pageZoom - 0.01 }) }
    @objc func zoomReset(_ sender: Any?) { zoom(1) }
    @objc func pageBack(_ sender: Any?) { pane.view.goBack() }
    @objc func pageForward(_ sender: Any?) { pane.view.goForward() }
    func zoom(_ to: CGFloat?) { if let to { pane.view.pageZoom = to } }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        switch item.action {
        case #selector(zoomIn): pane.view.pageZoom < Self.steps.last! - 0.01
        case #selector(zoomOut): pane.view.pageZoom > Self.steps.first! + 0.01
        case #selector(zoomReset): abs(pane.view.pageZoom - 1) > 0.01
        case #selector(pageBack): pane.view.canGoBack
        case #selector(pageForward): pane.view.canGoForward
        default: true
        }
    }
}

/// A report or an original of the workbench.
@MainActor
final class DocumentWindow: WebWindow {
    let address: URL
    private(set) var shown = false
    var ended: (DocumentWindow) -> Void = { _ in }
    /// The file turned out to be a download, or could not be opened: there is nothing to show here.
    var nothing: (DocumentWindow, URL?, String) -> Void = { _, _, _ in }

    init(_ url: URL, pane: WebPane, outside: Outside) {
        address = url
        super.init(pane: pane, outside: outside, size: NSSize(width: 900, height: 780), least: NSSize(width: 360, height: 300))
        let q = URLComponents(url: url, resolvingAgainstBaseURL: true)?.queryItems ?? []
        let file = q.first { $0.name == "file" }?.value.map { ($0 as NSString).lastPathComponent }
        window?.title = file ?? "结果报告"
        pane.appeared = { [weak self] in
            guard let self, let w = self.window, !self.shown else { return }
            shown = true
            outside.show(w)
        }
        pane.failed = { [weak self] text in if let self { self.nothing(self, nil, text) } }
        pane.downloadEnded = { [weak self] file, text in if let self { self.nothing(self, file, text) } }
        pane.view.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
    }
    required init?(coder: NSCoder) { fatalError() }
    func windowWillClose(_ n: Notification) { ended(self) }
}

private final class Tick: NSObject, WKScriptMessageHandler {
    let act: () -> Void
    init(_ act: @escaping () -> Void) { self.act = act }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { act() }
}

/// The workbench.
@MainActor
final class MainWindow: WebWindow {
    struct PageState: Equatable {
        var typed = false, drafts: [String: String] = [:], idle: TimeInterval = 0, list = false, ready = false, tells = false
    }
    let status = StatusView()
    private(set) var hasPage = false
    private let bench: Workbench
    private let defaults: UserDefaults
    var pageLoaded: () -> Void = {}
    var pageLost: (String) -> Void = { _ in }
    var willHide: () -> Void = {}
    var reload: () -> Void = {}
    /// Read before every load, so that a reload never brings back text that has been sent in between.
    var drafts: () -> [String: String] = { [:] }

    init(bench: Workbench, pane: WebPane, outside: Outside, defaults: UserDefaults) {
        self.bench = bench
        self.defaults = defaults
        super.init(pane: pane, outside: outside, size: NSSize(width: 1280, height: 840), least: NSSize(width: 420, height: 420))
        guard let window, let root = window.contentView else { return }
        window.title = "Mach"
        window.titleVisibility = .hidden
        window.center()
        if !outside.offscreen { window.setFrameAutosaveName("Mach") } else { window.setFrameUsingName("Mach") }
        status.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(status)
        NSLayoutConstraint.activate([
            status.topAnchor.constraint(equalTo: root.topAnchor), status.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            status.leadingAnchor.constraint(equalTo: root.leadingAnchor), status.trailingAnchor.constraint(equalTo: root.trailingAnchor),
        ])
        let kept = defaults.double(forKey: "zoom")
        if (0.5...3).contains(kept) { pane.view.pageZoom = kept }
        pane.loaded = { [weak self] in self?.finished() }
        pane.failed = { [weak self] text in self?.hasPage = false; self?.pageLost(text) }
        pane.crashed = { [weak self] in self?.load() }
        // Only the app's own scripts can reach this. All it does is one light tap on the trackpad.
        pane.view.configuration.userContentController.add(Tick { [weak outside] in outside?.tick() }, contentWorld: PageScripts.world, name: "machTick")
        pane.view.configuration.userContentController.add(Tick { [weak self] in self?.topDoubleClicked() }, contentWorld: PageScripts.world, name: "machTop")
        pane.view.configuration.userContentController.add(Tick { [weak self] in self?.dragged() }, contentWorld: PageScripts.world, name: "machDrag")
    }
    required init?(coder: NSCoder) { fatalError() }

    /// The page's own header was taken by an empty part: the window goes along. The page never sees the button come
    /// up again, so it is told.
    private func dragged() {
        guard let w = window as? AppWindow, let e = w.pressed, outside.offscreen || NSEvent.pressedMouseButtons & 1 == 1 else { return }
        w.performDrag(with: e)
        if let up = NSEvent.mouseEvent(with: .leftMouseUp, location: e.locationInWindow, modifierFlags: [], timestamp: e.timestamp, windowNumber: e.windowNumber, context: nil, eventNumber: e.eventNumber, clickCount: 1, pressure: 0) { pane.view.mouseUp(with: up) }
    }

    /// AppKit forgets the size from before when the app ends, and then only makes the window a little smaller. So the app
    /// keeps that size itself, and a window that was left filling the screen can still go back.
    func windowShouldZoom(_ w: NSWindow, toFrame new: NSRect) -> Bool {
        guard w.isZoomed else { defaults.set(NSStringFromRect(w.frame), forKey: "frameBefore"); return true }
        let near = { (a: NSRect, b: NSRect) in abs(a.minX - b.minX) < 3 && abs(a.minY - b.minY) < 3 && abs(a.width - b.width) < 3 && abs(a.height - b.height) < 3 }
        guard let room = (w.screen ?? .main)?.visibleFrame else { return true }
        var to = NSRectFromString(defaults.string(forKey: "frameBefore") ?? "")
        if to.isEmpty || near(to, w.frame) || !room.insetBy(dx: -8, dy: -8).contains(to) {
            let size = NSSize(width: min(1280, room.width * 0.85), height: min(840, room.height * 0.85))
            to = NSRect(x: room.midX - size.width / 2, y: room.midY - size.height / 2, width: size.width, height: size.height)
        }
        w.setFrame(to, display: true, animate: !outside.offscreen)
        return false
    }

    func load() {
        let c = pane.view.configuration.userContentController
        c.removeAllUserScripts()
        c.addUserScript(WKUserScript(source: PageScripts.watch, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: PageScripts.world))
        c.addUserScript(WKUserScript(source: PageScripts.header, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: PageScripts.world))
        if let put = PageScripts.restore(drafts(), origin: bench.origin) {
            c.addUserScript(WKUserScript(source: put, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: PageScripts.world))
        }
        for s in extras { c.addUserScript(s) }
        if hasPage, pane.view.url != nil { pane.view.reloadFromOrigin() } else {
            pane.view.load(URLRequest(url: bench.page, cachePolicy: .reloadIgnoringLocalCacheData))
        }
    }
    var extras: [WKUserScript] = []
    func renewScripts() {
        let c = pane.view.configuration.userContentController
        c.removeAllUserScripts()
        c.addUserScript(WKUserScript(source: PageScripts.watch, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: PageScripts.world))
        c.addUserScript(WKUserScript(source: PageScripts.header, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: PageScripts.world))
        for s in extras { c.addUserScript(s) }
    }

    var moves = false
    private var logoDone = Date.distantPast
    /// The logo draws itself while the page is on its way.
    func drawLogo(quick: Bool) {
        guard moves, !hasPage else { return }
        logoDone = .now + status.logo.draw(quick: quick)
    }

    /// The page is there. It takes the place of the status, once the logo has been drawn.
    func uncover() {
        guard moves, !status.isHidden, window?.isVisible == true else { status.isHidden = true; status.say(""); return }
        Task {
            let rest = logoDone.timeIntervalSinceNow
            if rest > 0 { try? await Task.sleep(for: .seconds(rest)) }
            await NSAnimationContext.runAnimationGroup { c in
                c.duration = 0.18
                c.timingFunction = CAMediaTimingFunction(name: .easeOut)
                status.animator().alphaValue = 0
            }
            status.isHidden = true
            status.alphaValue = 1
            status.say("")
        }
    }

    private func finished() {
        hasPage = true
        // Everything put back has been read by now. The tab itself keeps the text from here on.
        renewScripts()
        follow(pane.view.underPageBackgroundColor)
        pageLoaded()
    }

    func run(_ script: String, _ arguments: [String: Any] = [:]) async -> Any? {
        guard hasPage else { return nil }
        return try? await pane.view.callAsyncJavaScript(script, arguments: arguments, in: nil, contentWorld: PageScripts.world)
    }

    func ask() async -> PageState? {
        guard let r = await run(PageScripts.report) as? [String: Any] else { return nil }
        return PageState(typed: r["typed"] as? Bool ?? false, drafts: r["drafts"] as? [String: String] ?? [:], idle: r["idle"] as? Double ?? 0,
                         list: r["list"] as? Bool ?? false, ready: r["ready"] as? Bool ?? false, tells: r["tells"] as? Bool ?? false)
    }

    override func reloadPage(_ sender: Any?) { if hasPage { reload() } else { pageLost("") } }
    override func zoom(_ to: CGFloat?) { super.zoom(to); defaults.set(Double(pane.view.pageZoom), forKey: "zoom") }

    /// Closing puts the window away. The page stays loaded, so it is back at once.
    func windowShouldClose(_ w: NSWindow) -> Bool { willHide(); w.orderOut(nil); return false }
}
