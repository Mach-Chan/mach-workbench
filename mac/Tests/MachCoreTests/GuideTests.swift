import Foundation
import Testing
@testable import MachCore

/// A small computer in a folder: stand-ins for the programs, a home, and nothing of the real one.
private final class Computer {
    let dir: URL, home: URL
    init() throws {
        dir = FileManager.default.temporaryDirectory.appending(path: "guide 测试 \(UUID().uuidString)")
        home = dir.appending(path: "home")
        try FileManager.default.createDirectory(at: home, withIntermediateDirectories: true)
        try put("usr/bin/xcode-select", "exit 0")
        for t in ["git", "python3"] { try put("usr/bin/\(t)", "echo \(t) version 3.9.6") }
    }
    deinit { try? FileManager.default.removeItem(at: dir) }
    func put(_ path: String, _ script: String) throws {
        let f = dir.appending(path: path)
        try FileManager.default.createDirectory(at: f.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data("#!/bin/bash\n\(script)\n".utf8).write(to: f)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: f.path)
    }
    func gh(_ loggedIn: Bool) throws {
        try put("opt/homebrew/bin/gh", loggedIn ? "[ \"$1\" = auth ] && exit 0; echo gh version 2.80.0" : "[ \"$1\" = auth ] && { echo 'You are not logged into any GitHub hosts. To log in, run: gh auth login' >&2; exit 1; }; echo gh version 2.80.0")
    }
    func claude(_ loggedIn: Bool) throws {
        try put("home/.local/bin/claude", "case \"$*\" in --version) echo '2.1.358 (Claude Code)';; --help) printf 'Commands:\\n  auth   Manage authentication\\n';; 'auth status') echo '{ \"loggedIn\": \(loggedIn) }';; *) echo 'a session would start' >&2; exit 9;; esac")
    }
    func codex(_ loggedIn: Bool) throws {
        try put("opt/homebrew/bin/codex", "case \"$*\" in --version) echo codex-cli 0.178.0;; 'login status') \(loggedIn ? "echo Logged in using ChatGPT" : "echo Not logged in; exit 1");; *) exit 9;; esac")
    }
    var finder: GuideFinder { GuideFinder(home: home, root: dir.path, user: "someone", shell: nil, developerTools: dir.path + "/usr/bin/xcode-select") }
}

@Suite struct GuideProgramsTests {
    @Test func nothingInstalled() async throws {
        let c = try Computer(), s = await c.finder.look().software
        #expect(s.tools[.node] == .missing && s.tools[.gh] == .missing && s.tools[.claude] == .missing)
        #expect(s.good(.git) && s.good(.python3))
        #expect(!s.complete && s.engines.isEmpty && !s.shown.contains(.jq))
    }

    @Test func onlyClaude() async throws {
        let c = try Computer()
        try c.put("opt/homebrew/bin/node", "echo v24.18.0"); try c.gh(true); try c.claude(true)
        let s = await c.finder.look().software
        #expect(s.complete && s.engines == [.claude] && s.optional(.codex) && !s.optional(.claude))
        #expect(s.tools[.claude]?.version == "2.1.358" && s.tools[.claude]?.login == .yes)
    }

    @Test func codexNeedsJq() async throws {
        let c = try Computer()
        try c.put("opt/homebrew/bin/node", "echo v22.1.0"); try c.gh(true); try c.codex(true)
        var s = await c.finder.look().software
        #expect(!s.complete && s.engines.isEmpty && s.shown.last == .jq)
        try c.put("opt/homebrew/bin/jq", "echo jq-1.7.1")
        s = await c.finder.look().software
        #expect(s.complete && s.engines == [.codex])
    }

