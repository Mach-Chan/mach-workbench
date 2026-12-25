import AppKit
import MachCore

/// Colours of the page (public/style.css), light and dark.
enum GuideLook {
    private static func pair(_ light: Int, _ dark: Int) -> NSColor {
        func c(_ v: Int) -> NSColor { NSColor(srgbRed: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1) }
        return NSColor(name: nil) { $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? c(dark) : c(light) }
    }
    static let page = pair(0xFFFFFF, 0x1C1E32), side = pair(0xF7F8FC, 0x151628), soft = pair(0xF7F8FC, 0x151628)
    static let line = pair(0xE3E5EE, 0x454863), fine = pair(0xEEF0F5, 0x35384F)
    static let t1 = pair(0x1E2438, 0xF2F2FF), t2 = pair(0x4A5068, 0xCFD2E6), t3 = pair(0x6B7189, 0xADB4D1), t4 = pair(0xA6ABBD, 0x7E84A3)
    static let accent = NSColor(srgbRed: 0x57 / 255, green: 0x58 / 255, blue: 0xD9 / 255, alpha: 1), accentInk = pair(0x4647C4, 0x9E9EEE)
    static let chosen = pair(0xE8E8FB, 0x282B44)
    static let ok = pair(0x2F8A5B, 0x7CF2C4), okSoft = pair(0xE2F7EE, 0x244B3C)
    static let warn = pair(0xA8670A, 0xFACF91), warnSoft = pair(0xFFF7E8, 0x3A3226)
    static let mono = NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)
}

/// Everything on the guide lays itself out for a width and says how high it is. Top to bottom, no constraints.
@MainActor
class GuideBlock: NSView {
    override var isFlipped: Bool { true }
    func fit(_ width: CGFloat) -> CGFloat { 0 }
}

/// Text that never gets cut: it wraps, and its height follows.
final class GuideWords: NSTextField {
    convenience init(_ text: String, size: CGFloat = 13, weight: NSFont.Weight = .regular, color: NSColor = GuideLook.t2, font: NSFont? = nil) {
        self.init(wrappingLabelWithString: text)
        self.font = font ?? .systemFont(ofSize: size, weight: weight)
        textColor = color
        isSelectable = false
        lineBreakStrategy = .standard
    }
    func height(_ width: CGFloat) -> CGFloat { stringValue.isEmpty ? 0 : ceil(cell!.cellSize(forBounds: NSRect(x: 0, y: 0, width: width, height: 9999)).height) }
    var natural: CGFloat { ceil(cell!.cellSize(forBounds: NSRect(x: 0, y: 0, width: 9999, height: 9999)).width) }
    @discardableResult func put(_ x: CGFloat, _ y: CGFloat, _ width: CGFloat) -> CGFloat { let h = height(width); frame = NSRect(x: x, y: y, width: width, height: h); return h }
}

/// A button of the guide. Reached with Tab whatever the system setting says; Return belongs to the main one.
final class GuideButton: NSButton {
    enum Kind { case main, plain, small, quiet }
    let kind: Kind, act: String
    private let run: (String) -> Void

    init(_ title: String, _ kind: Kind, _ act: String, _ run: @escaping (String) -> Void) {
        self.kind = kind
        self.act = act
        self.run = run
        super.init(frame: .zero)
        self.title = title
        isBordered = false
        font = .systemFont(ofSize: kind == .small || kind == .quiet ? 12 : 13, weight: kind == .main ? .semibold : .medium)
        target = self
        action = #selector(press)
        if kind == .main { keyEquivalent = "\r" }
        setButtonType(.momentaryChange)
        focusRingType = .exterior
        identifier = .init(act)
    }
    required init?(coder: NSCoder) { fatalError() }
    @objc private func press() { run(act) }

