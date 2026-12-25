import AppKit
import MachCore
import WebKit

/// What only the guide does outside its own window. The off-screen tests replace it.
@MainActor
protocol GuideOutside: AnyObject {
    func chooseFolder(_ message: String, button: String, over window: NSWindow?) async -> URL?
    func confirm(_ text: String, button: String, over window: NSWindow?) async -> Bool
    func openInTerminal(_ file: URL) async -> Bool
    func copy(_ text: String)
}

@MainActor
final class RealGuideOutside: GuideOutside {
    func chooseFolder(_ message: String, button: String, over window: NSWindow?) async -> URL? {
        let p = NSOpenPanel()
        p.canChooseDirectories = true
        p.canChooseFiles = false
        p.canCreateDirectories = true
        p.message = message
        p.prompt = button
        let answer = if let window, window.isVisible { await p.beginSheetModal(for: window) } else { p.runModal() }
        return answer == .OK ? p.url : nil
    }
    func confirm(_ text: String, button: String, over window: NSWindow?) async -> Bool {
        let a = NSAlert()
        a.messageText = button
        a.informativeText = text
        a.addButton(withTitle: button)
        a.addButton(withTitle: "返回")
        let answer = if let window, window.isVisible { await a.beginSheetModal(for: window) } else { a.runModal() }
        return answer == .alertFirstButtonReturn
    }
    func openInTerminal(_ file: URL) async -> Bool {
        guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Terminal") else { return false }
        return (try? await NSWorkspace.shared.open([file], withApplicationAt: app, configuration: .init())) != nil
    }
    func copy(_ text: String) { NSPasteboard.general.clearContents(); NSPasteboard.general.setString(text, forType: .string) }
}

/// Where the guide looks and what it may touch.
@MainActor
struct GuidePlace {
    var finder = GuideFinder()
    var source = GuideDownload.source
    /// For the service when its own port is taken, and for the sample.
    var ports = Array(18930...18959), samplePorts = Array(18925...18929) + Array(18960...18979)
    var outside: GuideOutside = RealGuideOutside()
}

/// The guide after installing: finds out how things stand, does what it can, asks for the rest.
@MainActor
final class Guide {
    unowned let app: AppDelegate
    private(set) var window: GuideWindow?
    private(set) var step = GuideStep.start
    private(set) var facts = GuideFacts()
    private(set) var sample: GuideSample?

    private var found: GuideFinder.Result?
    private var folders: [URL] = []
    private var begun = false, again = false, looked = false, opening = false
    private var lookingTask: Task<Void, Never>?
    /// The programs are being asked for the first time, or because somebody wants to know again.
    private var asking = true
    private var looking: Bool { lookingTask != nil }
    private var details = false, copied: String?
    private var trouble: [GuideStep: GuideTrouble] = [:]
    private var log: [String] = [], percent: Int?
    private enum Job { case download, connect, undo, sample, submit, service }
    private var job: Job?, task: Task<Void, Never>?
    private var trial: GuideTrial.Progress?, sentAt: Date?
    private var watching: Task<Void, Never>?
    private var newPort: Int?

    init(app: AppDelegate) { self.app = app }

    private var place: GuidePlace { app.place.guide }
    private var home: URL { place.finder.home }
    private var defaults: UserDefaults { app.place.defaults }
    private var program: GuideProgram? { app.settings.map { GuideProgram($0.program) } }
    private var run: GuideRunner { GuideRunner(environment: place.finder.environment(found?.folders ?? place.finder.folders())) }
    private func tool(_ t: GuideTool) -> String? { found?.software.tools[t].flatMap { $0.problem == .missing || $0.problem == .tooOld ? nil : $0.path } }
    private var serving: Bool { if case .running = app.keeper?.state { true } else { false } }
    private var failure: Failure? { if case .failed(let f) = app.keeper?.state { f } else { nil } }
    private var port: Int { app.settings?.workbench.port ?? 18924 }

    // Decisions of the person, not progress: which folder, which program, and the submission that is under way.
    private var chosen: URL? {
        get { defaults.string(forKey: "guide.folder").map { URL(filePath: $0, directoryHint: .isDirectory) } }
        set { defaults.set(newValue?.path, forKey: "guide.folder") }
    }
    private var engine: GuideEngine {
        let can = found?.software.engines ?? [], kept = defaults.string(forKey: "guide.engine").flatMap(GuideEngine.init)
        return kept.flatMap { can.contains($0) ? $0 : nil } ?? can.first ?? kept ?? .claude
    }
    private var request: String? { get { defaults.string(forKey: "guide.request") } set { defaults.set(newValue, forKey: "guide.request") } }

    // MARK: opening

    /// The workbench has no folder yet: there is nothing to start.
    var unconnected: Bool { program?.unconnected ?? false }

    /// The very first start with nothing connected: the guide comes instead of an empty window.
    func takesOver() -> Bool {
        guard unconnected, !defaults.bool(forKey: "guide.shown") else { return false }
        open()
        return true
    }

    /// The first start with a connection: only when something is missing after all.
    func openOnce() async {
        guard !defaults.bool(forKey: "guide.shown"), let kind = program?.kind, kind != .settled else { return }
        await look()
        if facts.incomplete { open() } else { defaults.set(true, forKey: "guide.shown") }
    }

    func open(_ at: GuideStep? = nil) {
        defaults.set(true, forKey: "guide.shown")
        if window == nil {
            let w = GuideWindow { [weak self] in self?.act($0) }
            w.closed = { [weak self] in self?.wasClosed() }
            w.cameToFront = { [weak self] in self?.cameToFront() }
            window = w
            begun = false
            looked = false
            details = false
        }
        facts.program = program?.kind ?? .missing
        if let at { step = at; begun = begun || at != .start; opening = false } else if unconnected, chosen == nil { step = .start; opening = false } else { opening = true }
        draw()
        app.outside.show(window!.window!)
        watch()
        Task {
            await look()
            if opening { opening = false; step = next(after: nil); draw() }
        }
    }