    @Test func loggedOutEverywhere() async throws {
        let c = try Computer()
        try c.put("opt/homebrew/bin/node", "echo v24.0.0"); try c.gh(false); try c.claude(false); try c.codex(false)
        let s = await c.finder.look().software
        for t in [GuideTool.gh, .claude, .codex] { #expect(s.tools[t]?.problem == .loggedOut, "\(t)") }
        #expect(!s.complete)
    }

    @Test func anOldClaudeIsNeverStarted() async throws {
        let c = try Computer()
        try c.put("home/.local/bin/claude", "case \"$*\" in --version) echo 1.0.3;; --help) echo Usage;; *) touch '\(c.dir.path)/started';; esac")
        let s = await c.finder.look().software
        #expect(s.tools[.claude]?.login == .unknown && s.tools[.claude]?.problem == nil)
        #expect(!FileManager.default.fileExists(atPath: c.dir.path + "/started"))
    }

    @Test func oldNodeAndNewerElsewhere() async throws {
        let c = try Computer()
        try c.put("opt/homebrew/bin/node", "echo v18.20.0")
        var r = await c.finder.look()
        #expect(r.software.tools[.node] == GuideToolState(path: c.dir.path + "/opt/homebrew/bin/node", version: "18.20.0", problem: .tooOld))
        // nvm keeps several; the newest is taken, and its folder comes first for everything started later.
        try c.put("home/.nvm/versions/node/v9.0.0/bin/node", "echo v9.0.0")
        try c.put("home/.nvm/versions/node/v24.2.0/bin/node", "echo v24.2.0")
        r = await c.finder.look()
        #expect(r.software.tools[.node]?.version == "24.2.0")
        #expect(r.folders.first?.hasSuffix("v24.2.0/bin") == true)
        #expect(await c.finder.path().hasPrefix(c.home.path + "/.nvm/versions/node/v24.2.0/bin:"))
    }

    @Test(arguments: ["home/.volta/bin", "home/Library/Application Support/fnm/node-versions/v22.3.0/installation/bin", "home/.local/bin", "usr/local/bin", "opt/homebrew/opt/node@22/bin", "home/.asdf/shims"])
    func nodeInUsualPlaces(_ place: String) async throws {
        let c = try Computer()
        try c.put(place + "/node", "echo v22.3.0")
        #expect(await c.finder.look().software.good(.node))
    }

    /// Without the developer tools /usr/bin/git only opens a window of the system. It must not even be asked.
    @Test func standInsOfTheSystemAreNotRun() async throws {
        let c = try Computer()
        try c.put("usr/bin/xcode-select", "exit 2")
        for t in ["git", "python3"] { try c.put("usr/bin/\(t)", "touch '\(c.dir.path)/window'") }
        let s = await c.finder.look().software
        #expect(s.tools[.git] == .missing && s.tools[.python3] == .missing)
        #expect(!FileManager.default.fileExists(atPath: c.dir.path + "/window"))
    }

    @Test func shellKnowsMore() async throws {
        let c = try Computer()
        try c.put("odd place/node", "echo v24.0.0")
        try c.put("shell", "echo welcome; printf '\\nMACH-PATH:%s\\n' '\(c.dir.path)/odd place:/usr/bin'")
        var f = c.finder
        f.shell = c.dir.path + "/shell"
        #expect(await f.look().software.good(.node))
    }

    @Test func offlineIsNotLoggedOut() async throws {
        let c = try Computer()
        try c.put("opt/homebrew/bin/gh", "[ \"$1\" = auth ] && { echo 'Timeout trying to connect to github.com' >&2; exit 1; }; echo gh version 2.80.0")
        let s = await c.finder.look().software.tools[.gh]
        #expect(s?.login == .unknown && s?.problem == nil)
    }
}

@Suite struct GuideSetupTests {
    @Test func checkLines() {
        let c = GuideCheck("Firstmate 文件夹  /a b\n✓ 规则      已写入 data/captain.md\n✗ 收件监听  未登记\n✗ 主会话    已启动，尚未进入等待。")
        #expect(c == GuideCheck(rules: true, listener: false, session: .started))
        #expect(GuideCheck("✓ 规则 x\n✓ 收件监听 x\n✓ 主会话    在线，可以接收")?.session == .ready)
        #expect(GuideCheck("✓ 规则 x\n✓ 收件监听 x\n✗ 主会话    未启动。")?.session == .off)
        #expect(GuideCheck("请写明 Firstmate 文件夹") == nil)
    }

    @Test func order() {
        var f = GuideFacts()
        #expect(f.next == .start && f.incomplete)
        f.software = GuideSoftware(tools: Dictionary(uniqueKeysWithValues: GuideTool.allCases.map { ($0, GuideToolState(path: "/x")) }), brew: true)
        // Everything installed, but nobody has read what this is.
        #expect(f.done(.software) && f.next == .start)
        f.folder = URL(filePath: "/fm"); f.connected = true
        #expect(f.done(.start) && f.next == .connect) // the service does not answer yet
        f.serving = true
        f.check = GuideCheck(rules: true, listener: true, session: .started)
        #expect(f.next == .session && f.incomplete && !f.busy)
        // Somebody who has answered before is at work, not missing.
        f.answered = true
        #expect(f.done(.session) && !f.incomplete && f.next == .notify)
        f.notifications = .declined
        #expect(f.missing.isEmpty)
        // The rules went missing: back to connecting.
        f.check?.rules = false
        #expect(f.next == .connect)
    }