    override var acceptsFirstResponder: Bool { isEnabled }
    override var canBecomeKeyView: Bool { isEnabled && !isHiddenOrHasHiddenAncestor }
    override var intrinsicContentSize: NSSize {
        let w = ceil((title as NSString).size(withAttributes: [.font: font!]).width)
        return switch kind {
        case .main: NSSize(width: max(112, w + 36), height: 34)
        case .plain: NSSize(width: w + 28, height: 34)
        case .small: NSSize(width: w + 20, height: 26)
        case .quiet: NSSize(width: w + 8, height: 26)
        }
    }
    private var shape: NSBezierPath { let r: CGFloat = kind == .main || kind == .plain ? 8 : 6; return NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: r, yRadius: r) }
    override var focusRingMaskBounds: NSRect { bounds }
    override func drawFocusRingMask() { shape.fill() }
    override func draw(_ dirty: NSRect) {
        var ink = GuideLook.t1
        switch kind {
        case .main:
            (isEnabled ? GuideLook.accent : GuideLook.fine).setFill()
            shape.fill()
            ink = isEnabled ? .white : GuideLook.t3
        case .plain, .small:
            GuideLook.page.setFill(); shape.fill()
            GuideLook.line.setStroke(); shape.stroke()
            if !isEnabled { ink = GuideLook.t4 }
        case .quiet: ink = isEnabled ? GuideLook.accentInk : GuideLook.t4
        }
        if isHighlighted { NSColor.black.withAlphaComponent(0.12).setFill(); shape.fill() }
        let text = NSAttributedString(string: title, attributes: [.font: font!, .foregroundColor: ink]), s = text.size()
        text.draw(at: NSPoint(x: (bounds.width - s.width) / 2, y: (bounds.height - s.height) / 2))
    }
    override func resetCursorRects() { if isEnabled { addCursorRect(bounds, cursor: .pointingHand) } }
}

/// The little sign in front of a line.
enum GuideMark: Equatable {
    case ok, warn, open, busy, number(Int), dot
    @MainActor func draw(in r: NSRect, part: CGFloat = 1) {
        let ring = NSBezierPath(ovalIn: r.insetBy(dx: 0.75, dy: 0.75))
        ring.lineWidth = 1.5
        func text(_ s: String, _ color: NSColor, _ size: CGFloat) {
            let t = NSAttributedString(string: s, attributes: [.font: NSFont.monospacedDigitSystemFont(ofSize: size, weight: .semibold), .foregroundColor: color]), z = t.size()
            t.draw(at: NSPoint(x: r.midX - z.width / 2, y: r.midY - z.height / 2))
        }
        switch self {
        case .ok:
            GuideLook.okSoft.setFill(); ring.fill()
            let points = [NSPoint(x: 0.28, y: 0.52), NSPoint(x: 0.44, y: 0.68), NSPoint(x: 0.73, y: 0.35)].map { NSPoint(x: r.minX + $0.x * r.width, y: r.minY + $0.y * r.height) }
            let first = hypot(points[1].x - points[0].x, points[1].y - points[0].y), second = hypot(points[2].x - points[1].x, points[2].y - points[1].y)
            var left = (first + second) * part
            let tick = NSBezierPath()
            tick.move(to: points[0])
            for (a, b, length) in [(points[0], points[1], first), (points[1], points[2], second)] where left > 0 {
                let k = min(1, left / length)
                tick.line(to: NSPoint(x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k))
                left -= length
            }
            tick.lineWidth = 1.8; tick.lineCapStyle = .round; tick.lineJoinStyle = .round
            GuideLook.ok.setStroke(); tick.stroke()
        case .warn: GuideLook.warnSoft.setFill(); ring.fill(); GuideLook.warn.setStroke(); ring.lineWidth = 1; ring.stroke(); text("!", GuideLook.warn, 11)
        case .open: GuideLook.t4.setStroke(); ring.stroke()
        case .busy: GuideLook.accentInk.setStroke(); ring.setLineDash([2.5, 2.5], count: 2, phase: 0); ring.stroke()
        case .number(let n): GuideLook.t4.setStroke(); ring.stroke(); text(String(n), GuideLook.t3, 10.5)
        case .dot: GuideLook.t4.setFill(); NSBezierPath(ovalIn: NSRect(x: r.midX - 2, y: r.midY - 2, width: 4, height: 4)).fill()
        }
    }
    var word: String { switch self { case .ok: "已就绪"; case .warn: "需要处理"; case .busy: "正在检查"; default: "" } }
}

