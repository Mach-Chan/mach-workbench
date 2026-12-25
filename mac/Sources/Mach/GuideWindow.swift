import AppKit
import MachCore

/// What one step shows. The guide writes it, the window draws it, a test reads it.
struct GuidePage: Equatable {
    struct Act: Equatable { var title: String, act: String, enabled = true }
    enum Part: Equatable {
        case rows([GuideRow])
        case strip([GuideRow])
        case picks([GuidePick], beside: Bool)
        case text(String)
        case trouble(GuideTrouble)
        case badges
    }
    var heading: String, sentence: String, parts: [Part] = [], main: Act, second: Act? = nil, third: Act? = nil
}

/// The window of the guide: the office and the steps on the left, one step on the right. Places are fixed; only
/// the middle of the right side differs, and it scrolls when it is longer than the window.
@MainActor
final class GuideWindow: NSWindowController, NSWindowDelegate {
    static let names: [GuideStep: String] = [.start: "开始", .software: "所需软件", .folder: "Firstmate 文件夹", .connect: "连接", .session: "主会话", .notify: "通知", .trial: "试一次"]
    let office = GuideOffice()
    private(set) var steps: [GuideStepRow] = []
    private let root = Root(), heading = GuideWords("", size: 22, weight: .semibold, color: GuideLook.t1), sentence = GuideWords("", size: 13.5, color: GuideLook.t2)
    private let scroll = NSScrollView(), content = Content()
    private(set) var buttons: [GuideButton] = []
    private(set) var page: GuidePage?
    private var step: GuideStep?, details = false, copied: String?
    private let run: (String) -> Void
    var closed: () -> Void = {}
    var cameToFront: () -> Void = {}

    private final class Root: NSView {
        var arrange: () -> Void = {}
        var more = false { didSet { if more != oldValue { needsDisplay = true } } }
        var rule: CGFloat = 0
        override var isFlipped: Bool { true }
        override func layout() { super.layout(); arrange() }
        override func draw(_ dirty: NSRect) {
            GuideLook.page.setFill(); bounds.fill()
            GuideLook.side.setFill(); NSRect(x: 0, y: 0, width: GuideWindow.left, height: bounds.height).fill()
            GuideLook.line.setFill(); NSRect(x: GuideWindow.left, y: 0, width: 1, height: bounds.height).fill()
            // There is more below: only then is there a line above the buttons.
            if more { GuideLook.line.setFill(); NSRect(x: GuideWindow.left + 1, y: rule, width: bounds.width, height: 1).fill() }
        }
    }
    private final class Content: NSView {
        override var isFlipped: Bool { true }
    }
    static let left: CGFloat = 432, margin: CGFloat = 32
    static let size = NSSize(width: 960, height: 620), least = NSSize(width: 880, height: 580)

    init(_ run: @escaping (String) -> Void) {
        self.run = run
        let w = GuidePanel(contentRect: NSRect(origin: .zero, size: Self.size), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: true)
        w.title = "设置引导"
        w.titleVisibility = .hidden
        w.titlebarAppearsTransparent = true
        w.isReleasedWhenClosed = false
        w.isRestorable = false
        w.isMovableByWindowBackground = true
        w.contentMinSize = Self.least
        w.backgroundColor = GuideLook.page
        w.tabbingMode = .disallowed
        w.collectionBehavior = [.fullScreenNone]
        super.init(window: w)
        w.delegate = self
        w.contentView = root
        w.center()
        steps = GuideStep.allCases.map { GuideStepRow($0, Self.names[$0]!, run) }
        scroll.drawsBackground = false
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.scrollerStyle = .overlay
        scroll.documentView = content
        for v in [heading, sentence, scroll, office] as [NSView] + steps { root.addSubview(v) }
        heading.setAccessibilityRole(.init(rawValue: "AXHeading"))
        root.arrange = { [weak self] in self?.arrange() }
    }
    required init?(coder: NSCoder) { fatalError() }

    func windowWillClose(_ n: Notification) { closed() }
    func windowDidBecomeKey(_ n: Notification) { cameToFront() }

