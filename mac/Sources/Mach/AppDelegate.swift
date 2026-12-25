import AppKit
import MachCore
import WebKit

/// Owns the service, the windows, the number and the notifications, and passes news between them.
@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuItemValidation {
    @MainActor struct Place {
        var support: URL
        var defaults: UserDefaults
        var store: WKWebsiteDataStore
        var downloads: URL?
        var guide = GuidePlace()
        @MainActor static var real: Place {
            Place(support: URL.applicationSupportDirectory.appending(path: "Mach"), defaults: .standard, store: .default(), downloads: nil)
        }
    }

    let outside: Outside
    let place: Place
    private(set) var settings: Settings?
    private(set) var client: Client?
    private(set) var keeper: ServiceKeeper?
    private(set) var main: MainWindow?
    private(set) var documents: [DocumentWindow] = []
    private(set) var reading: Reading?
    private var announcer = Announcer()
    private var rules: WKContentRuleList?
    private let store: DraftStore
    private var lastDrafts: [String: String] = [:]
    private var pendingRoute: String?
    private var pendingScript: String?

    private var loadedPage: String?, servedPage: String?, checkedSession: String?, ownLoad = false
    private var lost = false
    private var beating: Task<Void, Never>?, activity: NSObjectProtocol?
    private(set) var beats = 0

    private enum Topic { case service, update }
    private var topic: Topic?

    init(outside: Outside, place: Place) {
        self.outside = outside
        self.place = place
        store = DraftStore(file: place.support.appending(path: "drafts.json"))
    }

    private(set) lazy var guide = Guide(app: self)
    private var settingsFile: URL { place.support.appending(path: "settings.json") }
    private var seenFile: URL { place.support.appending(path: "seen.json") }
    var notify: Bool { place.defaults.object(forKey: "notify") as? Bool ?? true }
    var motion: Bool { place.defaults.object(forKey: "motion") as? Bool ?? true }
    private var still: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }

    // MARK: life

    func applicationDidFinishLaunching(_ n: Notification) {
        NSApp.mainMenu = MainMenu.build()
        // Without this, macOS slows the timers of an app without a visible window down, and news would come late.
        activity = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "Watches for new questions")
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.woke() }
        }
        if let data = try? Data(contentsOf: seenFile), let a = try? JSONDecoder().decode(Announcer.self, from: data) { announcer = a }
        lastDrafts = store.load()
        Task { await begin() }
    }

    /// The guide changed the settings: the same as a start, with the window left as it is.
    func renew(port: Int? = nil, program: URL? = nil) async {
        beating?.cancel()
        main?.window?.orderOut(nil)
        main = nil
        do { try settings?.save(to: settingsFile, port: port, program: program) } catch { _ = await outside.alert("设置文件无法写入：\(error.localizedDescription)", kind: .message, over: nil) }
        await begin(again: true)
    }

    private func begin(again: Bool = false) async {
        do {
            let s = try Settings.load(from: settingsFile, builtWith: Bundle.main.url(forResource: "settings", withExtension: "json"))
            settings = s
            guard let list = try await WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "workbench-\(s.workbench.port)", encodedContentRuleList: s.workbench.contentRules) else {
                throw Settings.Problem(text: "访问限制未能生效，为安全起见没有打开页面。")
            }
            rules = list
            let c = Client(s.workbench), port = s.workbench.port, control = s.control, limit = ServiceKeeper.Times().startLimit
            client = c
            keeper = ServiceKeeper(program: s.program.path, port: port, tools: .init(
                ask: { await c.ask() }, start: { [finder = place.guide.finder] in await GuideProgram(s.program).unconnected ? RunResult(status: 1, output: "尚未连接 Firstmate。") : Control.start(control, limit: limit, path: finder.path()) },
                othersAtWork: { await Control.othersAtWork(control) }, portOwner: { await Control.portOwner(port) })) { [weak self] in self?.service($0) }
            makeWindow(s.workbench, list, show: !again && !guide.takesOver())
        } catch {
            refuse((error as? Settings.Problem)?.text ?? error.localizedDescription)
            return
        }
        await keeper?.ensure(.start)
        if !again { Task { await guide.openOnce() } }
        beating = Task { [weak self] in
            while !Task.isCancelled {
                await self?.beat()
                let calm = !(NSApp.isActive)
                try? await Task.sleep(for: .seconds(calm ? 30 : 15), tolerance: .seconds(1))
            }
        }
    }

    /// The settings cannot be used, so there is no address to open. The window says why.
    private func refuse(_ text: String) {
        let a = "\(text)\n\n设置文件：\(settingsFile.path)"
        Task {
            if await outside.alert(a, kind: .question, over: nil) != nil { outside.open(settingsFile) }
            NSApp.terminate(nil)
        }
    }

    private func pane(_ kind: WebPane.Kind, _ bench: Workbench, _ list: WKContentRuleList) -> WebPane {
        let p = WebPane(kind: kind, bench: bench, rules: list, store: place.store, outside: outside)
        if let d = place.downloads { p.downloads = d }
        p.openDocument = { [weak self] in self?.openDocument($0) }
        p.openPage = { [weak self] url in self?.openRoute(url.fragment().map { "#" + $0 }) }
        return p
    }

    private func makeWindow(_ bench: Workbench, _ list: WKContentRuleList, show: Bool) {
        let w = MainWindow(bench: bench, pane: pane(.page, bench, list), outside: outside, defaults: place.defaults)
        w.drafts = { [weak self] in self?.lastDrafts ?? [:] }
        w.pageLoaded = { [weak self] in self?.pageLoaded() }
        w.pageLost = { [weak self] in self?.pageLost($0) }
        w.willHide = { [weak self] in Task { await self?.keepDrafts() } }
        w.reload = { [weak self] in Task { await self?.loadPage() } }
        w.extras = PageScripts.motion(on: motion)
        w.moves = motion && !still
        main = w
        if show { outside.show(w.window!) }
        w.drawLogo(quick: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }
    func applicationSupportsSecureRestorableState(_ a: NSApplication) -> Bool { true }
    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { showMain(); return false }
    func applicationDidBecomeActive(_ n: Notification) { Task { await beat() } }
    func applicationDidResignActive(_ n: Notification) { Task { await keepDrafts() } }

    /// Only the app ends here. The service goes on, because Firstmate depends on it.
    func applicationShouldTerminate(_ a: NSApplication) -> NSApplication.TerminateReply {
        beating?.cancel()
        guide.end()
        guard main?.hasPage == true else { return .terminateNow }
        Task {
            await withTaskGroup(of: Void.self) { g in
                g.addTask { await self.keepDrafts() }
                g.addTask { try? await Task.sleep(for: .seconds(1.5)) }
                await g.next()
                g.cancelAll()
            }
            a.reply(toApplicationShouldTerminate: true)
        }
        return .terminateLater
    }

    func woke() { Task { await keeper?.ensure(.wake); await beat() } }

    // MARK: service

    private func service(_ state: ServiceKeeper.State) {
        guard let main else { return }
        switch state {
        case .running:
            if topic == .service { main.bar.clear(); topic = nil }
            if !main.hasPage { Task { await loadPage() } } else if lost {
                // The page looks again by itself after a while. Now it has a reason to look at once.
                Task { _ = await main.run("document.getElementById('refresh')?.click()") }
            }
            lost = false
        case .checking: say("正在连接工作台……", working: true)
        case .waiting: lost = true; say("工作台服务暂时没有响应，正在等待……", working: true)
        case .starting: lost = true; main.drawLogo(quick: false); say(main.hasPage ? "工作台服务已停止，正在重新启动……" : "正在启动工作台服务……", working: true)
        case .failed(let f):
            lost = true
            number(nil)
            var more: [NSButton] = []
            if guide.unconnected {
                main.status.isHidden = false
                main.status.say("尚未完成设置", "完成设置后，这里显示工作台。", working: false, actions: [ActionButton("继续设置", primary: true) { [weak self] in self?.guide.open() }])
                return
            }
            more.append(ActionButton("设置引导") { [weak self] in if let self { guide.open(guide.advice(f)) } })
            if case .noProgram = f { more.append(ActionButton("打开设置文件") { [weak self] in if let self { outside.open(settingsFile) } }) }
            say("工作台无法使用", f.text, working: false, more: more)
        }
    }

    private func say(_ head: String, _ body: String = "", working: Bool, more: [NSButton] = []) {
        guard let main else { return }
        let actions = working ? [] : [ActionButton("重试", primary: !main.hasPage) { [weak self] in self?.retry() }, ActionButton("打开日志") { [weak self] in self?.openLog(nil) }] + more
        if main.hasPage {
            topic = .service
            main.bar.say(body.isEmpty ? head : body, actions: actions)
        } else {
            main.status.isHidden = false
            main.status.say(head, body, working: working, actions: actions)
        }
    }

    func retry() { Task { await keeper?.ensure(.retry); await beat() } }

    /// The page itself did not load although the service answers.
    private func pageLost(_ text: String) {
        if text.isEmpty { retry(); return }
        Task {
            await keeper?.ensure(.lost)
            if case .running = keeper?.state { say("工作台无法使用", text, working: false) }
        }
    }

    @objc func openLog(_ sender: Any?) {
        guard let log = settings?.log else { return }
        if FileManager.default.fileExists(atPath: log.path) { outside.open(log) } else { outside.reveal(settings!.program) }
    }

    // MARK: page

    func loadPage() async {
        guard let main, let client else { return }
        await keepDrafts()
        // Taken before loading: a file that changes in between then counts as new, never as already seen.
        loadedPage = await Fingerprint.page { await client.read($0) }
        servedPage = nil
        if topic == .update { main.bar.clear(); topic = nil }
        ownLoad = true
        main.load()
    }

    private func pageLoaded() {
        guard let main else { return }
        if case .running(let s) = keeper?.state { checkedSession = s }
        if ownLoad { ownLoad = false } else { // the page renewed itself
            servedPage = nil
            if topic == .update { main.bar.clear(); topic = nil }
            if let client { Task { loadedPage = await Fingerprint.page { await client.read($0) } } }
        }
        main.uncover()
        if let r = pendingRoute { pendingRoute = nil; Task { _ = await main.run(PageScripts.go, ["route": r]) } }
        if let s = pendingScript { pendingScript = nil; Task { _ = await main.run(s) } }
        Task { await beat() }
    }

    private func keepDrafts() async {
        guard let state = await main?.ask() else { return }
        keep(state.drafts)
    }
    private func keep(_ d: [String: String]) {
        if d != lastDrafts { lastDrafts = d; try? store.save(d) }
    }

    private func lookForNewPage(_ page: MainWindow.PageState) async {
        guard let main, let client, case .running(let session) = keeper?.state else { return }
        if session != checkedSession {
            guard let now = await Fingerprint.page(read: { await client.read($0) }) else { return }
            checkedSession = session
            servedPage = now == loadedPage ? nil : now
            if servedPage != nil { follow() }
        }
        switch PageUpdate.step(loaded: loadedPage, served: servedPage, unsent: page.typed, idle: page.idle) {
        case .none, .wait: break
        case .reload: await loadPage()
        case .offer where page.tells: _ = await main.run(PageScripts.lookNow) // it says so itself: one notice is enough
        case .offer where topic == nil:
            topic = .update
            main.bar.say("工作台已更新。重新载入后，未发送的内容会保留。", actions: [ActionButton("重新载入") { [weak self] in Task { await self?.loadPage() } }])
        case .offer: break
        }
    }

    /// Until the new page is in, look every few seconds whether the way is clear.
    private var following: Task<Void, Never>?
    private func follow() {
        guard following == nil else { return }
        following = Task { [weak self] in
            while self?.servedPage != nil {
                try? await Task.sleep(for: .seconds(2))
                if let self, let page = await main?.ask() { await lookForNewPage(page) }
            }
            self?.following = nil
        }
    }

    func openDocument(_ url: URL) {
        guard let bench = settings?.workbench, let rules else { return }
        if let open = documents.first(where: { $0.address == url }), let w = open.window { if open.shown { outside.show(w) }; return }
        let d = DocumentWindow(url, pane: pane(.document, bench, rules), outside: outside)
        d.ended = { [weak self] d in self?.documents.removeAll { $0 === d } }
        d.nothing = { [weak self] d, file, text in
            if d.shown { d.tell(text, file: file) } else {
                self?.documents.removeAll { $0 === d }
                self?.main?.tell(text, file: file)
            }
        }
        if let from = NSApp.keyWindow ?? main?.window { d.window?.setFrameTopLeftPoint(NSPoint(x: from.frame.minX + 60, y: from.frame.maxY - 40)) }
        documents.append(d)
    }

    // MARK: number and notifications

    func beat() async {
        guard let keeper, let client, let main, !guide.unconnected else { return }
        beats += 1
        await keeper.ensure(.lost)
        guard case .running = keeper.state else { return }
        let page = await main.ask()
        if let page { keep(page.drafts); await lookForNewPage(page) }
        guard let (data, status) = try? await client.get("/api/snapshot", timeout: 20), status == 200, let now = Reading(snapshot: data) else { number(nil); return }
        reading = now
        number(now.number.map(String.init) ?? "—")
        let looking = page?.list == true && outside.isInFront(main.window!) && outside.idle < 180
        let before = announcer
        if let notice = announcer.take(now, at: .now, quiet: looking || !notify) { outside.announce(notice) }
        if announcer != before, let data = try? JSONEncoder().encode(announcer) { try? data.write(to: seenFile, options: .atomic) }
        if now.complete { outside.withdraw(except: Set(now.questions.flatMap { [$0.key] + $0.earlierKeys })) }
    }

    /// The page shows “—” when the number is not known, and nothing when it is none.
    private func number(_ text: String?) { outside.number(text == "0" ? nil : text ?? "—") }

    /// A click on a notification.
    func openQuestion(_ key: String?) {
        let now = reading?.questions.first { q in key.map { q.key == $0 || q.earlierKeys.contains($0) } ?? false }
        openRoute(Workbench.route(to: key == nil ? nil : now?.key ?? key))
    }
    func openRoute(_ route: String?) {
        showMain()
        guard let route, let main else { return }
        if main.hasPage { Task { _ = await main.run(PageScripts.go, ["route": route]) } } else { pendingRoute = route }
    }
    func showMain() { if let w = main?.window { outside.show(w) } }

    // MARK: menu

    @objc func newTask(_ sender: Any?) { inPage(PageScripts.compose) }
    @objc func searchPage(_ sender: Any?) { inPage(PageScripts.search) }
    private func inPage(_ script: String) {
        showMain()
        guard let main else { return }
        main.window?.makeFirstResponder(main.pane.view)
        if main.hasPage { Task { _ = await main.run(script) } } else { pendingScript = script }
    }
    @objc func toggleNotifications(_ sender: Any?) {
        Task {
            if notify, await outside.notificationsAllowed() == false {
                // On here, off in the system: only the user can change that there.
                outside.open(URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension")!)
                return
            }
            // Never decided: the click on the menu item is the wish to have them.
            let undecided = await outside.notificationsAllowed() == nil
            place.defaults.set(undecided || !notify, forKey: "notify")
            if notify { outside.askForNotifications() }
        }
    }
    @objc func toggleMotion(_ sender: Any?) {
        place.defaults.set(!motion, forKey: "motion")
        guard let main else { return }
        main.moves = motion && !still
        main.extras = PageScripts.motion(on: motion)
        main.renewScripts()
        Task { _ = await main.run(PageScripts.setMotion, ["on": motion]) }
    }
    @objc func showGuide(_ sender: Any?) { guide.open() }
    @objc func openSettings(_ sender: Any?) { outside.open(settingsFile) }
    @objc func showMainWindow(_ sender: Any?) { showMain() }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        if item.action == #selector(toggleNotifications) {
            item.state = notify ? .on : .off
            Task { item.title = await outside.notificationsAllowed() == false && notify ? "有新问题时通知（系统设置中已关闭）" : "有新问题时通知" }
        }
        if item.action == #selector(toggleMotion) {
            item.state = motion && !still ? .on : .off
            item.title = still ? "动效（系统已减少动态效果）" : "动效"
            return !still
        }
        return true
    }
}