/// Runs a movement once, from 0 to 1, and stops. Without movement it is at its end at once.
@MainActor
final class GuideEase {
    private var timer: Timer?
    static var still: () -> Bool = { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }
    func run(_ seconds: Double, _ step: @escaping @MainActor (CGFloat) -> Void) {
        timer?.invalidate()
        guard !Self.still() else { step(1); return }
        let from = CACurrentMediaTime()
        let t = Timer(timeInterval: 1 / 60, repeats: true) { [weak self] t in
            MainActor.assumeIsolated {
                let x = min(1, (CACurrentMediaTime() - from) / seconds)
                step(CGFloat(x * x * (3 - 2 * x)))
                if x >= 1 { t.invalidate(); self?.timer = nil }
            }
        }
        timer = t
        RunLoop.main.add(t, forMode: .common)
    }
    var running: Bool { timer != nil }
}

/// The office. Every step in order brings one colleague to a desk; when all are there the lights go on.
final class GuideOffice: NSView {
    private let sheet: CGImage?
    private var rooms: [GuideArt.Light: CGImage] = [:], people: [GuideArt.Light: [CGImage]] = [:]
    private(set) var seated = Set<Int>()
    private var here = [CGFloat](repeating: 0, count: 7), bright: CGFloat = 0
    private let ease = GuideEase()

    override init(frame: NSRect) {
        sheet = Bundle.main.url(forResource: "office", withExtension: "png").flatMap { NSImage(contentsOf: $0)?.cgImage(forProposedRect: nil, context: nil, hints: nil) }
        super.init(frame: frame)
        for (light, patches) in GuideArt.people {
            rooms[light] = sheet?.cropping(to: CGRect(origin: CGPoint(x: CGFloat(light.rawValue) * GuideArt.room.width, y: 0), size: GuideArt.room))
            people[light] = patches.compactMap { sheet?.cropping(to: CGRect(origin: $0.from, size: $0.size)) }
        }
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
        tell()
    }
    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }

    private func tell() { setAccessibilityLabel(seated.count == 7 ? "办公室：灯已亮，7 位同事均已就位" : seated.isEmpty ? "办公室：暂无人员" : "办公室：\(seated.count) 位同事已就位，共 7 位") }

    func seat(_ who: Set<Int>, moving: Bool) {
        guard who != seated else { return }
        seated = who
        tell()
        let from = here, light = bright, all: CGFloat = who.count == 7 ? 1 : 0
        let step: @MainActor (CGFloat) -> Void = { [weak self] x in
            guard let self else { return }
            for k in 0..<7 { here[k] = from[k] + ((who.contains(k) ? 1 : 0) - from[k]) * x }
            bright = light + (all - light) * x
            needsDisplay = true
        }
        if moving { ease.run(0.42, step) } else { step(1) }
    }

    override func draw(_ dirty: NSRect) {
        guard let g = NSGraphicsContext.current?.cgContext else { return }
        g.saveGState()
        defer { g.restoreGState() }
        NSBezierPath(roundedRect: bounds, xRadius: 10, yRadius: 10).addClip()
        g.interpolationQuality = .none
        g.setShouldAntialias(false)
        let k = bounds.width / GuideArt.room.width
        func put(_ image: CGImage?, _ r: CGRect, _ alpha: CGFloat) {
            guard let image, alpha > 0 else { return }
            g.saveGState()
            g.setAlpha(alpha)
            g.translateBy(x: r.minX * k, y: r.maxY * k)
            g.scaleBy(x: 1, y: -1)
            g.draw(image, in: CGRect(x: 0, y: 0, width: r.width * k, height: r.height * k))
            g.restoreGState()
        }
        func scene(_ light: GuideArt.Light, _ alpha: CGFloat) {
            guard alpha > 0 else { return }
            put(rooms[light], CGRect(origin: .zero, size: GuideArt.room), alpha)
            for (i, p) in (GuideArt.people[light] ?? []).enumerated() where people[light]?.indices.contains(i) == true { put(people[light]![i], CGRect(origin: p.at, size: p.size), alpha * here[i]) }
        }
        let dark = effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
        scene(.off, 1)
        scene(dark ? .on : .day, bright)
    }
}

