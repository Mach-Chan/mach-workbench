import Foundation

/// The workbench program the app was built with, and what it knows about itself.
public struct GuideProgram: Equatable, Sendable {
    public let folder: URL
    public init(_ folder: URL) { self.folder = folder }

    public enum Kind: Equatable, Sendable {
        case missing
        /// A workbench without connect.mjs. It was connected some other way, and the guide leaves it alone.
        case settled
        case open
    }
    private func has(_ path: String) -> Bool { FileManager.default.fileExists(atPath: folder.appending(path: path).path) }
    public var kind: Kind { !has("bin/ctl.sh") ? .missing : has("connect.mjs") ? .open : .settled }
    public var hasDemo: Bool { has("demo.mjs") }
    public static func isFolder(_ f: URL) -> Bool { var d: ObjCBool = false; return FileManager.default.fileExists(atPath: f.path, isDirectory: &d) && d.boolValue }

    private struct Local: Decodable { var firstmate: String?; var port: Int? }
    /// What connect.mjs wrote down.
    private var local: Local? {
        guard let data = try? Data(contentsOf: folder.appending(path: "config/local.json")) else { return nil }
        return try? JSONDecoder().decode(Local.self, from: data)
    }
    public var firstmate: URL? { local?.firstmate.map { URL(filePath: $0, directoryHint: .isDirectory) } }
    public var port: Int? { local?.port }
    /// Nothing to start yet: the service would only say that it has no folder.
    public var unconnected: Bool { kind == .open && firstmate == nil }
}

public enum GuideFolder {
    /// The quick look. What counts is `problems`, which asks the workbench itself.
    static func looksRight(_ f: URL) -> Bool { FileManager.default.fileExists(atPath: f.appending(path: "bin/fm-inbox.sh").path) }

    /// A few likely places and nothing else. Desktop, documents and downloads are left out: looking there would
    /// make the system ask for permission.
    public static func likely(home: URL, program: URL, known: [URL]) -> [URL] {
        let parents = [home] + ["Projects", "projects", "Developer", "Code", "code", "src", "dev", "git", "GitHub", "github", "repos", "workspace", "work"].map { home.appending(path: $0) }
        let all = known + [program.deletingLastPathComponent().appending(path: "firstmate")] + parents.map { $0.appending(path: "firstmate") }
        var seen = Set<String>()
        return all.filter { looksRight($0) }.map { URL(filePath: $0.resolvingSymlinksInPath().path, directoryHint: .isDirectory) }.filter { f in
            // One folder can be reached under names that differ only in case.
            let id = (try? FileManager.default.attributesOfItem(atPath: f.path)).flatMap { a in (a[.systemFileNumber] as? Int).map { "\($0)/\(a[.systemNumber] ?? 0)" } } ?? f.path
            return seen.insert(id).inserted
        }
    }

    /// What lib/setup.mjs says about a folder, first line only. nil: it can be used.
    public static func problem(_ f: URL, program: URL, node: String, run: GuideRunner) async -> String? {
        let ask = "const { homeProblem } = await import(process.argv[1]); const p = homeProblem(process.argv[2], process.argv[2], { DESK_FM_HOME: process.argv[2] }); if (p) { console.log(p.split(\"\\n\")[0]); process.exit(1); }"
        let module = program.appending(path: "lib/setup.mjs")
        guard let r = await run.run(node, ["--input-type=module", "-e", ask, module.absoluteString, f.path], limit: 15) else { return "无法检查这个文件夹。" }
        return r.status == 0 ? nil : r.output.split(separator: "\n").first.map(String.init) ?? "无法检查这个文件夹。"
    }

    public static func short(_ path: String, home: URL) -> String {
        path == home.path ? "~" : path.hasPrefix(home.path + "/") ? "~" + path.dropFirst(home.path.count) : path
    }
}

/// Downloads Firstmate. Under a name of its own first, so that a download that stops halfway never looks like a folder to use.
public enum GuideDownload {
    public static let source = "https://github.com/kunchenguid/firstmate"
    public enum Outcome: Equatable, Sendable { case done(URL), taken(URL), failed(String), cancelled }