    func show(_ p: GuidePage, step s: GuideStep, done: Set<GuideStep>, details d: Bool, copied c: String?, moving: Bool) {
        for r in steps { r.show(done: done.contains(r.step), here: r.step == s, moving: moving) }
        office.seat(Set(done.map(\.rawValue)), moving: moving)
        guard p != page || s != step || d != details || c != copied else { return }
        let turned = s != step, focus = (window?.firstResponder as? NSView)?.identifier
        page = p
        step = s
        details = d
        copied = c
        heading.stringValue = p.heading
        sentence.stringValue = p.sentence
        content.subviews.forEach { $0.removeFromSuperview() }
        for part in p.parts { content.addSubview(view(of: part)) }
        buttons.forEach { $0.removeFromSuperview() }
        buttons = [p.third.map { GuideButton($0.title, .plain, $0.act, run) }, p.second.map { GuideButton($0.title, .plain, $0.act, run) }, GuideButton(p.main.title, .main, p.main.act, run)].compactMap { $0 }
        for (b, a) in zip(buttons.reversed(), [p.main, p.second, p.third].compactMap { $0 }) { b.isEnabled = a.enabled }
        buttons.forEach(root.addSubview)
        arrange()
        if turned { scroll.contentView.scroll(to: .zero) }
        window?.recalculateKeyViewLoop()
        // Whoever moves with the keyboard stays where they were, or starts at the main button.
        let all = steps as [NSView] + self.all(content) + buttons
        if !turned, let focus, let same = all.first(where: { $0.identifier == focus && $0.acceptsFirstResponder }) { window?.makeFirstResponder(same) } else if let b = buttons.last, b.isEnabled { window?.makeFirstResponder(b) } else { window?.makeFirstResponder(nil) }
        if turned { NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested, userInfo: [.announcement: p.heading + "。" + p.sentence, .priority: NSAccessibilityPriorityLevel.medium.rawValue]) }
    }

    private func all(_ v: NSView) -> [NSView] { v.subviews.flatMap { [$0] + all($0) } }

    private func view(of part: GuidePage.Part) -> GuideBlock {
        switch part {
        case .rows(let rows): GuideCard(rows.map { GuideRowView($0, copied: copied, run) })
        case .strip(let rows): GuideStrip(rows)
        case .picks(let picks, let beside): GuidePicks(picks, beside: beside, run)
        case .text(let t): Paragraph(t)
        case .trouble(let t): GuideTroubleView(t, open: details, run)
        case .badges: GuideBadge([("3", "图标上的数字是“待我处理”的事项数量。没有待处理事项时不显示。"), ("—", "暂时无法确认数量。")])
        }
    }
    private final class Paragraph: GuideBlock {
        let words: GuideWords
        init(_ t: String) { words = GuideWords(t, size: 12.5, color: GuideLook.t3); super.init(frame: .zero); addSubview(words) }
        required init?(coder: NSCoder) { fatalError() }
        override func fit(_ width: CGFloat) -> CGFloat { frame.size = NSSize(width: width, height: words.put(0, 0, width)); return frame.height }
    }

    private func arrange() {
        let b = root.bounds, x = Self.left + Self.margin, w = b.width - x - Self.margin
        guard w > 100 else { return }
        office.frame = NSRect(x: 24, y: 46, width: 384, height: 238)
        for (i, r) in steps.enumerated() { r.frame = NSRect(x: 24, y: 300 + CGFloat(i) * 36, width: 384, height: 34) }
        var y: CGFloat = 46
        y += heading.put(x, y, w) + 8
        // Always the room of two lines, so that nothing below moves from step to step.
        y += max(sentence.put(x, y, w), 36) + 14
        var right = b.width - Self.margin
        for v in buttons.reversed() { let s = v.intrinsicContentSize; right -= s.width; v.frame = NSRect(x: right, y: b.height - 58, width: s.width, height: s.height); right -= 10 }
        let bottom = b.height - 74
        // The frames of the content end on the window's margin; the scroller lies in the margin.
        scroll.frame = NSRect(x: x - 2, y: y, width: w + Self.margin, height: bottom - y)
        var h: CGFloat = 1
        for v in content.subviews.compactMap({ $0 as? GuideBlock }) { let one = v.fit(w); v.frame.origin = NSPoint(x: 2, y: h); h += one + 12 }
        content.frame.size = NSSize(width: w + Self.margin, height: max(h - 11, 1))
        root.rule = bottom
        root.more = h - 11 > bottom - y
    }
}

/// Esc closes the guide.
final class GuidePanel: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
    override func cancelOperation(_ sender: Any?) { performClose(sender) }
}