    @Test func aSettledWorkbenchIsDone() {
        var f = GuideFacts()
        f.program = .settled; f.serving = true; f.answered = true; f.notifications = .allowed
        f.check = GuideCheck(rules: true, listener: true, session: .started)
        #expect(f.missing.isEmpty && !f.incomplete)
        f.serving = false
        #expect(!f.incomplete)
    }

    @Test func programKinds() throws {
        let dir = FileManager.default.temporaryDirectory.appending(path: "guide-" + UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let p = GuideProgram(dir)
        #expect(p.kind == .missing)
        try FileManager.default.createDirectory(at: dir.appending(path: "bin"), withIntermediateDirectories: true)
        try FileManager.default.createDirectory(at: dir.appending(path: "config"), withIntermediateDirectories: true)
        try Data().write(to: dir.appending(path: "bin/ctl.sh"))
        #expect(p.kind == .settled && !p.unconnected)
        try Data().write(to: dir.appending(path: "connect.mjs"))
        #expect(p.kind == .open && p.unconnected)
        try Data(#"{"firstmate":"/a/firstmate","port":29381}"#.utf8).write(to: dir.appending(path: "config/local.json"))
        #expect(!p.unconnected && p.port == 29381 && p.firstmate?.path == "/a/firstmate")
    }

    @Test func likelyFolders() throws {
        let home = FileManager.default.temporaryDirectory.appending(path: "guide 家 " + UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: home) }
        for f in ["Projects/firstmate/bin", "Documents/firstmate/bin", "工具/firstmate/bin"] {
            try FileManager.default.createDirectory(at: home.appending(path: f), withIntermediateDirectories: true)
            try Data().write(to: home.appending(path: f + "/fm-inbox.sh"))
        }
        try FileManager.default.createDirectory(at: home.appending(path: "firstmate"), withIntermediateDirectories: true)
        let found = GuideFolder.likely(home: home, program: home.appending(path: "工具/mach-workbench"), known: [])
        // Documents would make the system ask, and the empty folder is not one.
        #expect(found.map(\.lastPathComponent) == ["firstmate", "firstmate"])
        #expect(found[0].path.contains("工具") && found[1].path.contains("rojects") && !found.contains { $0.path.contains("Documents") })
    }

    @Test func commandForTheTerminal() async throws {
        let dir = FileManager.default.temporaryDirectory.appending(path: "guide it's 终端 " + UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let folder = dir.appending(path: "first mate"), tool = dir.appending(path: "bin 1/claude"), file = dir.appending(path: "start.command")
        for d in [folder, tool.deletingLastPathComponent()] { try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true) }
        try Data("#!/bin/bash\npwd; echo \"args $#\"; echo \"$PATH\"\n".utf8).write(to: tool)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: tool.path)
        try Data(GuideSession.script(.claude, tool: tool.path, folder: folder, path: ["/first one", "/second"]).utf8).write(to: file)
        let r = await GuideRunner(environment: ["PATH": "/usr/bin:/bin", "TERM": "dumb"]).run("/bin/bash", [file.path], limit: 10)
        #expect(r?.status == 0)
        #expect(r?.output.contains("/first mate") == true && r?.output.contains("args 0") == true && r?.output.contains("/first one:/second:/usr/bin") == true, "\(r?.output ?? "")")
        let home = URL(filePath: "/people/someone")
        #expect(GuideSession.command(.codex, in: URL(filePath: "/a b/firstmate"), home: home) == "cd '/a b/firstmate' && codex")
        #expect(GuideSession.command(.claude, in: URL(filePath: "/people/someone/firstmate"), home: home) == "cd ~/firstmate && claude")
        #expect(GuideSession.command(.claude, in: URL(filePath: "/people/someone/我的 项目/firstmate"), home: home) == "cd ~/'我的 项目/firstmate' && claude")
    }