/// One of the seven steps on the left. Any of them can be opened at any time.
final class GuideStepRow: NSButton {
    let step: GuideStep, name: String
    private let run: (String) -> Void
    private let ease = GuideEase()
    private var part: CGFloat = 1
    private(set) var done = false, here = false

    init(_ step: GuideStep, _ name: String, _ run: @escaping (String) -> Void) {
        self.step = step
        self.name = name
        self.run = run
        super.init(frame: .zero)
        title = name
        isBordered = false
        setButtonType(.momentaryChange)
        target = self
        action = #selector(press)
        identifier = .init("step:\(step.rawValue)")
    }
    required init?(coder: NSCoder) { fatalError() }
    @objc private func press() { run("step:\(step.rawValue)") }
    override var isFlipped: Bool { true }
    override var acceptsFirstResponder: Bool { true }
    override var canBecomeKeyView: Bool { !isHiddenOrHasHiddenAncestor }
    override var focusRingMaskBounds: NSRect { bounds }
    override func drawFocusRingMask() { NSBezierPath(roundedRect: bounds, xRadius: 7, yRadius: 7).fill() }

    func show(done d: Bool, here h: Bool, moving: Bool) {
        let fresh = d && !done
        done = d
        here = h
        setAccessibilityLabel("第 \(step.rawValue + 1) 步，\(name)" + (d ? "，已完成" : "") + (h ? "，当前步骤" : ""))
        if fresh, moving { part = 0; ease.run(0.26) { [weak self] x in self?.part = x; self?.needsDisplay = true } } else if !d { part = 1 }
        needsDisplay = true
    }
    override func draw(_ dirty: NSRect) {
        if here { GuideLook.chosen.setFill(); NSBezierPath(roundedRect: bounds, xRadius: 7, yRadius: 7).fill() }
        (done ? GuideMark.ok : .number(step.rawValue + 1)).draw(in: NSRect(x: 10, y: (bounds.height - 18) / 2, width: 18, height: 18), part: part)
        let t = NSAttributedString(string: name, attributes: [.font: NSFont.systemFont(ofSize: 13, weight: here ? .semibold : .medium), .foregroundColor: here ? GuideLook.t1 : GuideLook.t2])
        t.draw(at: NSPoint(x: 38, y: (bounds.height - t.size().height) / 2))
    }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }
}

/// A command or a message to copy.
final class GuideCopy: GuideBlock {
    private let text: GuideWords, button: GuideButton
    init(_ command: String, mono: Bool, copied: Bool, _ run: @escaping (String) -> Void) {
        text = GuideWords(command, color: GuideLook.t1, font: mono ? GuideLook.mono : .systemFont(ofSize: 13))
        button = GuideButton(copied ? "已拷贝" : "拷贝", .quiet, "copy:" + command, run)
        super.init(frame: .zero)
        text.isSelectable = true
        text.lineBreakMode = .byCharWrapping
        button.setAccessibilityLabel((copied ? "已拷贝：" : "拷贝：") + command)
        addSubview(text)
        addSubview(button)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func fit(_ width: CGFloat) -> CGFloat {
        let b: CGFloat = 52, h = text.put(10, 7, width - b - 20)
        frame.size = NSSize(width: width, height: max(32, h + 14))
        text.frame.origin.y = (frame.height - h) / 2
        button.frame = NSRect(x: width - b - 4, y: (frame.height - 26) / 2, width: b, height: 26)
        return frame.height
    }
    override func draw(_ dirty: NSRect) { GuideLook.soft.setFill(); GuideLook.line.setStroke(); let p = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 6, yRadius: 6); p.fill(); p.stroke() }
}