    public static func fetch(from source: String, into parent: URL, git: String, run: GuideRunner, line: @escaping @Sendable (String) -> Void) async -> Outcome {
        let fm = FileManager.default, target = parent.appending(path: "firstmate", directoryHint: .isDirectory)
        if fm.fileExists(atPath: target.path) { return .taken(target) }
        let part = parent.appending(path: ".firstmate-download-" + UUID().uuidString.prefix(8), directoryHint: .isDirectory)
        defer { try? fm.removeItem(at: part) }
        var quiet = run
        quiet.environment["GIT_TERMINAL_PROMPT"] = "0"
        let r = await quiet.run(git, ["clone", "--progress", source, part.path], limit: 1800, line: line)
        if Task.isCancelled { return .cancelled }
        guard let r, r.status == 0 else { return .failed(r?.output ?? "Git 无法运行。") }
        do { try fm.moveItem(at: part, to: target) } catch { return .failed(error.localizedDescription) }
        return .done(target)
    }
}

/// The three lines of `connect.mjs --check`.
public struct GuideCheck: Equatable, Sendable {
    public enum Session: Equatable, Sendable { case off, started, ready, unreadable }
    public var rules: Bool, listener: Bool, session: Session
    public init(rules: Bool, listener: Bool, session: Session) { self.rules = rules; self.listener = listener; self.session = session }

    public init?(_ output: String) {
        func line(_ name: String) -> (Bool, String)? {
            for l in output.split(separator: "\n") {
                for (mark, ok) in [("✓ ", true), ("✗ ", false)] where l.hasPrefix(mark + name) { return (ok, String(l)) }
            }
            return nil
        }
        guard let a = line("规则"), let b = line("收件监听"), let c = line("主会话") else { return nil }
        self.init(rules: a.0, listener: b.0, session: c.0 ? .ready : c.1.contains("无法读取") ? .unreadable : c.1.contains("已启动") ? .started : .off)
    }
}

public enum GuideSession {
    public static let firstMessage = "开始值守，持续等待网页提交"

    /// What a person would type.
    /// Short where it can be: the shell puts the home in place of ~, as long as that is not quoted.
    public static func command(_ e: GuideEngine, in folder: URL, home: URL) -> String {
        let start = home.path + "/", path = folder.path
        return "cd \(path.hasPrefix(start) ? "~/" + GuideRunner.quoted(String(path.dropFirst(start.count))) : GuideRunner.quoted(path)) && \(e.rawValue)"
    }

    /// What Terminal runs. A file is opened instead of sending Terminal commands: for those the system would ask for permission.
    public static func script(_ e: GuideEngine, tool: String, folder: URL, path: [String]) -> String {
        """
        #!/bin/bash
        # Written by Mach. Starts the main session of Firstmate in its folder.
        export PATH=\(GuideRunner.quoted(path.joined(separator: ":"))):"$PATH"
        cd -- \(GuideRunner.quoted(folder.path)) || exit 1
        clear
        exec \(GuideRunner.quoted(tool))

        """
    }
}

/// Which step is in order. All of it is looked up; nothing here is remembered.
public enum GuideStep: Int, CaseIterable, Sendable { case start, software, folder, connect, session, notify, trial }

public struct GuideFacts: Equatable, Sendable {
    public enum Notifications: Equatable, Sendable { case open, allowed, denied, declined }
    public var program = GuideProgram.Kind.open
    public var software: GuideSoftware?
    /// The folder in use, or the one chosen for the connection.
    public var folder: URL?
    public var connected = false
    public var check: GuideCheck?
    public var serving = false
    public var notifications = Notifications.open
    /// Some submission has been answered before.
    public var answered = false
    public init() {}

    public var settled: Bool { program == .settled }
    /// At work and not listening this moment. Somebody who has answered before is simply busy.
    public var busy: Bool { check?.session == .started && answered }

    public func done(_ s: GuideStep) -> Bool {
        switch s {
        // Read once by whoever has chosen a folder. Installed programs alone say nothing about that.
        case .start: settled || folder != nil
        case .software: settled ? serving : program != .missing && software?.complete == true
        case .folder: settled ? serving : folder != nil
        case .connect: settled ? serving : serving && connected && folder != nil && check?.rules != false && check?.listener != false
        case .session: check?.session == .ready || busy
        case .notify: notifications != .open && notifications != .denied
        case .trial: answered
        }
    }
    public var missing: [GuideStep] { GuideStep.allCases.filter { !done($0) } }
    /// Where to go on.
    public var next: GuideStep { missing.first ?? .trial }
    /// What keeps the first answer away. Notifications do not.
    public var incomplete: Bool { !settled && missing.contains { $0 != .start && $0 != .notify && $0 != .trial } }
}
