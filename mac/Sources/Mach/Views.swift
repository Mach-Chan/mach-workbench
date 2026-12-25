import AppKit

/// Colours of the page, used only until the page itself says which one it has.
enum Look {
    static let canvas = NSColor(name: nil) { a in
        a.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? NSColor(srgbRed: 0x12 / 255, green: 0x13 / 255, blue: 0x23 / 255, alpha: 1)
            : NSColor(srgbRed: 0xF7 / 255, green: 0xF8 / 255, blue: 0xFC / 255, alpha: 1)
    }
    static let ink = NSColor(srgbRed: 0x1B / 255, green: 0x1A / 255, blue: 0x35 / 255, alpha: 1)
    static let mint = NSColor(srgbRed: 0x7C / 255, green: 0xF2 / 255, blue: 0xC4 / 255, alpha: 1)
}

/// A button that says what it does and calls a closure.
final class ActionButton: NSButton {
    private var act: () -> Void = {}
    convenience init(_ title: String, primary: Bool = false, _ act: @escaping () -> Void) {
        self.init(title: title, target: nil, action: nil)
        self.act = act
        target = self
        action = #selector(run)
        bezelStyle = .rounded
        if primary { keyEquivalent = "\r" }
    }
    @objc private func run() { act() }
}

/// The logo. Its two strokes can draw themselves, first the white one, then the mint one.
final class LogoView: NSView {
    private let white = CAShapeLayer(), mint = CAShapeLayer()
    var strokes: (CAShapeLayer, CAShapeLayer) { (white, mint) }
    private let side: CGFloat = 72

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        layer!.backgroundColor = Look.ink.cgColor
        layer!.cornerRadius = side * 6.5 / 24
        layer!.cornerCurve = .continuous
        for (shape, points, color) in [(white, [(6.2, 17), (6.2, 7.6), (12, 13.7), (17.8, 7.6)], NSColor.white), (mint, [(17.8, 7.6), (17.8, 17)], Look.mint)] {
            let path = CGMutablePath()
            path.addLines(between: points.map { CGPoint(x: $0.0 / 24 * side, y: (24 - $0.1) / 24 * side) })
            shape.path = path
            shape.fillColor = nil
            shape.strokeColor = color.cgColor
            shape.lineWidth = 2.1 / 24 * side
            shape.lineCap = .square
            shape.lineJoin = .miter
            layer!.addSublayer(shape)
        }
        // Behind and above the mint stroke the square end of the white one would stick out.
        let behind = CAShapeLayer(), seen = CGMutablePath()
        seen.addRect(CGRect(x: 0, y: 0, width: side / 2, height: side))
        seen.addRect(CGRect(x: side / 2, y: 0, width: (17.8 - 12) / 24 * side, height: (24 - 7.6 + 1.05) / 24 * side))
        behind.path = seen
        white.frame = CGRect(x: 0, y: 0, width: side, height: side)
        white.mask = behind
        translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([widthAnchor.constraint(equalToConstant: side), heightAnchor.constraint(equalToConstant: side)])
        setAccessibilityElement(false)
    }
    required init?(coder: NSCoder) { fatalError() }

    static func lengths(quick: Bool) -> (white: Double, mint: Double) { quick ? (0.16, 0.09) : (0.30, 0.15) }

    /// Returns how long it takes.
    @discardableResult
    func draw(quick: Bool) -> TimeInterval {
        let (first, second) = Self.lengths(quick: quick)
        let now = layer!.convertTime(CACurrentMediaTime(), from: nil)
        for (shape, delay, length) in [(white, 0, first), (mint, first, second)] {
            let a = CABasicAnimation(keyPath: "strokeEnd")
            a.fromValue = 0
            a.toValue = 1
            a.beginTime = now + delay
            a.duration = length
            a.fillMode = .backwards
            a.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            shape.add(a, forKey: "draw")
            // A square cap shows a dot even at length zero.
            let o = CABasicAnimation(keyPath: "opacity")
            o.fromValue = 0
            o.toValue = 1
            o.beginTime = now + delay
            o.duration = 0.02
            o.fillMode = .backwards
            shape.add(o, forKey: "show")
        }
        return first + second
    }
}