    @Test func downloadThatStops() async throws {
        let dir = FileManager.default.temporaryDirectory.appending(path: "guide 下载 " + UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let git = dir.appending(path: "git"), into = dir.appending(path: "to")
        try FileManager.default.createDirectory(at: into, withIntermediateDirectories: true)
        try Data("#!/bin/bash\nmkdir -p \"$4/bin\"; echo half > \"$4/bin/x\"; echo 'fatal: early EOF' >&2; exit 128\n".utf8).write(to: git)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: git.path)
        let run = GuideRunner(environment: ["PATH": "/usr/bin:/bin"])
        let r = await GuideDownload.fetch(from: "x", into: into, git: git.path, run: run) { _ in }
        #expect(r == .failed("fatal: early EOF"))
        #expect(try FileManager.default.contentsOfDirectory(atPath: into.path).isEmpty)
        // Cancelled while it runs: nothing stays either.
        try Data("#!/bin/bash\nmkdir -p \"$4\"; exec sleep 20\n".utf8).write(to: git)
        let job = Task { await GuideDownload.fetch(from: "x", into: into, git: git.path, run: run) { _ in } }
        try await Task.sleep(for: .milliseconds(300))
        job.cancel()
        #expect(await job.value == .cancelled)
        #expect(try FileManager.default.contentsOfDirectory(atPath: into.path).isEmpty)
        // Something with that name is there already: it is left alone.
        try FileManager.default.createDirectory(at: into.appending(path: "firstmate"), withIntermediateDirectories: true)
        guard case .taken = await GuideDownload.fetch(from: "x", into: into, git: git.path, run: run, line: { _ in }) else { Issue.record("not noticed"); return }
    }

    @Test func linesComeAsTheyAreWritten() async {
        final class Box: @unchecked Sendable { var at: [(String, Date)] = []; let lock = NSLock(); func add(_ s: String) { lock.withLock { at.append((s, .now)) } } }
        let box = Box()
        let r = await GuideRunner(environment: ["PATH": "/bin:/usr/bin"]).run("/bin/bash", ["-c", "echo 一; sleep 0.4; echo 二; sleep 0.4; printf 'a\\rb\\n'"], limit: 10) { box.add($0) }
        #expect(r?.output == "一\n二\nb" && box.at.map(\.0) == ["一", "二", "b"])
        #expect(box.at.last!.1.timeIntervalSince(box.at.first!.1) > 0.3)
        // git ends the line of its progress only at the very end. It has to be told before.
        let live = Box(), script = "printf 'Receiving objects:  41%% (1/2)\\r'; sleep 0.5; printf 'Receiving objects: 100%% (2/2)\\n'"
        _ = await GuideRunner(environment: ["PATH": "/bin:/usr/bin"]).run("/bin/bash", ["-c", script], limit: 10) { live.add($0) }
        #expect(live.at.map { GuideRunner.percent(in: Data($0.0.utf8)) } == [41, 100])
        let late = await GuideRunner(environment: [:]).run("/bin/sleep", ["9"], limit: 0.3)
        #expect(late?.timedOut == true)
        #expect(GuideRunner.percent(in: Data("Receiving objects:   5% (1/20)\rReceiving objects:  45% (9/20)".utf8)) == 45)
    }

    @Test func stagesOfTheTrial() {
        func news(_ sent: String, _ mate: String = #"{"canReceive":true,"lock":"held"}"#) -> GuideTrial.News? {
            GuideTrial.read(Data(#"{"firstmate":\#(mate),"submissions":[\#(sent)]}"#.utf8), request: "desk-1")
        }
        #expect(news(#"{"requestId":"desk-1","state":"queued","reply":null}"#)?.mine == .init(stage: .delivered))
        #expect(news(#"{"requestId":"desk-1","state":"accepted","reply":{"body":"接单 task=a-1"}}"#)?.mine == .init(stage: .accepted))
        #expect(news(#"{"requestId":"desk-1","state":"accepted","reply":{"body":"接单 task=a-1 答复：连接成功"}}"#)?.mine == .init(stage: .answered, answer: "连接成功"))
        #expect(news(#"{"requestId":"desk-1","state":"accepted","reply":{"body":"接单 task=a-1"},"result":{"state":"done","text":"连接成功"}}"#)?.mine?.answer == "连接成功")
        #expect(news(#"{"requestId":"desk-1","state":"refused","reply":{"body":"拒绝：无法处理"}}"#)?.mine?.refused == true)
        #expect(news(#"{"requestId":"desk-2","state":"recorded","reply":{"body":"已记录"}}"#) == .init(answered: true, session: .ready, mine: nil))
        #expect(news("", #"{"canReceive":false,"lock":"held"}"#)?.session == .started)
        #expect(news("", #"{"canReceive":false,"lock":"free"}"#) == .init(answered: false, session: .off, mine: nil))
    }
}