struct GuideRow: Equatable {
    struct Link: Equatable { var title: String, act: String, label: String }
    var mark: GuideMark, title: String, detail = "", value = "", command: String? = nil, mono = true, link: Link? = nil
}

/// A line with a sign, what it is, how it stands, and, when something is to be done, the command for it.
final class GuideRowView: GuideBlock {
    private let row: GuideRow, title: GuideWords, detail: GuideWords, value: GuideWords
    private var copy: GuideCopy?, link: GuideButton?
    private let pad: CGFloat = 12, text: CGFloat = 38

    init(_ row: GuideRow, copied: String?, _ run: @escaping (String) -> Void) {
        self.row = row
        title = GuideWords(row.title, weight: row.value.isEmpty && row.detail.isEmpty ? .regular : .semibold, color: GuideLook.t1)
        detail = GuideWords(row.detail, size: 12, color: GuideLook.t3)
        value = GuideWords(row.value, size: 12, color: row.mark == .warn ? GuideLook.warn : row.mark == .ok ? GuideLook.t2 : GuideLook.t3)
        super.init(frame: .zero)
        for v in [title, detail, value] where !v.stringValue.isEmpty { v.setAccessibilityElement(false); addSubview(v) }
        if let c = row.command { copy = GuideCopy(c, mono: row.mono, copied: copied == c, run); addSubview(copy!) }
        if let l = row.link { link = GuideButton(l.title, .small, l.act, run); link!.setAccessibilityLabel(l.label); addSubview(link!) }
        setAccessibilityElement(true)
        setAccessibilityRole(.group)
        setAccessibilityLabel([row.title, row.detail, row.value, row.mark.word].filter { !$0.isEmpty }.joined(separator: "，"))
    }
    required init?(coder: NSCoder) { fatalError() }

    override func fit(_ width: CGFloat) -> CGFloat {
        let link = self.link?.intrinsicContentSize ?? .zero, beside = copy == nil && link.width > 0
        var right = width - pad
        if beside { right -= link.width + 10 }
        var y: CGFloat = 9
        let v = row.value.isEmpty ? 0 : value.natural
        if v > 0 { value.put(right - v, y + 1, v); right -= v + 10 }
        let room = right - text, one = title.natural, two = row.detail.isEmpty ? 0 : detail.natural
        if two > 0, one + 8 + two <= room {
            title.put(text, y, one)
            detail.put(text + one + 8, y + 1, two)
            y += title.frame.height
        } else {
            y += title.put(text, y, room)
            if two > 0 { y += 1 + detail.put(text, y + 1, room) }
        }
        if beside { self.link!.frame = NSRect(x: width - pad - link.width, y: (y + 9 - link.height) / 2, width: link.width, height: link.height) }
        if let copy {
            y += 7
            let w = width - text - pad - (link.width > 0 ? link.width + 8 : 0), h = copy.fit(w)
            copy.frame.origin = NSPoint(x: text, y: y)
            self.link?.frame = NSRect(x: width - pad - link.width, y: y + (h - link.height) / 2, width: link.width, height: link.height)
            y += h + 2
        }
        frame.size = NSSize(width: width, height: y + 9)
        return frame.height
    }
    override func draw(_ dirty: NSRect) { row.mark.draw(in: NSRect(x: pad, y: 9, width: 16, height: 16)) }
}

