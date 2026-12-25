#if DRIVER
import AppKit
import MachCore

/// The guide's part of the off-screen test mode. Nothing here opens Terminal, a panel or a question of the system.
@MainActor
final class RecordedGuideOutside: GuideOutside {
    var folder: [URL?] = [], yes = true, terminal = true, log: [String] = []
    func chooseFolder(_ message: String, button: String, over window: NSWindow?) async -> URL? { log.append("choose \(button)"); return folder.isEmpty ? nil : folder.removeFirst() }
    func confirm(_ text: String, button: String, over window: NSWindow?) async -> Bool { log.append("confirm \(button)"); return yes }
    func openInTerminal(_ file: URL) async -> Bool { log.append("terminal \(file.path)"); return terminal }
    func copy(_ text: String) { log.append("copy \(text)") }
}

extension GuidePlace {
    /// Read from the environment: a home, a root for the programs, a source for the download, and ports.
    static func test(_ outside: GuideOutside) -> GuidePlace {
        let e = ProcessInfo.processInfo.environment
        var p = GuidePlace()
        if let home = e["MACH_TEST_USER_HOME"] { p.finder = GuideFinder(home: URL(filePath: home), root: e["MACH_TEST_ROOT"] ?? "", user: "someone", shell: nil, developerTools: (e["MACH_TEST_ROOT"] ?? "") + "/usr/bin/xcode-select") }
        if let s = e["MACH_TEST_SOURCE"] { p.source = s }
        if let s = e["MACH_TEST_PORTS"] { let a = s.split(separator: ",").compactMap { Int($0) }; p.ports = a; p.samplePorts = a }
        p.outside = outside
        return p
    }
}

@MainActor
enum GuideDriver {
    static let outside = RecordedGuideOutside()

