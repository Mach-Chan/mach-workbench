#if DRIVER
import AppKit
import MachCore
import WebKit

/// The off-screen test mode. Only test builds contain it. It takes commands as JSON lines on standard input and
/// answers with JSON lines. No window is ever ordered in, there is no Dock icon, no number, no notification.
@MainActor
final class RecordedOutside: Outside {
    let offscreen = true
    var topClick = TopClick.fill
    var log: [String: [String]] = [:], badge: String? = nil, front = false, seconds = 0.0
    var answers: [String?] = [], files: [URL]? = nil
    private func note(_ kind: String, _ text: String) { log[kind, default: []].append(text) }
    func show(_ window: NSWindow) { note("show", window.title) }
    func number(_ text: String?) { if badge != text { note("number", text ?? "") }; badge = text }
    func open(_ url: URL) { note("open", url.isFileURL ? url.path : url.absoluteString) }
    func reveal(_ file: URL) { note("reveal", file.path) }
    func announce(_ n: Announcer.Notice) { note("notice", [n.title, n.body, n.key ?? "-"].joined(separator: " | ")) }
    func withdraw(except keys: Set<String>) {}
    var allowed: Bool? = true, grant = true
    func askForNotifications() { note("ask", "notifications"); if allowed == nil { allowed = grant } }
    func notificationsAllowed() async -> Bool? { allowed }
    func alert(_ text: String, kind: DialogKind, over window: NSWindow?) async -> String? { note("alert", text); return answers.isEmpty ? nil : answers.removeFirst() }
    func chooseFiles(several: Bool, folders: Bool, over window: NSWindow?) async -> [URL]? { note("choose", several ? "several" : "one"); return files }
    func tick() { note("tick", "") }
    var idle: TimeInterval { seconds }
    func isInFront(_ window: NSWindow) -> Bool { front }
}

@MainActor
final class Driver {
    static var shared: Driver!
    let app: AppDelegate, outside = RecordedOutside()
    private let born = Date()

    static func delegate() -> AppDelegate {
        NSApp.setActivationPolicy(.prohibited)
        shared = Driver()
        return shared.app
    }