/// Lines in a frame.
final class GuideCard: GuideBlock {
    private let rows: [GuideBlock]
    init(_ rows: [GuideBlock]) { self.rows = rows; super.init(frame: .zero); rows.forEach(addSubview) }
    required init?(coder: NSCoder) { fatalError() }
    override func fit(_ width: CGFloat) -> CGFloat {
        var y: CGFloat = 1
        for r in rows { let h = r.fit(width); r.frame.origin = NSPoint(x: 0, y: y); y += h + 1 }
        frame.size = NSSize(width: width, height: y)
        return y
    }
    override func draw(_ dirty: NSRect) {
        GuideLook.line.setStroke()
        NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 9, yRadius: 9).stroke()
        GuideLook.fine.setFill()
        for r in rows.dropFirst() { NSRect(x: 12, y: r.frame.minY - 1, width: bounds.width - 24, height: 1).fill() }
    }
}

/// Several short states in one line.
final class GuideStrip: GuideBlock {
    private final class Cell: GuideBlock {
        let row: GuideRow, title: GuideWords, value: GuideWords
        init(_ r: GuideRow) {
            row = r
            title = GuideWords(r.title, weight: .semibold, color: GuideLook.t1)
            value = GuideWords(r.value, size: 12, color: GuideLook.t3)
            super.init(frame: .zero)
            for v in [title, value] { v.setAccessibilityElement(false); addSubview(v) }
            setAccessibilityElement(true)
            setAccessibilityRole(.group)
            setAccessibilityLabel(r.title + "，" + r.value)
        }
        required init?(coder: NSCoder) { fatalError() }
        override func fit(_ width: CGFloat) -> CGFloat {
            title.put(22, 0, title.natural)
            value.put(title.frame.maxX + 6, 1, value.natural)
            frame.size = NSSize(width: value.frame.maxX, height: 17)
            return 17
        }
        override func draw(_ dirty: NSRect) { row.mark.draw(in: NSRect(x: 0, y: 0, width: 16, height: 16)) }
    }
    private let cells: [Cell]
    init(_ rows: [GuideRow]) { cells = rows.map(Cell.init); super.init(frame: .zero); cells.forEach(addSubview) }
    required init?(coder: NSCoder) { fatalError() }
    override func fit(_ width: CGFloat) -> CGFloat {
        cells.forEach { _ = $0.fit(width) }
        let gap = max(12, (width - 24 - cells.reduce(0) { $0 + $1.frame.width }) / CGFloat(max(1, cells.count - 1)))
        var x: CGFloat = 12
        for c in cells { c.frame.origin = NSPoint(x: x, y: 10); x += c.frame.width + gap }
        frame.size = NSSize(width: width, height: 37)
        return 37
    }
    override func draw(_ dirty: NSRect) { GuideLook.line.setStroke(); NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 9, yRadius: 9).stroke() }
}