    static func obey(_ c: [String: Any], _ app: AppDelegate) async -> Any? {
        let guide = app.guide, w = guide.window
        switch c["guide"] as? String {
        case "open": guide.open((c["step"] as? Int).flatMap(GuideStep.init)); return true
        case "menu": return NSApp.sendAction(#selector(AppDelegate.showGuide(_:)), to: app, from: nil)
        case "front": guide.cameToFront(); return true
        case "press": // what a click does, on the button itself
            guard let all = w.map({ $0.buttons.reversed() as [NSView] + views($0.window!.contentView!) }), let b = all.compactMap({ $0 as? NSButton }).first(where: { $0.title == c["title"] as? String || $0.identifier?.rawValue == c["act"] as? String }), b.isEnabled else { return false }
            b.performClick(nil)
            return true
        case "key": // a key as it arrives in the window
            guard let win = w?.window else { return false }
            let k = c["key"] as! String, code = UInt16(["\r": 36, "\u{1B}": 53, "\t": 48, " ": 49][k] ?? 0)
            func event(_ t: NSEvent.EventType) -> NSEvent { NSEvent.keyEvent(with: t, location: .zero, modifierFlags: c["shift"] as? Bool == true ? .shift : [], timestamp: 0, windowNumber: win.windowNumber, context: nil, characters: k, charactersIgnoringModifiers: k, isARepeat: false, keyCode: code)! }
            if k == "\t" { if c["shift"] as? Bool == true { win.selectPreviousKeyView(nil) } else { win.selectNextKeyView(nil) } }
            else if k == "\u{1B}" { win.firstResponder?.tryToPerform(#selector(NSResponder.cancelOperation(_:)), with: nil) }
            else if k == "\r" { return win.performKeyEquivalent(with: event(.keyDown)) }
            else { win.sendEvent(event(.keyDown)); win.sendEvent(event(.keyUp)) }
            return (win.firstResponder as? NSView)?.identifier?.rawValue ?? "none"
        case "close": w?.window?.performClose(nil); if guide.window != nil { w?.window?.close() }; return true
        case "size": w?.window?.setContentSize(NSSize(width: c["w"] as! Double, height: c["h"] as! Double)); w?.window?.contentView?.layoutSubtreeIfNeeded(); return true
        case "scroll": // the end of a long step
            if let s = w.flatMap({ views($0.window!.contentView!).compactMap { $0 as? NSScrollView }.first }), let d = s.documentView { s.contentView.scroll(to: NSPoint(x: 0, y: max(0, d.frame.height - s.contentView.bounds.height))) }
            return true
        case "shot": return w?.window?.contentView.flatMap { shot($0, c["to"] as! String, c["scale"] as? Double ?? 2) } ?? false
        case "film": return await film(c, guide)
        case "check": return w.map { faults($0) } ?? ["no window"]
        case "names": return w.map { win in views(win.window!.contentView!).filter { $0.acceptsFirstResponder && $0 is NSButton }.map { ($0.accessibilityLabel() ?? "").isEmpty ? (($0 as? NSButton)?.title ?? "") : $0.accessibilityLabel()! } }
        case "sample": return guide.sample.map { ["bar": $0.bar.message, "url": $0.pane.view.url?.absoluteString ?? "", "title": $0.pane.view.title ?? ""] }
        case "samplejs": return try? await guide.sample?.pane.view.callAsyncJavaScript(c["js"] as! String, arguments: [:], in: nil, contentWorld: .page)
        case "leave": guide.sample?.window?.close(); return true
        case "set":
            if let f = c["folders"] as? [Any] { outside.folder = f.map { ($0 as? String).map { URL(filePath: $0) } } }
            if let y = c["yes"] as? Bool { outside.yes = y }
            if let y = c["terminal"] as? Bool { outside.terminal = y }
            return true
        default: return state(app)
        }
    }

    static func views(_ v: NSView) -> [NSView] { v.subviews.flatMap { [$0] + views($0) } }

    static func state(_ app: AppDelegate) -> [String: Any] {
        let g = app.guide
        guard let w = g.window, let p = w.page else { return ["open": false, "log": outside.log, "sample": g.sample != nil] }
        var rows: [String] = []
        for part in p.parts {
            switch part {
            case .rows(let all), .strip(let all): rows += all.map { "\($0.mark)|\($0.title)|\($0.detail)|\($0.value)|\($0.command ?? "")" }
            case .picks(let all, _): rows += all.map { "\($0.chosen ? "(x)" : "( )")\($0.enabled ? "" : " off")|\($0.title)|\($0.note)" }
            case .text(let t): rows.append("text|" + t)
            case .trouble(let t): rows.append("trouble|\(t.what)|\(t.next)|\(t.raw)")
            case .badges: rows.append("badges")
            }
        }
        return ["open": true, "step": g.step.rawValue, "heading": p.heading, "sentence": p.sentence, "rows": rows, "main": p.main.title, "enabled": p.main.enabled, "second": p.second?.title ?? "", "third": p.third?.title ?? "",
                "done": w.steps.filter(\.done).map(\.step.rawValue), "seated": w.office.seated.sorted(), "log": outside.log, "sample": g.sample != nil]
    }

    /// Anything cut, overlapping or outside. An empty list is what we want.
    static func faults(_ w: GuideWindow) -> [String] {
        guard let root = w.window?.contentView else { return ["no content"] }
        root.layoutSubtreeIfNeeded()
        var bad: [String] = []
        for v in views(root) where !v.isHidden && v.frame.width > 0 {
            if let t = v as? GuideWords, !t.stringValue.isEmpty, t.height(t.frame.width) > t.frame.height + 0.5 { bad.append("cut: \(t.stringValue.prefix(30))") }
            if let t = v as? GuideWords, !t.stringValue.isEmpty, t.frame.width < 60, t.frame.height > 40 { bad.append("narrow: \(t.stringValue.prefix(30))") }
            if let b = v as? GuideButton, b.intrinsicContentSize.width > b.frame.width + 0.5 { bad.append("button cut: \(b.title)") }
            if let p = v.superview, p is GuideBlock, !p.bounds.insetBy(dx: -1, dy: -1).contains(v.frame) { bad.append("sticks out: \(type(of: v)) \(v.frame) of \(p.bounds)") }
            // Neighbours of one block may not lie on each other.
            if let p = v.superview, p is GuideBlock || p === root {
                for o in p.subviews where o !== v && !o.isHidden && o.frame.width > 0 && !(o is NSScroller) {
                    let x = o.frame.intersection(v.frame)
                    if x.width > 1, x.height > 1 { bad.append("overlap: \(type(of: v)) \(v.frame) and \(type(of: o)) \(o.frame)") }
                }
            }
        }
        for b in w.buttons where b.frame.minX < GuideWindow.left + 20 || b.frame.maxY > root.bounds.height { bad.append("button outside: \(b.title) \(b.frame)") }
        return Array(Set(bad)).sorted()
    }

    static func picture(_ v: NSView, _ scale: Double) -> CGImage? {
        v.layoutSubtreeIfNeeded()
        guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(v.bounds.width * scale), pixelsHigh: Int(v.bounds.height * scale), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { return nil }
        rep.size = v.bounds.size
        v.effectiveAppearance.performAsCurrentDrawingAppearance { v.cacheDisplay(in: v.bounds, to: rep) }
        return rep.cgImage
    }
    static func shot(_ v: NSView, _ to: String, _ scale: Double) -> Bool {
        guard let cg = picture(v, scale) else { return false }
        return (try? NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:])?.write(to: URL(filePath: to))) != nil
    }

    /// Pictures one after the other for so many seconds, each with its moment.
    static func film(_ c: [String: Any], _ g: Guide) async -> Any {
        let to = c["to"] as! String, start = Date.now, end = start + (c["seconds"] as! Double), gap = 1 / (c["rate"] as? Double ?? 30), scale = c["scale"] as? Double ?? 1
        var times: [Double] = [], work: [Task<Void, Never>] = []
        while Date.now < end {
            let t = Date.now
            if let v = g.window?.window?.contentView, let cg = picture(v, scale) {
                let n = times.count
                times.append(t.timeIntervalSince(start))
                let image = cg
                work.append(Task.detached { try? NSBitmapImageRep(cgImage: image).representation(using: .jpeg, properties: [.compressionFactor: 0.95])?.write(to: URL(filePath: "\(to)/\(String(format: "%05d", n)).jpg")) })
            }
            let left = gap - Date.now.timeIntervalSince(t)
            try? await Task.sleep(for: .seconds(max(left, 0.001)))
        }
        for t in work { await t.value }
        return times
    }
}
#endif