    private func wasClosed() {
        watching?.cancel()
        watching = nil
        window = nil
        // A download or a connection under way ends with its step. Looking again shows how far it came.
        if job == .download { task?.cancel() }
        if sample == nil { app.showMain() }
    }

    /// The app itself ends.
    func end() { sample?.end(); sample = nil }

    func cameToFront() { Task { await look(software: step == .software || facts.software?.complete != true) } }

    // MARK: looking

    /// One look at a time. Whoever asks in between waits for the one that is under way, and it looks once more.
    func look(software: Bool = true) async {
        if let now = lookingTask { again = again || software; await now.value; return }
        let t = Task { @MainActor in
            repeat {
                let all = software || found == nil || again
                again = false
                await lookOnce(software: all)
            } while again
            looked = true
            lookingTask = nil
            draw()
        }
        lookingTask = t
        await t.value
    }
    /// What was looked at already is enough; what is being looked at is waited for.
    private func known() async { if found == nil { await look() } }

    private func lookOnce(software: Bool) async {
        guard let program else { return }
        facts.program = program.kind
        facts.serving = serving
        await lookAtNotifications()
        if software {
            let r = await place.finder.look()
            found = r
            facts.software = r.software
            asking = false
            draw()
        }
        if program.kind == .open {
            folders = GuideFolder.likely(home: home, program: program.folder, known: [program.firstmate, chosen].compactMap { $0 })
            var f = chosen ?? program.firstmate
            if let now = f, let node = tool(.node), await GuideFolder.problem(now, program: program.folder, node: node, run: run) != nil { f = nil } else if let now = f, tool(.node) == nil, !GuideProgram.isFolder(now) { f = nil }
            facts.folder = f
            facts.connected = f != nil && program.firstmate.map { $0.resolvingSymlinksInPath().path == f!.resolvingSymlinksInPath().path } == true
            await lookAtConnection()
        }
        await lookAtNews()
    }

    private func lookAtConnection() async {
        guard let program, facts.connected, let node = tool(.node) else { if !facts.connected { facts.check = nil }; return }
        let r = await run.run(node, [program.folder.appending(path: "connect.mjs").path, "--check"], in: program.folder, limit: 40)
        if let c = r.flatMap({ GuideCheck($0.output) }) { facts.check = c }
    }

    private func lookAtNews() async {
        facts.serving = serving
        guard serving, let bench = app.settings?.workbench, let news = await GuideTrial(bench).news(request) else { return }
        facts.answered = news.answered
        if let mine = news.mine { trial = mine; if sentAt == nil { sentAt = .now } }
        if facts.settled { facts.check = GuideCheck(rules: true, listener: true, session: news.session) }
    }

    private func lookAtNotifications() async {
        let allowed = await app.outside.notificationsAllowed()
        facts.notifications = !app.notify ? .declined : allowed == true ? .allowed : allowed == false ? .denied : .open
    }