/// One of several: a folder, or the program for the main session.
final class GuideChoice: NSButton {
    private let run: (String) -> Void, act: String, chosen: Bool, note: String, wide: Bool
    init(_ title: String, note: String = "", chosen: Bool, wide: Bool, _ act: String, _ run: @escaping (String) -> Void) {
        self.run = run
        self.act = act
        self.chosen = chosen
        self.note = note
        self.wide = wide
        super.init(frame: .zero)
        self.title = title
        isBordered = false
        setButtonType(.momentaryChange)
        target = self
        action = #selector(press)
        identifier = .init(act)
        toolTip = title
        setAccessibilityRole(.radioButton)
        setAccessibilityLabel(title + (note.isEmpty ? "" : "，" + note))
        setAccessibilityValue(chosen ? 1 : 0)
    }
    required init?(coder: NSCoder) { fatalError() }
    @objc private func press() { run(act) }
    override var isFlipped: Bool { true }
    override var acceptsFirstResponder: Bool { isEnabled }
    override var canBecomeKeyView: Bool { isEnabled && !isHiddenOrHasHiddenAncestor }
    override var focusRingMaskBounds: NSRect { bounds }
    private var shape: NSBezierPath { NSBezierPath(roundedRect: bounds.insetBy(dx: 0.75, dy: 0.75), xRadius: 8, yRadius: 8) }
    override func drawFocusRingMask() { shape.fill() }
    override func draw(_ dirty: NSRect) {
        let p = shape
        (chosen ? GuideLook.chosen : GuideLook.page).setFill(); p.fill()
        (chosen ? GuideLook.accentInk : GuideLook.line).setStroke(); p.lineWidth = chosen ? 1.5 : 1; p.stroke()
        let r = NSRect(x: 13, y: (bounds.height - 14) / 2, width: 14, height: 14), ring = NSBezierPath(ovalIn: r.insetBy(dx: 0.75, dy: 0.75))
        ring.lineWidth = 1.5
        ring.stroke()
        if chosen { GuideLook.accentInk.setFill(); NSBezierPath(ovalIn: r.insetBy(dx: 4, dy: 4)).fill() }
        let cut = NSMutableParagraphStyle()
        cut.lineBreakMode = .byTruncatingMiddle // a path keeps both ends; the whole of it is in the tooltip
        let t = NSAttributedString(string: title, attributes: [.font: NSFont.systemFont(ofSize: 13, weight: .medium), .foregroundColor: isEnabled ? GuideLook.t1 : GuideLook.t4, .paragraphStyle: cut])
        let n = NSAttributedString(string: note, attributes: [.font: NSFont.systemFont(ofSize: 12), .foregroundColor: GuideLook.t3])
        let right = note.isEmpty ? 12 : n.size().width + 22
        t.draw(in: NSRect(x: 36, y: (bounds.height - t.size().height) / 2, width: bounds.width - 36 - right, height: t.size().height))
        if !note.isEmpty { n.draw(at: NSPoint(x: bounds.width - n.size().width - 12, y: (bounds.height - n.size().height) / 2)) }
    }
    override func resetCursorRects() { if isEnabled { addCursorRect(bounds, cursor: .pointingHand) } }
}

struct GuidePick: Equatable { var title: String, note = "", chosen: Bool, enabled = true, act: String }