extension LogoView {
    /// The same movement as single pictures, for a recording without a screen.
    func hold(at time: Double, quick: Bool) {
        let (first, second) = Self.lengths(quick: quick)
        func ease(_ t: Double) -> CGFloat { let x = min(max(t, 0), 1); return CGFloat(x * x * (3 - 2 * x)) }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        for (shape, part) in [(strokes.0, time / first), (strokes.1, (time - first) / second)] {
            shape.strokeEnd = ease(part)
            shape.opacity = part > 0 ? 1 : 0
        }
        CATransaction.commit()
    }
}

/// Covers the window while there is no page to show: what is going on, or what went wrong and what to do.
final class StatusView: NSView {
    let logo = LogoView()
    private let title = NSTextField(labelWithString: ""), text = NSTextField(wrappingLabelWithString: ""), buttons = NSStackView()
    private let spinner = NSProgressIndicator()
    private(set) var message = ""
    private(set) var actions: [NSButton] = []

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        title.font = .systemFont(ofSize: 15, weight: .semibold)
        title.alignment = .center
        text.alignment = .center
        text.textColor = .secondaryLabelColor
        text.isSelectable = true
        text.preferredMaxLayoutWidth = 420
        spinner.style = .spinning
        spinner.controlSize = .small
        spinner.isDisplayedWhenStopped = false
        buttons.spacing = 8
        let words = NSStackView(views: [title, text, buttons, spinner])
        words.orientation = .vertical
        words.spacing = 10
        words.setCustomSpacing(16, after: text)
        for v in [logo, words] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = false; addSubview(v) }
        NSLayoutConstraint.activate([
            logo.centerXAnchor.constraint(equalTo: centerXAnchor),
            logo.centerYAnchor.constraint(equalTo: centerYAnchor, constant: -64),
            words.topAnchor.constraint(equalTo: logo.bottomAnchor, constant: 24),
            words.centerXAnchor.constraint(equalTo: centerXAnchor),
            text.widthAnchor.constraint(lessThanOrEqualToConstant: 420),
            words.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor, constant: -40),
        ])
    }
    required init?(coder: NSCoder) { fatalError() }
    override var wantsUpdateLayer: Bool { true }
    override func updateLayer() { layer?.backgroundColor = Look.canvas.cgColor }

    func say(_ head: String, _ body: String = "", working: Bool = false, actions: [NSButton] = []) {
        title.stringValue = head
        text.stringValue = body
        text.isHidden = body.isEmpty
        message = body.isEmpty ? head : head + "\n" + body
        self.actions = actions
        buttons.setViews(actions, in: .center)
        buttons.isHidden = actions.isEmpty
        if working { spinner.startAnimation(nil) } else { spinner.stopAnimation(nil) }
        if !message.isEmpty { NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested, userInfo: [.announcement: message, .priority: NSAccessibilityPriorityLevel.medium.rawValue]) }
    }
}

/// One line above the page. The page stays usable below it.
final class NoticeBar: NSView {
    private let text = NSTextField(labelWithString: ""), row = NSStackView()
    private var height: NSLayoutConstraint!
    private(set) var message = ""
    private(set) var actions: [NSButton] = []

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        clipsToBounds = true
        text.lineBreakMode = .byTruncatingTail
        text.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        row.spacing = 8
        row.translatesAutoresizingMaskIntoConstraints = false
        translatesAutoresizingMaskIntoConstraints = false
        addSubview(row)
        height = heightAnchor.constraint(equalToConstant: 0)
        NSLayoutConstraint.activate([
            height, row.centerXAnchor.constraint(equalTo: centerXAnchor), row.topAnchor.constraint(equalTo: topAnchor, constant: 4),
            row.heightAnchor.constraint(equalToConstant: 28), row.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor, constant: -24),
        ])
        isHidden = true
    }
    required init?(coder: NSCoder) { fatalError() }

    func say(_ words: String, actions: [NSButton] = []) {
        message = words
        text.stringValue = words
        text.toolTip = words
        self.actions = actions
        for b in actions { b.controlSize = .small }
        row.setViews([text] + actions, in: .center)
        isHidden = false
        height.constant = 36
        NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested, userInfo: [.announcement: words, .priority: NSAccessibilityPriorityLevel.medium.rawValue])
    }
    func clear() {
        message = ""
        actions = []
        height.constant = 0
        isHidden = true
    }
}