    /// While the window is open, the steps that turn by themselves are looked at every few seconds.
    private func watch() {
        guard watching == nil else { return }
        watching = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(self?.pace ?? 3))
                guard let self, !Task.isCancelled else { return }
                if looking || job != nil && job != .submit { continue }
                switch step {
                case .session, .connect: await lookAtConnection(); await lookAtNews()
                case .trial: await lookAtNews(); if trial == nil || trial!.stage < .answered { await lookAtConnection() }
                case .notify: await lookAtNotifications()
                default: continue
                }
                draw()
            }
        }
    }
    private var pace: Double { step == .trial && job == nil && trial.map { $0.stage < .answered } == true ? 1.5 : 3 }

    // MARK: going

    private var done: Set<GuideStep> { var d = Set(GuideStep.allCases.filter(facts.done)); if begun { d.insert(.start) }; return d }

    /// What is in order is passed over.
    private func next(after s: GuideStep?) -> GuideStep {
        let open = GuideStep.allCases.filter { !done.contains($0) }
        return open.first { s == nil || $0.rawValue > s!.rawValue } ?? open.first ?? .trial
    }
    private func go(_ s: GuideStep) {
        step = s
        details = false
        if s != .start { begun = true }
        draw()
        Task { await look(software: s == .software) }
    }

    /// The step that helps when the workbench cannot be shown.
    func advice(_ f: Failure) -> GuideStep { if case .noProgram = f { .software } else { .connect } }

    func act(_ what: String) {
        let parts = what.split(separator: ":", maxSplits: 1).map(String.init), rest = parts.count > 1 ? parts[1] : ""
        switch parts[0] {
        case "begin": begun = true; go(next(after: .start))
        case "next": go(next(after: step))
        case "step": if let s = Int(rest).flatMap(GuideStep.init) { go(s) }
        case "details": details.toggle(); draw()
        case "copy":
            place.outside.copy(rest)
            copied = rest
            draw()
            Task { try? await Task.sleep(for: .seconds(1.6)); if copied == rest { copied = nil; draw() } }
        case "link": if let u = URL(string: rest) { app.outside.open(u) }
        case "look": Task { asking = true; draw(); await look() }
        case "enter": enter()
        case "sample": start(.sample) { await self.showSample() }
        case "program": Task { await chooseProgram() }
        case "pick": trouble[.folder] = nil; if let i = Int(rest), folders.indices.contains(i) { chosen = folders[i]; facts.folder = folders[i]; facts.connected = program?.firstmate?.path == folders[i].path; if !facts.connected { facts.check = nil }; draw() }
        case "use": if facts.folder == nil, let f = folders.first { chosen = f; facts.folder = f }; go(next(after: .folder))
        case "choose": Task { await chooseFolder() }
        case "download": Task { await download() }
        case "cancel": task?.cancel()
        case "connect": start(.connect) { await self.connect() }
        case "undo": Task { await undo() }
        case "service": start(.service) { self.trouble[.connect] = nil; await self.app.keeper?.ensure(.retry); await self.look(software: false) }
        case "log": app.openLog(nil)
        case "engine": defaults.set(rest, forKey: "guide.engine"); draw()
        case "terminal": Task { await terminal() }
        case "allow": Task { await allow() }
        case "decline": defaults.set(false, forKey: "notify"); Task { await lookAtNotifications(); go(next(after: .notify)) }
        case "system": app.outside.open(URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension")!)
        case "submit": start(.submit) { await self.submit() }
        default: break
        }
    }

    private func start(_ j: Job, _ work: @escaping @MainActor () async -> Void) {
        guard job == nil else { return }
        job = j
        draw()
        task = Task { await work(); job = nil; task = nil; draw() }
    }

    private func enter() {
        window?.window?.close()
        app.showMain()
    }

    // MARK: doing

    private func showSample() async {
        trouble[.start] = nil
        await known()
        guard let program, program.hasDemo else { trouble[.start] = GuideTrouble(what: "未找到示例。", next: "工作台程序中没有示例文件，可以直接开始设置。"); return }
        guard let node = tool(.node) else {
            trouble[.start] = GuideTrouble(what: "示例需要 Node.js 22 或更新版本。", next: "请选择“开始设置”，下一步列出安装方法。安装后可以返回此处查看示例。")
            return
        }
        guard let port = GuidePort.free(place.samplePorts), let demo = GuideDemo(program: program.folder, node: node, port: port, environment: run.environment) else {
            trouble[.start] = GuideTrouble(what: "示例未能启动。", next: "请稍后重试，或直接开始设置。")
            return
        }
        if let said = await demo.ready() {
            demo.end()
            trouble[.start] = GuideTrouble(what: "示例未能启动。", next: "请重试，或直接开始设置。", raw: said)
            return
        }
        do {
            let s = try await GuideSample(demo, app: app)
            s.ended = { [weak self] in self?.sample = nil; self?.open(.start) }
            sample = s
            app.outside.show(s.window!)
        } catch {
            demo.end()
            trouble[.start] = GuideTrouble(what: "示例未能显示。", next: "请重试，或直接开始设置。", raw: error.localizedDescription)
        }
    }

    private func chooseProgram() async {
        guard let f = await place.outside.chooseFolder("请选择 mach-workbench 文件夹，其中包含 bin/ctl.sh。", button: "选择", over: window?.window) else { return }
        guard GuideProgram(f).kind != .missing else {
            trouble[.software] = GuideTrouble(what: "这个文件夹不是工作台程序。", next: "其中没有 bin/ctl.sh。请选择下载得到的 mach-workbench 文件夹。", raw: f.path)
            draw()
            return
        }
        trouble[.software] = nil
        await app.renew(program: f)
        await look()
    }

    private func chooseFolder() async {
        guard let program, let f = await place.outside.chooseFolder("请选择 Firstmate 文件夹。", button: "使用此文件夹", over: window?.window) else { return }
        await use(f, program)
    }

    private func use(_ f: URL, _ program: GuideProgram) async {
        await known()
        guard let node = tool(.node) else { trouble[.folder] = GuideTrouble(what: "检查文件夹需要 Node.js。", next: "请先完成“所需软件”，再选择文件夹。"); draw(); return }
        if let p = await GuideFolder.problem(f, program: program.folder, node: node, run: run) {
            let inside = f.appending(path: "firstmate")
            // One level too high is the usual slip.
            if await GuideFolder.problem(inside, program: program.folder, node: node, run: run) == nil { return await use(inside, program) }
            trouble[.folder] = GuideTrouble(what: "这个文件夹不是 Firstmate。", next: "请选择另一个文件夹，或下载 Firstmate。", raw: p)
            draw()
            return
        }
        trouble[.folder] = nil
        chosen = f
        await look(software: false)
    }

    private func download() async {
        await known()
        guard let git = tool(.git) else { trouble[.folder] = GuideTrouble(what: "下载需要 Git。", next: "请先完成“所需软件”，再下载 Firstmate。"); draw(); return }
        guard let parent = await place.outside.chooseFolder("请选择存放位置。Firstmate 会下载到其中的 firstmate 文件夹。", button: "下载到此处", over: window?.window) else { return }
        start(.download) { [self] in
            trouble[.folder] = nil
            percent = nil
            draw()
            let r = await GuideDownload.fetch(from: place.source, into: parent, git: git, run: run) { line in
                let p = GuideRunner.percent(in: Data(line.utf8))
                Task { @MainActor in if let p, p != self.percent { self.percent = p; self.draw() } }
            }
            switch r {
            case .done(let f): chosen = f; await look(software: false)
            case .cancelled: trouble[.folder] = GuideTrouble(what: "下载已取消。", next: "未完成的文件已删除，可以重新下载。")
            case .taken(let f):
                if let program, let node = tool(.node), await GuideFolder.problem(f, program: program.folder, node: node, run: run) == nil {
                    chosen = f
                    await look(software: false)
                } else { trouble[.folder] = GuideTrouble(what: "该位置已有名为 firstmate 的文件夹。", next: "其中的内容没有改动。请选择另一个位置下载。", raw: f.path) }
            case .failed(let said):
                trouble[.folder] = GuideTrouble(what: "下载未完成。", next: "未完成的文件已删除。请检查网络连接，然后重新下载。", raw: said)
            }
        }
    }

    private func connect(port wanted: Int? = nil) async {
        trouble[.connect] = nil
        log = []
        draw()
        guard let program, let folder = facts.folder, let node = tool(.node) else { return }
        // Nothing of this program can run before the connection. Whoever answers there is somebody else.
        var port = self.port
        if let newPort { port = newPort } else if program.unconnected, !GuidePort.isFree(port) {
            guard let other = GuidePort.free(place.ports) else { trouble[.connect] = GuideTrouble(what: "没有可用的端口。", next: "请退出占用端口 \(port) 的程序，然后重试。"); return }
            port = other
        }
        let before = program.firstmate?.path
        let r = await run.run(node, [program.folder.appending(path: "connect.mjs").path, folder.path, "--port", String(port)], in: program.folder, limit: 60) { line in
            Task { @MainActor in self.heard(line) }
        }
        guard let r, r.status == 0 else {
            trouble[.connect] = GuideTrouble(what: "连接未完成。", next: "请重试，再次连接会补全未写入的部分。如果仍未完成，请查看详情，并确认该文件夹可以写入。", raw: r?.output ?? "Node.js 无法运行。")
            await look(software: false)
            return
        }
        newPort = nil
        if port != self.port { await app.renew(port: port) } else {
            if let before, before != folder.path, serving { _ = await run.run("/bin/bash", [app.settings!.control.path, "restart"], limit: 60) }
            await app.keeper?.ensure(.retry)
        }
        await look(software: false)
    }

    private func heard(_ line: String) {
        // From here on connect.mjs explains what to type. The next steps of the guide do that.
        guard !log.contains("") else { return }
        if line.hasPrefix("接下来") { log.append(""); draw(); return }
        log.append(line)
        draw()
    }

    private func undo() async {
        guard let program, let node = tool(.node) else { return }
        let text = "Mach 写入的规则、收件监听和位置记录会移除，工作台服务会停止。已有的任务、报告与处理结果保留。"
        guard await place.outside.confirm(text, button: "取消连接", over: window?.window) else { return }
        start(.undo) { [self] in
            // First the service: its script reads the folder from the file that goes away.
            _ = await run.run("/bin/bash", [app.settings!.control.path, "stop"], limit: 20)
            let r = await run.run(node, [program.folder.appending(path: "connect.mjs").path, "--undo"], in: program.folder, limit: 60)
            trouble[.connect] = r?.status == 0 ? nil : GuideTrouble(what: "未能完全取消连接。", next: "请重试，或查看详情。", raw: r?.output ?? "")
            log = []
            chosen = facts.folder
            await app.keeper?.ensure(.retry)
            await look(software: false)
        }
    }

    private func terminal() async {
        trouble[.session] = nil
        let e = engine
        guard let folder = facts.folder, let tool = tool(e.tool), let found else { return }
        let file = app.place.support.appending(path: "start-\(e.rawValue).command")
        do {
            try FileManager.default.createDirectory(at: app.place.support, withIntermediateDirectories: true)
            try Data(GuideSession.script(e, tool: tool, folder: folder, path: found.folders).utf8).write(to: file, options: .atomic)
            try FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: file.path)
        } catch {
            trouble[.session] = GuideTrouble(what: "启动文件无法写入。", next: "请自行打开终端，运行下方的命令。", raw: error.localizedDescription)
            draw()
            return
        }
        if await !place.outside.openInTerminal(file) { trouble[.session] = GuideTrouble(what: "终端未能打开。", next: "请自行打开终端，运行下方的命令。") }
        draw()
    }

    private func allow() async {
        app.outside.askForNotifications()
        // The answer comes from the person, whenever they get to it.
        for _ in 0..<240 where window != nil {
            await lookAtNotifications()
            if facts.notifications != .open { break }
            try? await Task.sleep(for: .milliseconds(500))
        }
        draw()
    }

    private func submit() async {
        trouble[.trial] = nil
        guard let bench = app.settings?.workbench else { return }
        trial = GuideTrial.Progress(stage: .sending)
        sentAt = .now
        draw()
        let id = GuideTrial.newRequest()
        do {
            try await GuideTrial(bench).submit(id)
            request = id
            trial = GuideTrial.Progress(stage: .delivered)
        } catch {
            trial = nil
            trouble[.trial] = GuideTrouble(what: "提交未送达。", next: "请重试。如果仍未送达，请返回“连接”检查工作台服务。", raw: (error as? GuideTrial.Problem)?.text ?? error.localizedDescription)
        }
    }

    // MARK: what each step says

    func draw() {
        guard let window else { return }
        window.show(page(), step: step, done: done, details: details, copied: copied, moving: app.motion)
    }

    private func page() -> GuidePage {
        if opening { return GuidePage(heading: "设置引导", sentence: "正在检查当前状态……", main: .init(title: "请稍候", act: "", enabled: false)) }
        return switch step {
        case .start: startPage()
        case .software: softwarePage()
        case .folder: folderPage()
        case .connect: connectPage()
        case .session: sessionPage()
        case .notify: notifyPage()
        case .trial: trialPage()
        }
    }

    private let onward = GuidePage.Act(title: "继续", act: "next")

    private func startPage() -> GuidePage {
        let all = GuideStep.allCases.allSatisfy(done.contains)
        return GuidePage(heading: "欢迎使用 Mach", sentence: "Mach 用一个窗口显示 AI 团队的工作：谁在处理什么，哪个问题等待答复，交付了什么。",
                         parts: (trouble[.start].map { [.trouble($0)] } ?? []) + [.rows([
                            GuideRow(mark: .dot, title: "Mach", detail: "显示任务，提交任务，答复问题"),
                            GuideRow(mark: .dot, title: "Firstmate", detail: "开源程序，接收提交并分派任务"),
                            GuideRow(mark: .dot, title: "Claude Code 或 Codex", detail: "执行任务的 AI 程序，需要其中一个账号"),
                         ]), .text("后续步骤会逐项检查这三部分，并说明缺少的内容。不需要管理员密码，Mach 的数据只保存在本机。"), .text("示例使用虚构数据，不需要账号，关闭后自动删除。")],
                         main: all ? .init(title: "进入工作台", act: "enter") : .init(title: "开始设置", act: "begin"),
                         second: job == .sample ? .init(title: "正在启动示例……", act: "sample", enabled: false) : program?.hasDemo == true ? .init(title: "先看示例", act: "sample") : nil)
    }

    private func softwarePage() -> GuidePage {
        let s = facts.software
        var rows: [GuideRow] = [], parts: [GuidePage.Part] = trouble[.software].map { [.trouble($0)] } ?? []
        if facts.program == .missing {
            rows.append(GuideRow(mark: .warn, title: "工作台程序", detail: "未找到：" + GuideFolder.short(program?.folder.path ?? "", home: home),
                                 link: .init(title: "选择文件夹…", act: "program", label: "选择工作台程序所在的文件夹")))
        }
        for t in s?.shown ?? GuideSoftware.basics + [.claude, .codex] {
            var r = GuideRow(mark: .busy, title: t.name, detail: t.purpose + (s?.engines.isEmpty == true && (t == .claude || t == .codex) ? "，二者任选其一" : ""), value: "正在检查")
            if !asking, let s, let one = s.tools[t] {
                let version = one.version ?? "已安装"
                switch one.problem {
                case nil:
                    r.mark = .ok
                    r.value = version + (one.login == .yes ? " · 已登录" : one.login == .unknown ? " · 登录状态未知" : "")
                case _ where s.optional(t):
                    r.mark = .open
                    r.value = one.problem == .missing ? "未安装，可选" : version + " · 未登录，可选"
                case let p?:
                    r.mark = .warn
                    r.value = p == .missing ? "未安装" : p == .tooOld ? version + " · 版本过旧" : version + " · 未登录"
                    r.command = p == .loggedOut ? t.login : t.install(brew: s.brew)
                    if p != .loggedOut { r.link = .init(title: "官方页面", act: "link:" + t.page.absoluteString, label: "打开 \(t.name) 的官方页面") }
                }
            }
            rows.append(r)
        }
        parts.append(.rows(rows))
        if let s, !asking, !s.complete {
            if s.engines.isEmpty { parts.append(.text("Claude Code 与 Codex 安装并登录其中一个即可。")) }
        }
        let good = done.contains(.software), bare = rows.contains { $0.command == nil && $0.link?.act.hasPrefix("link:") == true }
        return GuidePage(heading: "所需软件", sentence: good ? "所需软件均已就绪。" : !asking ? bare ? "请安装标有感叹号的项目：有命令的拷贝到“终端”中运行，没有命令的从官方页面下载，返回后会自动重新检查。" : "请将标有感叹号的命令拷贝到系统自带的“终端”中运行，返回此窗口后会自动重新检查。" : "Mach 与 Firstmate 需要以下软件。", parts: parts,
                         main: good ? onward : .init(title: asking ? "正在检查……" : "重新检查", act: "look", enabled: !asking), second: good && !facts.settled ? .init(title: "重新检查", act: "look", enabled: !asking) : nil)
    }

    private func folderPage() -> GuidePage {
        let sentence = "Firstmate 接收提交并分派任务，Mach 从它的文件夹中读取任务记录。"
        if facts.settled { return settledPage("Firstmate 文件夹", sentence, "已由当前的工作台程序指定，无需设置。") }
        var parts: [GuidePage.Part] = trouble[.folder].map { [.trouble($0)] } ?? []
        if job == .download {
            parts.append(.rows([GuideRow(mark: .busy, title: "正在下载 Firstmate", value: percent.map { "\($0)%" } ?? "正在连接")]))
            parts.append(.text("来源：github.com/kunchenguid/firstmate"))
            return GuidePage(heading: "Firstmate 文件夹", sentence: sentence, parts: parts, main: .init(title: "正在下载……", act: "", enabled: false), second: .init(title: "取消下载", act: "cancel"))
        }
        var list = folders
        if let f = facts.folder, !list.contains(where: { $0.resolvingSymlinksInPath().path == f.resolvingSymlinksInPath().path }) { list.insert(f, at: 0); folders = list }
        let choose = GuidePage.Act(title: list.isEmpty ? "选择已有文件夹…" : "选择其他…", act: "choose"), get = GuidePage.Act(title: "下载 Firstmate…", act: "download")
        guard !list.isEmpty else {
            parts.append(.rows([GuideRow(mark: looked ? .open : .busy, title: looked ? "未找到 Firstmate 文件夹" : "正在查找……", detail: looked ? "已检查个人文件夹和常用的项目文件夹" : "")]))
            parts.append(.text("尚未使用过 Firstmate 时，请选择“下载 Firstmate…”，再选择存放位置。来源是 github.com/kunchenguid/firstmate，免费使用。"))
            return GuidePage(heading: "Firstmate 文件夹", sentence: sentence, parts: parts, main: get, second: choose)
        }
        let now = facts.folder ?? list[0], used = program?.firstmate?.resolvingSymlinksInPath().path
        parts.append(.picks(list.enumerated().map { i, f in
            GuidePick(title: GuideFolder.short(f.path, home: home), note: f.resolvingSymlinksInPath().path == used ? "使用中" : "", chosen: f.resolvingSymlinksInPath().path == now.resolvingSymlinksInPath().path, act: "pick:\(i)")
        }, beside: false))
        if list.count > 1 { parts.append(.text("找到 \(list.count) 个文件夹。请选择日常使用的一个。")) }
        return GuidePage(heading: "Firstmate 文件夹", sentence: sentence, parts: parts, main: facts.folder != nil && facts.connected ? onward : .init(title: "使用此文件夹", act: "use"), second: choose, third: get)
    }

    /// The person's own workbench: connected long ago, and nothing here to change.
    private func settledPage(_ heading: String, _ sentence: String, _ line: String) -> GuidePage {
        if facts.serving || !looked {
            return GuidePage(heading: heading, sentence: sentence, parts: [.rows([GuideRow(mark: facts.serving ? .ok : .busy, title: facts.serving ? line : "正在检查……")])], main: onward)
        }
        return GuidePage(heading: heading, sentence: sentence, parts: [.trouble(GuideTrouble(what: "工作台服务未运行。", next: "请重新启动服务。", raw: failure?.text ?? ""))],
                         main: .init(title: job == .service ? "正在启动……" : "启动服务", act: "service", enabled: job == nil), second: .init(title: "打开日志", act: "log"))
    }

    private func files(_ mark: GuideMark) -> [GuideRow] {
        [GuideRow(mark: mark, title: "处理提交的规则", detail: "加入 data/captain.md，原有内容不变"),
         GuideRow(mark: mark, title: "收件监听", detail: "state/mach-inbox.check.*，使等待中的会话收到提交"),
         GuideRow(mark: mark, title: "处理结果", detail: "data/mach-results/，记录每条提交的结果"),
         GuideRow(mark: mark, title: "任务清单", detail: "data/backlog.md，仅在没有时建立空文件"),
         GuideRow(mark: mark, title: "位置与端口", detail: "Mach 程序中的 config/local.json")]
    }

    private func connectPage() -> GuidePage {
        let heading = "连接 Firstmate", sentence = "连接后，Firstmate 可以接收来自 Mach 的提交，并把答复送回。"
        if facts.settled { return settledPage(heading, sentence, "当前的工作台程序已经连接，无需设置。") }
        func page(_ parts: [GuidePage.Part], _ main: GuidePage.Act, _ second: GuidePage.Act? = nil, _ third: GuidePage.Act? = nil) -> GuidePage {
            GuidePage(heading: heading, sentence: sentence, parts: parts, main: main, second: second, third: third)
        }
        if looked, tool(.node) == nil { return page([.trouble(GuideTrouble(what: "连接需要 Node.js 22 或更新版本。", next: "请先完成“所需软件”。"))], .init(title: "查看所需软件", act: "step:1")) }
        guard let folder = facts.folder else {
            if !looked { return page([.rows([GuideRow(mark: .busy, title: "正在检查……")])], .init(title: "请稍候", act: "", enabled: false)) }
            return page([.trouble(GuideTrouble(what: "尚未选择 Firstmate 文件夹。", next: "请先选择文件夹，再进行连接。"))], .init(title: "选择文件夹", act: "step:2"))
        }
        var parts: [GuidePage.Part] = trouble[.connect].map { [.trouble($0)] } ?? []
        let undo = GuidePage.Act(title: "取消连接…", act: "undo", enabled: job == nil)
        if job == .connect || job == .undo {
            let rows = log.filter { !$0.isEmpty }.map { l in
                let p = l.split(separator: "：", maxSplits: 1).map(String.init)
                return GuideRow(mark: .ok, title: p[0], detail: p.count > 1 ? p[1] : "")
            }
            let last = job == .undo ? "正在取消连接" : log.contains("") ? "正在启动工作台服务" : "正在写入"
            return page([.rows(rows + [GuideRow(mark: .busy, title: last)])], .init(title: job == .undo ? "正在取消……" : "正在连接……", act: "", enabled: false))
        }
        let whole = facts.connected && facts.check?.rules != false && facts.check?.listener != false
        guard whole else {
            if parts.isEmpty, facts.connected { parts.append(.trouble(GuideTrouble(what: "连接不完整，或与当前版本不同。", next: "请重新连接，缺少的部分会补上。"))) }
            parts.append(.text("选择“连接”后写入以下内容，位置是 \(GuideFolder.short(folder.path, home: home))："))
            parts.append(.rows(files(.dot)))
            parts.append(.text("随后启动工作台服务，只有本机可以访问。以后可以在此处取消连接，写入的规则、监听与位置会移除，任务与报告保留。"))
            return page(parts, .init(title: facts.connected ? "重新连接" : "连接", act: "connect"), facts.connected ? undo : nil)
        }
        if case .portTaken(let taken, let by)? = failure {
            let other = GuidePort.free(place.ports)
            newPort = other
            parts.append(.trouble(GuideTrouble(what: "端口 \(taken) 已被其他程序占用。", next: other.map { "可以改用端口 \($0)，或退出该程序后重试。" } ?? "请退出该程序，然后重试。", raw: by.map { "占用端口的程序：\($0)" } ?? "")))
            return page(parts, other == nil ? .init(title: "重试", act: "service") : .init(title: "改用端口 \(other!)", act: "connect"), other == nil ? nil : .init(title: "重试", act: "service"))
        }
        newPort = nil
        if let failure, job != .service {
            parts.append(.trouble(GuideTrouble(what: "已连接，但工作台服务未能启动。", next: "请重试。如果仍未启动，请查看日志。", raw: failure.text)))
            return page(parts, .init(title: "重新启动服务", act: "service"), .init(title: "打开日志", act: "log"), undo)
        }
        parts.append(.rows([GuideRow(mark: facts.serving ? .ok : .busy, title: facts.serving ? "工作台服务正在运行" : "正在启动工作台服务", value: facts.serving ? "端口 \(port)" : "")] + files(.ok)))
        parts.append(.text("选择“取消连接…”会移除写入的规则、监听与位置，任务与报告保留。"))
        return page(parts, .init(title: "继续", act: "next", enabled: facts.serving), undo)
    }

    private func sessionPage() -> GuidePage {
        let heading = "启动主会话", sentence = "主会话是在终端中保持运行的 AI 程序，由它接收提交、分派任务并答复。"
        let session = facts.check?.session ?? .off, e = engine
        var parts: [GuidePage.Part] = trouble[.session].map { [.trouble($0)] } ?? []
        let words = switch session {
            case .ready: "在线"
            case .started: facts.busy ? "执行中" : "已启动"
            case .off: "未启动"
            case .unreadable: "无法确认"
        }
        let state = GuideRow(mark: session == .ready || facts.busy ? .ok : facts.check == nil && !looked ? .busy : session == .started ? .busy : .open, title: "主会话", value: words)
        let check: [GuideRow] = [GuideRow(mark: facts.check?.rules == true ? .ok : .open, title: "规则", value: facts.check?.rules == true ? "已写入" : "未写入"),
                                 GuideRow(mark: facts.check?.listener == true ? .ok : .open, title: "收件监听", value: facts.check?.listener == true ? "已登记" : "未登记"), state]
        if facts.settled {
            guard facts.serving else { return settledPage(heading, sentence, "") }
            return GuidePage(heading: heading, sentence: sentence, parts: [.rows([state])] + (session == .ready || facts.busy ? [] : [.text(session == .started ? "主会话可能正在处理任务，也可能在等待确认，请查看它的终端窗口。" : "请在 Firstmate 文件夹中启动主会话，提交才会得到处理。")]), main: onward)
        }
        if !facts.connected, looked { return GuidePage(heading: heading, sentence: sentence, parts: [.trouble(GuideTrouble(what: "尚未连接 Firstmate。", next: "请先完成连接，再启动主会话。"))], main: .init(title: "前往连接", act: "step:3")) }
        if session == .ready || facts.busy {
            parts.append(.strip(check))
            parts.append(.text("请保持终端窗口打开。关闭后，新的提交会排队，等主会话再次启动后处理。" + (e == .codex ? "使用 Codex 时，终端窗口持续显示“Working”属于正常情况，请不要中断。" : "")))
            return GuidePage(heading: heading, sentence: sentence, parts: parts, main: onward)
        }
        guard let folder = facts.folder, let s = facts.software else { return GuidePage(heading: heading, sentence: sentence, parts: [.rows([GuideRow(mark: .busy, title: "正在检查……")])], main: .init(title: "请稍候", act: "", enabled: false)) }
        if s.engines.isEmpty {
            parts.append(.trouble(GuideTrouble(what: "没有可用的 AI 程序。", next: "请安装并登录 Claude Code 或 Codex。")))
            return GuidePage(heading: heading, sentence: sentence, parts: parts, main: .init(title: "查看所需软件", act: "step:1"))
        }
        parts.append(.picks(GuideEngine.allCases.map { GuidePick(title: $0.name, note: s.engines.contains($0) ? "" : "不可用", chosen: $0 == e, enabled: s.engines.contains($0), act: "engine:" + $0.rawValue) }, beside: true))
        parts.append(.rows([
            GuideRow(mark: .number(1), title: "选择“打开终端”，\(e.name) 会在 Firstmate 文件夹中启动。也可以自己运行：", command: GuideSession.command(e, in: folder, home: home)),
            GuideRow(mark: .number(2), title: e == .claude ? "首次启动会询问是否信任此文件夹，请选择“Yes, I trust this folder”。"
                : "首次启动会依次询问：更新提示可以跳过；信任文件夹时选择“Trust and continue”；显示“Hooks need review”时，请先查看 Firstmate 的钩子（自动运行的脚本），再决定是否信任，不信任也可以使用。"),
            GuideRow(mark: .number(3), title: "向它发送第一条消息：", command: GuideSession.firstMessage, mono: false),
        ]))
        parts.append(.strip(check))
        if session == .started { parts.append(.text("主会话已启动，发送第一条消息后变为在线。仍未变化时，请查看终端窗口是否在等待确认；连接之前启动的会话需要重新启动。")) }
        else { parts.append(.text(e == .codex ? "发送第一条消息后，可能需要几分钟才显示在线，此处会自动更新。" : "发送第一条消息后，此处会自动更新。")) }
        return GuidePage(heading: heading, sentence: sentence, parts: parts,
                         main: session == .started ? .init(title: copied == GuideSession.firstMessage ? "已拷贝" : "拷贝第一条消息", act: "copy:" + GuideSession.firstMessage) : .init(title: "打开终端", act: "terminal"),
                         second: session == .started ? .init(title: "打开终端", act: "terminal") : nil)
    }

    private func notifyPage() -> GuidePage {
        let heading = "通知", sentence = "有新问题等待答复时，Mach 会发出一条通知；任务的进展与完成不会通知。"
        switch facts.notifications {
        case .open:
            return GuidePage(heading: heading, sentence: sentence, parts: [.badges, .text("选择“允许通知”后，系统会再询问一次。以后可以在菜单“Mach → 有新问题时通知”中更改。")],
                             main: .init(title: "允许通知", act: "allow"), second: .init(title: "暂不开启", act: "decline"))
        case .allowed:
            return GuidePage(heading: heading, sentence: sentence, parts: [.rows([GuideRow(mark: .ok, title: "通知已开启")]), .badges], main: onward)
        case .declined:
            return GuidePage(heading: heading, sentence: sentence, parts: [.rows([GuideRow(mark: .open, title: "通知未开启", detail: "图标上的数字照常显示")]), .badges, .text("可以在菜单“Mach → 有新问题时通知”中开启。")], main: onward)
        case .denied:
            return GuidePage(heading: heading, sentence: sentence, parts: [.trouble(GuideTrouble(what: "系统设置中已关闭 Mach 的通知。", next: "请在系统设置的“通知”中选择 Mach 并允许，或暂不开启。")), .badges],
                             main: .init(title: "打开系统设置", act: "system"), second: .init(title: "暂不开启", act: "decline"))
        }
    }

    private func trialPage() -> GuidePage {
        let heading = "试一次", sentence = "提交一条简单的任务，确认从提交到答复都能正常进行。"
        let enter = GuidePage.Act(title: "进入工作台", act: "enter")
        var parts: [GuidePage.Part] = trouble[.trial].map { [.trouble($0)] } ?? []
        if facts.settled {
            guard facts.serving || !looked else { return settledPage(heading, sentence, "") }
            parts.append(.rows([GuideRow(mark: facts.answered ? .ok : .open, title: facts.answered ? "已有提交得到答复，无需再试。" : "尚无得到答复的提交")]))
            return GuidePage(heading: facts.answered ? "设置已完成" : heading, sentence: facts.answered ? "所有步骤均已就绪，可以进入工作台。" : sentence, parts: parts, main: enter)
        }
        if looked, !facts.connected { return GuidePage(heading: heading, sentence: sentence, parts: [.trouble(GuideTrouble(what: "尚未连接 Firstmate。", next: "请先完成连接，再试一次。"))], main: .init(title: "前往连接", act: "step:3")) }
        if looked, !facts.serving, job == nil {
            parts.append(.trouble(GuideTrouble(what: "工作台服务未运行。", next: "请返回“连接”，启动服务后再试。", raw: failure?.text ?? "")))
            return GuidePage(heading: heading, sentence: sentence, parts: parts, main: .init(title: "前往连接", act: "step:3"), second: enter)
        }
        let asleep = facts.check?.session == .off || facts.check?.session == .unreadable
        if let t = trial {
            let late = sentAt.map { Date.now.timeIntervalSince($0) > (engine == .codex ? 240 : 90) } ?? false
            var rows = [GuideRow(mark: t.stage >= .delivered ? .ok : .busy, title: t.stage >= .delivered ? "已送达" : "送达", detail: t.stage >= .delivered ? "已放入 Firstmate 的收件箱" : ""),
                        GuideRow(mark: t.stage >= .accepted && !(t.stage == .answered && t.refused) ? .ok : t.stage == .delivered ? .busy : .open, title: t.stage >= .accepted ? "已接单" : "接单", detail: t.stage >= .accepted ? "主会话已读取并接受" : ""),
                        GuideRow(mark: t.stage == .answered ? (t.refused ? .warn : .ok) : t.stage == .accepted ? .busy : .open, title: t.answer.map { (t.refused ? "未完成：" : "答复：") + $0 } ?? "答复")]
            if t.stage != .answered { rows[t.stage == .accepted ? 2 : t.stage == .delivered ? 1 : 0].value = "等待中" }
            parts.append(.rows([GuideRow(mark: .dot, title: GuideTrial.text)] + rows))
            if t.stage == .answered {
                if t.refused { parts.append(.text("提交与答复已经接通，但这条任务没有完成。可以再试一次，或进入工作台查看原因。")) }
                return GuidePage(heading: t.refused ? heading : "设置已完成", sentence: t.refused ? sentence : "已收到第一条答复，现在可以进入工作台。", parts: parts, main: enter, second: .init(title: "再试一次", act: "submit"))
            }
            if asleep, t.stage >= .delivered { parts.append(.trouble(GuideTrouble(what: "主会话未在线。", next: "提交正在排队。请返回“主会话”启动它，此处会自动更新。"))) }
            else if late { parts.append(.trouble(GuideTrouble(what: "等待时间较长。", next: "请查看终端窗口：主会话可能在等待确认，或仍在处理其他任务。会话已停下时，向它发送“请处理收件箱”。"))) }
            else { parts.append(.text(engine == .codex ? "使用 Codex 时可能需要几分钟。可以关闭此窗口，提交不受影响。" : "通常在一分钟内得到答复。可以关闭此窗口，提交不受影响。")) }
            return GuidePage(heading: heading, sentence: sentence, parts: parts, main: .init(title: "等待答复……", act: "", enabled: false), second: enter, third: asleep ? .init(title: "启动主会话", act: "step:4") : nil)
        }
        if facts.answered {
            parts.append(.rows([GuideRow(mark: .ok, title: "已有提交得到答复，无需再试。")]))
            return GuidePage(heading: "设置已完成", sentence: "可以进入工作台。", parts: parts, main: enter, second: .init(title: "再试一次", act: "submit"))
        }
        parts.append(.rows([GuideRow(mark: .dot, title: GuideTrial.text), GuideRow(mark: .open, title: "送达"), GuideRow(mark: .open, title: "接单"), GuideRow(mark: .open, title: "答复")]))
        if asleep { parts.append(.trouble(GuideTrouble(what: "主会话未在线。", next: "现在提交会排队，等主会话启动后处理。"))) }
        parts.append(.text("提交后由主会话答复，会使用 \(engine.name) 账号的少量用量。" + (engine == .codex ? "使用 Codex 时可能需要几分钟。" : "")))
        return GuidePage(heading: heading, sentence: sentence, parts: parts, main: .init(title: "提交", act: "submit", enabled: looked), second: asleep ? .init(title: "启动主会话", act: "step:4") : enter)
    }
}