final class GuidePicks: GuideBlock {
    private let views: [GuideChoice], beside: Bool
    init(_ picks: [GuidePick], beside: Bool, _ run: @escaping (String) -> Void) {
        self.beside = beside
        views = picks.map { let v = GuideChoice($0.title, note: $0.note, chosen: $0.chosen, wide: !beside, $0.act, run); v.isEnabled = $0.enabled; return v }
        super.init(frame: .zero)
        views.forEach(addSubview)
        setAccessibilityElement(true)
        setAccessibilityRole(.radioGroup)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func fit(_ width: CGFloat) -> CGFloat {
        let h: CGFloat = 38
        if beside {
            let w = (width - 8 * CGFloat(views.count - 1)) / CGFloat(views.count)
            for (i, v) in views.enumerated() { v.frame = NSRect(x: CGFloat(i) * (w + 8), y: 0, width: w, height: h) }
            frame.size = NSSize(width: width, height: h)
        } else {
            for (i, v) in views.enumerated() { v.frame = NSRect(x: 0, y: CGFloat(i) * (h + 8), width: width, height: h) }
            frame.size = NSSize(width: width, height: CGFloat(views.count) * (h + 8) - 8)
        }
        return frame.height
    }
}

struct GuideTrouble: Equatable { var what: String, next: String, raw = "" }

/// What happened, what to do, and the raw words behind 详情.
final class GuideTroubleView: GuideBlock {
    private let what: GuideWords, next: GuideWords, raw: GuideWords?, more: GuideButton?
    init(_ t: GuideTrouble, open: Bool, _ run: @escaping (String) -> Void) {
        what = GuideWords(t.what, weight: .semibold, color: GuideLook.t1)
        next = GuideWords(t.next, color: GuideLook.t2)
        more = t.raw.isEmpty ? nil : GuideButton(open ? "收起详情" : "详情", .quiet, "details", run)
        raw = open && !t.raw.isEmpty ? GuideWords(t.raw, color: GuideLook.t2, font: .monospacedSystemFont(ofSize: 11, weight: .regular)) : nil
        super.init(frame: .zero)
        raw?.isSelectable = true
        for v in [what, next, more, raw].compactMap({ $0 as NSView? }) { addSubview(v) }
    }
    required init?(coder: NSCoder) { fatalError() }
    override func fit(_ width: CGFloat) -> CGFloat {
        let x: CGFloat = 38, m = more?.intrinsicContentSize ?? .zero
        var y: CGFloat = 11
        y += what.put(x, y, width - x - 14 - (m.width > 0 ? m.width + 6 : 0))
        more?.frame = NSRect(x: width - m.width - 8, y: 5, width: m.width, height: 24)
        y += 3
        y += next.put(x, y, width - x - 14)
        if let raw { y += 8; y += raw.put(x, y, width - x - 14) }
        frame.size = NSSize(width: width, height: y + 11)
        return frame.height
    }
    override func draw(_ dirty: NSRect) {
        GuideLook.warnSoft.setFill()
        NSBezierPath(roundedRect: bounds, xRadius: 9, yRadius: 9).fill()
        GuideMark.warn.draw(in: NSRect(x: 12, y: 11, width: 16, height: 16))
    }
}

/// How the number on the icon looks.
final class GuideBadge: GuideBlock {
    private let items: [(String?, GuideWords)]
    init(_ list: [(String?, String)]) {
        items = list.map { ($0.0, GuideWords($0.1)) }
        super.init(frame: .zero)
        items.forEach { addSubview($0.1) }
    }
    required init?(coder: NSCoder) { fatalError() }
    override func fit(_ width: CGFloat) -> CGFloat {
        var y: CGFloat = 0
        for (_, w) in items { let h = w.height(width - 74); w.frame = NSRect(x: 74, y: y + max(0, (58 - h) / 2), width: width - 74, height: h); y += max(58, h) + 8 }
        frame.size = NSSize(width: width, height: y - 8)
        return frame.height
    }
    override func draw(_ dirty: NSRect) {
        for (text, w) in items {
            let s: CGFloat = 44, r = NSRect(x: 4, y: w.frame.midY - s / 2, width: s, height: s)
            Look.ink.setFill()
            NSBezierPath(roundedRect: r, xRadius: s * 6.5 / 24, yRadius: s * 6.5 / 24).fill()
            for (points, color) in [([(6.2, 17), (6.2, 7.6), (12, 13.7), (17.8, 7.6)], NSColor.white), ([(17.8, 7.6), (17.8, 17)], Look.mint)] as [([(CGFloat, CGFloat)], NSColor)] {
                let p = NSBezierPath()
                for (i, q) in points.enumerated() { let at = NSPoint(x: r.minX + q.0 / 24 * s, y: r.minY + q.1 / 24 * s); if i == 0 { p.move(to: at) } else { p.line(to: at) } }
                p.lineWidth = 2.1 / 24 * s
                p.lineCapStyle = .square
                color.setStroke()
                p.stroke()
            }
            guard let text else { continue }
            let t = NSAttributedString(string: text, attributes: [.font: NSFont.systemFont(ofSize: 12, weight: .semibold), .foregroundColor: NSColor.white]), z = t.size(), w = max(20, z.width + 11)
            let b = NSRect(x: r.maxX - w + 8, y: r.minY - 6, width: w, height: 20)
            NSColor.systemRed.setFill()
            NSBezierPath(roundedRect: b, xRadius: 10, yRadius: 10).fill()
            t.draw(at: NSPoint(x: b.midX - z.width / 2, y: b.midY - z.height / 2))
        }
    }
}