    private init() {
        guard let home = ProcessInfo.processInfo.environment["MACH_TEST_HOME"] else { fatalError("MACH_TEST_HOME is not set") }
        let dir = URL(filePath: home, directoryHint: .isDirectory)
        let id = UUID(uuidString: ProcessInfo.processInfo.environment["MACH_TEST_STORE"] ?? "") ?? UUID()
        app = AppDelegate(outside: outside, place: .init(
            support: dir.appending(path: "support"), defaults: UserDefaults(suiteName: dir.appending(path: "defaults").path)!,
            store: WKWebsiteDataStore(forIdentifier: id), downloads: dir.appending(path: "downloads"), guide: .test(GuideDriver.outside)))
        try? FileManager.default.createDirectory(at: dir.appending(path: "downloads"), withIntermediateDirectories: true)
        let quiet = ProcessInfo.processInfo.environment["MACH_TEST_ALONE"] != nil
        if !quiet { Task.detached {
            while let line = readLine() {
                guard let j = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any] else { continue }
                nonisolated(unsafe) let command = j
                Task { @MainActor in await Driver.shared.obey(command) }
            }
            // The harness is gone.
            await MainActor.run { exit(0) }
        } }
    }

    private func reply(_ id: Any?, _ value: Any?) {
        let out: [String: Any] = ["id": id ?? NSNull(), "value": value ?? NSNull()]
        guard let data = try? JSONSerialization.data(withJSONObject: out, options: [.sortedKeys, .fragmentsAllowed]) else { print("{\"id\":\(id ?? 0),\"value\":\"unprintable\"}"); fflush(stdout); return }
        print(String(decoding: data, as: UTF8.self))
        fflush(stdout)
    }

    private func pick(_ c: [String: Any]) -> WebWindow? { (c["document"] as? Int).map { app.documents.indices.contains($0) ? app.documents[$0] : nil } ?? app.main }

    private func obey(_ c: [String: Any]) async {
        let id = c["id"]
        switch c["do"] as? String {
        case "eval":
            guard let w = pick(c) else { return reply(id, nil) }
            let world: WKContentWorld = c["world"] as? String == "app" ? PageScripts.world : .page
            do { reply(id, try await w.pane.view.callAsyncJavaScript(c["js"] as? String ?? "", arguments: [:], in: nil, contentWorld: world)) } catch { reply(id, "error: \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error)") }
        case "size":
            pick(c)?.window?.setContentSize(NSSize(width: c["w"] as! Double, height: c["h"] as! Double))
            pick(c)?.window?.layoutIfNeeded()
            reply(id, true)
        case "shot":
            guard let w = pick(c), let to = c["to"] as? String else { return reply(id, nil) }
            let s = WKSnapshotConfiguration()
            s.snapshotWidth = NSNumber(value: Double(w.pane.view.bounds.width) * (c["scale"] as? Double ?? 1) / (NSScreen.main?.backingScaleFactor ?? 2) * 2)
            do {
                let image = try await w.pane.view.takeSnapshot(configuration: s)
                reply(id, write(c["frame"] as? Bool == true ? framed(w, image) : image, to))
            } catch { reply(id, "error: \(error)") }
        case "status":  // the native cover, drawn without a screen
            guard let v = pick(c)?.window?.contentView, let to = c["to"] as? String, let rep = v.bitmapImageRepForCachingDisplay(in: v.bounds) else { return reply(id, nil) }
            v.cacheDisplay(in: v.bounds, to: rep)
            try? rep.representation(using: .png, properties: [:])?.write(to: URL(filePath: to))
            reply(id, true)
        case "state": reply(id, state())
        case "key":
            var mods: NSEvent.ModifierFlags = []
            for m in c["mods"] as? [String] ?? ["cmd"] { mods.insert(["cmd": .command, "shift": .shift, "alt": .option, "ctrl": .control][m]!) }
            let k = c["key"] as! String
            let e = NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: mods, timestamp: 0, windowNumber: 0, context: nil, characters: k, charactersIgnoringModifiers: k, isARepeat: false, keyCode: 0)!
            // Without a key window the responder chain is empty, so window commands go to the window directly.
            let item = find(NSApp.mainMenu!, k, mods)
            if let a = item?.action, let w = pick(c), w.responds(to: a) { reply(id, NSApp.sendAction(a, to: w, from: nil)) } else { reply(id, NSApp.mainMenu!.performKeyEquivalent(with: e)) }
        case "edit":
            guard let w = pick(c) else { return reply(id, nil) }
            w.window?.makeFirstResponder(w.pane.view)
            reply(id, w.window?.firstResponder?.tryToPerform(Selector((c["action"] as! String)), with: nil)) // up the responder chain, as the menu does
        case "dark":
            NSApp.appearance = NSAppearance(named: c["on"] as! Bool ? .darkAqua : .aqua)
            reply(id, true)
        case "set":
            if let v = c["front"] as? Bool { outside.front = v }
            if let v = c["top"] as? String { outside.topClick = TopClick(rawValue: v)! }
            if let v = c["idle"] as? Double { outside.seconds = v }
            if let v = c["allowed"] { outside.allowed = v as? Bool }
            if let v = c["grant"] as? Bool { outside.grant = v }
            if let v = c["answers"] as? [Any] { outside.answers = v.map { $0 as? String } }
            if let v = c["files"] as? [String] { outside.files = v.map { URL(filePath: $0) } }
            reply(id, true)
        case "press": // real mouse events, points from the upper left corner of the window: clicks, or a drag when "to" is there
            guard let w = pick(c)?.window as? AppWindow, let x = c["x"] as? Double, let y = c["y"] as? Double else { return reply(id, nil) }
            func send(_ t: NSEvent.EventType, _ x: Double, _ y: Double, _ n: Int) {
                let e = NSEvent.mouseEvent(with: t, location: NSPoint(x: x, y: w.frame.height - y), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: n, pressure: t == .leftMouseUp ? 0 : 1)!
                w.sendEvent(e)
                // AppKit passes nothing on to the views of a window that has never been on a screen. So the page gets it from here.
                guard let v = pick(c)?.pane.view, v.frame.contains(v.superview!.convert(e.locationInWindow, from: nil)) else { return }
                switch t { case .leftMouseDown: v.mouseDown(with: e); case .leftMouseUp: v.mouseUp(with: e); default: v.mouseDragged(with: e) }
            }
            for n in 1...(c["count"] as? Int ?? 1) {
                send(.leftMouseDown, x, y, n)
                if let to = c["to"] as? [Double] { for k in 1...5 { try? await Task.sleep(for: .milliseconds(20)); send(.leftMouseDragged, x + (to[0] - x) * Double(k) / 5, y + (to[1] - y) * Double(k) / 5, n) }; send(.leftMouseUp, to[0], to[1], n) } else { send(.leftMouseUp, x, y, n) }
                try? await Task.sleep(for: .milliseconds(60))
            }
            reply(id, true)
        case "frame": // where the window is; "set" moves it, "full" gives it the size that fills the screen
            guard let w = pick(c)?.window as? AppWindow else { return reply(id, nil) }
            if let f = c["set"] as? [Double] { w.setFrame(NSRect(x: f[0], y: f[1], width: f[2], height: f[3]), display: true) }
            if c["full"] != nil, let s = NSScreen.main { w.setFrame(s.visibleFrame, display: true) }
            let f = w.frame, room = NSScreen.main?.visibleFrame ?? .zero
            reply(id, ["at": [f.minX, f.minY, f.width, f.height], "room": [room.minX, room.minY, room.width, room.height], "zoomed": w.isZoomed, "strip": f.height - w.contentLayoutRect.maxY, "noted": w.noted, "number": w.windowNumber] as [String: Any])
        case "beat": await app.beat(); reply(id, state())
        case "wake": app.woke(); reply(id, true)
        case "notice": app.openQuestion(c["key"] as? String); reply(id, true)
        case "bar": // press a button of the bar or the cover
            let all = (app.main?.bar.actions ?? []) + (app.main?.status.actions ?? []), t = c["title"] as? String
            let b = all.first { $0.title == t }
            b?.performClick(nil)
            reply(id, b != nil)
        case "close": reply(id, app.main.map { $0.windowShouldClose($0.window!) })
        case "reopen": reply(id, app.applicationShouldHandleReopen(NSApp, hasVisibleWindows: false))
        case "crash": app.main?.pane.webViewWebContentProcessDidTerminate(app.main!.pane.view); reply(id, true)
        case "motion": app.toggleMotion(nil); reply(id, app.motion)
        case "film": film(c, id)
        case "logo": // the start, picture by picture
            guard let v = app.main?.status, let to = c["to"] as? String else { return reply(id, nil) }
            v.isHidden = false
            v.say("")
            v.layoutSubtreeIfNeeded()
            v.logo.hold(at: c["at"] as! Double, quick: c["quick"] as? Bool ?? false)
            let k = c["scale"] as? Double ?? 1, w = Int(v.bounds.width * k), h = Int(v.bounds.height * k)
            let g = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            g.scaleBy(x: k, y: k)
            v.effectiveAppearance.performAsCurrentDrawingAppearance { g.setFillColor(Look.canvas.cgColor); g.fill(v.bounds) }
            let at = v.convert(v.logo.bounds, from: v.logo)
            g.translateBy(x: at.minX, y: at.minY)
            v.logo.layer!.render(in: g)
            reply(id, (try? NSBitmapImageRep(cgImage: g.makeImage()!).representation(using: .png, properties: [:])?.write(to: URL(filePath: to))) != nil)
        case "uncover": app.main?.status.isHidden = true; reply(id, true)
        case "guide": reply(id, await GuideDriver.obey(c, app))
        case "toggle": app.toggleNotifications(nil); reply(id, true)
        case "quit": reply(id, true); NSApp.perform(#selector(NSApplication.terminate), with: nil, afterDelay: 0) // from the run loop, as ⌘Q comes
        default: reply(id, "unknown")
        }
    }

    private func find(_ m: NSMenu, _ key: String, _ mods: NSEvent.ModifierFlags) -> NSMenuItem? {
        for i in m.items {
            if i.keyEquivalent == key, i.keyEquivalentModifierMask == mods { return i }
            if let s = i.submenu, let f = find(s, key, mods) { return f }
        }
        return nil
    }

    /// Takes pictures of the page one after the other for so many seconds. Answers with the moment of each.
    private func film(_ c: [String: Any], _ id: Any?) {
        guard let w = pick(c), let to = c["to"] as? String else { return reply(id, nil) }
        let end = Date.now + (c["seconds"] as! Double), start = Date.now, gap = 1 / (c["rate"] as? Double ?? 60)
        let s = WKSnapshotConfiguration()
        s.snapshotWidth = NSNumber(value: Double(w.pane.view.bounds.width) * (c["scale"] as? Double ?? 0.5))
        s.afterScreenUpdates = false
        Task {
            var times: [Double] = [], work: [Task<Void, Never>] = []
            while Date.now < end {
                let t = Date.now
                guard let image = try? await w.pane.view.takeSnapshot(configuration: s), let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
                let n = times.count
                times.append(t.timeIntervalSince(start))
                let picture = cg
                work.append(Task.detached {
                    let rep = NSBitmapImageRep(cgImage: picture)
                    try? rep.representation(using: .jpeg, properties: [.compressionFactor: 0.92])?.write(to: URL(filePath: "\(to)/\(String(format: "%05d", n)).jpg"))
                })
                let left = gap - Date.now.timeIntervalSince(t)
                if left > 0 { try? await Task.sleep(for: .seconds(left)) }
            }
            for t in work { await t.value }
            reply(id, times)
        }
    }

    /// The page inside the frame of its window, two pixels a point.
    private func framed(_ w: WebWindow, _ page: NSImage) -> NSImage {
        guard let frame = w.window?.contentView?.superview, let rep = frame.bitmapImageRepForCachingDisplay(in: frame.bounds) else { return page }
        frame.cacheDisplay(in: frame.bounds, to: rep)
        let size = frame.bounds.size, place = frame.convert(w.pane.view.bounds, from: w.pane.view)
        guard let out = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size.width * 2), pixelsHigh: Int(size.height * 2), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { return page }
        out.size = size
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: out)
        NSBezierPath(roundedRect: NSRect(origin: .zero, size: size), xRadius: 14, yRadius: 14).addClip()
        Look.canvas.setFill(); NSRect(origin: .zero, size: size).fill()
        rep.draw(in: NSRect(origin: .zero, size: size)); page.draw(in: place)
        NSGraphicsContext.restoreGraphicsState()
        let image = NSImage(size: size); image.addRepresentation(out); return image
    }

    private func write(_ image: NSImage, _ path: String) -> Bool {
        guard let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return false }
        return (try? NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:])?.write(to: URL(filePath: path))) != nil
    }

    private func hex(_ c: NSColor?) -> String? { c.map { String(format: "#%02x%02x%02x", Int($0.redComponent * 255 + 0.5), Int($0.greenComponent * 255 + 0.5), Int($0.blueComponent * 255 + 0.5)) } }

    private func state() -> [String: Any] {
        let w = app.main
        var service = "none"
        switch app.keeper?.state {
        case .checking: service = "checking"
        case .waiting: service = "waiting"
        case .starting: service = "starting"
        case .running(let s): service = "running " + s
        case .failed(let f): service = "failed " + f.text
        case nil: break
        }
        return [
            "service": service, "page": w?.hasPage ?? false, "url": w?.pane.view.url?.absoluteString ?? "", "title": w?.pane.view.title ?? "",
            "badge": outside.badge ?? "", "number": app.reading?.number ?? -1, "log": outside.log, "beats": app.beats,
            "covered": w.map { !$0.status.isHidden } ?? true, "cover": w?.status.message ?? "", "bar": w?.bar.message ?? "",
            "buttons": ((w?.bar.actions ?? []) + (w?.status.actions ?? [])).map(\.title),
            "tint": hex(w?.tint) ?? "", "window": w?.window?.effectiveAppearance.name.rawValue ?? "", "view": w?.pane.view.effectiveAppearance.name.rawValue ?? "",
            "zoom": Double(w?.pane.view.pageZoom ?? 0), "documents": app.documents.map { ["title": $0.window?.title ?? "", "url": $0.pane.view.url?.absoluteString ?? "", "tint": hex($0.tint) ?? ""] },
            "pid": Int(ProcessInfo.processInfo.processIdentifier), "web": w?.pane.view.value(forKey: "_webProcessIdentifier") as? Int ?? 0, "visible": NSApp.windows.filter { ($0 as? AppWindow)?.reallyVisible ?? $0.isVisible }.count, "age": Date().timeIntervalSince(born),
        ]
    }
}
#endif
