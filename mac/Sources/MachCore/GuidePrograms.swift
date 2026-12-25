import Foundation

/// The programs Mach and Firstmate need.
public enum GuideTool: String, CaseIterable, Sendable {
    case node, git, python3, gh, claude, codex, jq

    public var name: String {
        switch self {
        case .node: "Node.js"
        case .git: "Git"
        case .python3: "Python 3"
        case .gh: "GitHub CLI"
        case .claude: "Claude Code"
        case .codex: "Codex"
        case .jq: "jq"
        }
    }
    public var purpose: String {
        switch self {
        case .node: "运行 Mach，需要 22 或更新版本"
        case .git: "下载 Firstmate，记录改动"
        case .python3: "供 Firstmate 处理提交"
        case .gh: "供 Firstmate 访问 GitHub"
        case .claude, .codex: "执行任务的 AI 程序"
        case .jq: "仅 Codex 需要"
        }
    }
    public var page: URL {
        let address = switch self {
        case .node: "https://nodejs.org/"
        case .git, .python3: "https://developer.apple.com/xcode/resources/"
        case .gh: "https://cli.github.com/"
        case .claude: "https://code.claude.com/docs/en/setup"
        case .codex: "https://learn.chatgpt.com/docs/codex/cli"
        case .jq: "https://jqlang.org/download/"
        }
        return URL(string: address)!
    }
    /// The official command. Homebrew's only where Homebrew is there.
    public func install(brew: Bool) -> String? {
        switch self {
        case .node: brew ? "brew install node" : nil
        case .git, .python3: "xcode-select --install"
        case .gh: brew ? "brew install gh" : nil
        case .claude: "curl -fsSL https://claude.ai/install.sh | bash"
        case .codex: brew ? "brew install --cask codex" : nil
        case .jq: brew ? "brew install jq" : nil
        }
    }
    public var login: String? {
        switch self {
        case .gh: "gh auth login"
        case .claude: "claude auth login"
        case .codex: "codex login"
        default: nil
        }
    }
}

public enum GuideEngine: String, CaseIterable, Sendable {
    case claude, codex
    public var tool: GuideTool { self == .claude ? .claude : .codex }
    public var name: String { tool.name }
}

public struct GuideToolState: Equatable, Sendable {
    public enum Problem: Equatable, Sendable { case missing, tooOld, loggedOut }
    /// `unknown`: the program did not say. That is shown and holds nobody up.
    public enum Login: Equatable, Sendable { case none, yes, no, unknown }
    public var path: String?, version: String?, login = Login.none, problem: Problem?
    public init(path: String? = nil, version: String? = nil, login: Login = .none, problem: Problem? = nil) {
        self.path = path; self.version = version; self.login = login; self.problem = problem
    }
    public static let missing = GuideToolState(problem: .missing)
}

public struct GuideSoftware: Equatable, Sendable {
    public var tools: [GuideTool: GuideToolState]
    public var brew: Bool
    public init(tools: [GuideTool: GuideToolState], brew: Bool) { self.tools = tools; self.brew = brew }

    public func good(_ t: GuideTool) -> Bool { tools[t].map { $0.problem == nil } ?? false }
    public static let basics: [GuideTool] = [.node, .git, .python3, .gh]
    public var engines: [GuideEngine] { GuideEngine.allCases.filter { good($0.tool) && ($0 == .claude || good(.jq)) } }
    public var complete: Bool { Self.basics.allSatisfy(good) && !engines.isEmpty }
    /// jq has a line only for somebody who has Codex.
    public var shown: [GuideTool] { Self.basics + [.claude, .codex] + (tools[.codex]?.path != nil ? [.jq] : []) }
    /// Somebody with one engine does not need the other one.
    public func optional(_ t: GuideTool) -> Bool {
        switch t {
        case .claude: engines.contains(.codex)
        case .codex, .jq: engines.contains(.claude)
        default: false
        }
    }
}

/// Finds programs where they are usually installed, and asks them.
public struct GuideFinder: Sendable {
    public var home: URL
    /// Put in front of every path. Tests replace the whole computer with it.
    public var root: String
    public var user: String
    /// Asked for its PATH only when something was not found. nil: never.
    public var shell: String?
    /// The stand-ins of /usr/bin that only offer to install the real thing; asked first, so that no such window appears.
    public var developerTools: String

    public init(home: URL = URL(filePath: NSHomeDirectory()), root: String = "", user: String = NSUserName(),
                shell: String? = ProcessInfo.processInfo.environment["SHELL"] ?? "/bin/zsh", developerTools: String = "/usr/bin/xcode-select") {
        self.home = home; self.root = root; self.user = user; self.shell = shell; self.developerTools = developerTools
    }

    public static let least = 22

    /// Folders of programs that exist on this computer, the likeliest first.
    public func folders() -> [String] {
        let h = home.path
        var all = ["\(root)/opt/homebrew/bin", "\(root)/usr/local/bin", "\(h)/.local/bin", "\(h)/.volta/bin"]
        for (base, tail) in [("\(h)/.nvm/versions/node", "bin"), ("\(h)/Library/Application Support/fnm/node-versions", "installation/bin"),
                             ("\(h)/.local/share/fnm/node-versions", "installation/bin"), ("\(h)/.fnm/node-versions", "installation/bin"),
                             ("\(h)/.nodenv/versions", "bin")] {
            all += versions(in: base).map { "\(base)/\($0)/\(tail)" }
        }
        for base in ["\(root)/opt/homebrew/opt", "\(root)/usr/local/opt"] {
            all += versions(in: base, starting: "node@").map { "\(base)/\($0)/bin" }
        }
        all += ["\(h)/.asdf/shims", "\(h)/.local/share/mise/shims", "\(h)/.claude/local", "\(h)/.bun/bin", "\(h)/.npm-global/bin", "\(h)/Library/pnpm", "\(h)/bin", "\(root)/opt/local/bin"]
        all += Self.system.map { root + $0 }
        var seen = Set<String>(), isDir: ObjCBool = false
        return all.filter { seen.insert($0).inserted && FileManager.default.fileExists(atPath: $0, isDirectory: &isDir) && isDir.boolValue }
    }
    static let system = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"]

    /// Newest first.
    private func versions(in base: String, starting prefix: String = "") -> [String] {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: base)) ?? []
        return names.filter { $0.hasPrefix(prefix) && Self.version(in: $0.replacingOccurrences(of: prefix, with: "") + ".0") != nil }
            .sorted { $0.compare($1, options: .numeric) == .orderedDescending }
    }

    public func environment(_ folders: [String]) -> [String: String] {
        ["HOME": home.path, "USER": user, "LOGNAME": user, "LANG": "en_US.UTF-8", "SHELL": shell ?? "/bin/zsh",
         "TMPDIR": FileManager.default.temporaryDirectory.path, "PATH": (folders + (root.isEmpty ? [] : Self.system)).joined(separator: ":")]
    }

    private func candidates(_ t: GuideTool, _ folders: [String]) -> [String] {
        folders.map { $0 + "/" + t.rawValue }.filter { FileManager.default.isExecutableFile(atPath: $0) }
    }

    /// The first version number in a text.
    public static func version(in text: String) -> String? {
        text.firstMatch(of: /(\d+)\.(\d+)(\.\d+)?/).map { String($0.0) }
    }
    static func major(_ version: String) -> Int { Int(version.split(separator: ".").first ?? "") ?? 0 }

    /// The newest usable Node.js decides which folder comes first on the PATH of everything the app starts.
    private func node(_ folders: [String]) async -> GuideToolState {
        var best: GuideToolState?
        for path in candidates(.node, folders) {
            guard let r = await GuideRunner(environment: environment(folders)).run(path, ["--version"], limit: 10), r.status == 0, let v = Self.version(in: r.output) else { continue }
            if Self.major(v) >= Self.least { return GuideToolState(path: path, version: v) }
            if best == nil || Self.major(v) > Self.major(best!.version!) { best = GuideToolState(path: path, version: v, problem: .tooOld) }
        }
        return best ?? .missing
    }

    public struct Result: Equatable, Sendable {
        public var software: GuideSoftware, folders: [String]
    }

    public func look() async -> Result {
        var found = await look(in: folders())
        // Something is not in any usual place: ask the shell, as a terminal would.
        if !found.software.complete, let more = await shellFolders(), !Set(more).isSubset(of: found.folders) {
            found = await look(in: found.folders + more.filter { !found.folders.contains($0) })
        }
        return found
    }

    /// Only the folder of Node.js and the rest of the PATH, for starting the service.
    public func path() async -> String {
        let all = folders(), n = await node(all)
        return environment(first(n, all))["PATH"]!
    }

    private func first(_ node: GuideToolState, _ all: [String]) -> [String] {
        guard let p = node.path else { return all }
        let f = (p as NSString).deletingLastPathComponent
        return [f] + all.filter { $0 != f }
    }

    private func look(in all: [String]) async -> Result {
        let n = await node(all), folders = first(n, all), run = GuideRunner(environment: environment(folders))
        let real = await run.run(developerTools, ["-p"], limit: 5)?.status == 0
        var tools: [GuideTool: GuideToolState] = [.node: n]
        await withTaskGroup(of: (GuideTool, GuideToolState).self) { g in
            for t in GuideTool.allCases where t != .node { g.addTask { (t, await ask(t, folders, run, developerTools: real)) } }
            for await (t, s) in g { tools[t] = s }
        }
        let brew = folders.contains { FileManager.default.isExecutableFile(atPath: $0 + "/brew") }
        return Result(software: GuideSoftware(tools: tools, brew: brew), folders: folders)
    }

    private func ask(_ t: GuideTool, _ folders: [String], _ run: GuideRunner, developerTools: Bool) async -> GuideToolState {
        for path in candidates(t, folders) {
            if [.git, .python3].contains(t), path == root + "/usr/bin/" + t.rawValue, !developerTools { continue }
            guard let r = await run.run(path, ["--version"], limit: 15), r.status == 0 else { continue }
            var s = GuideToolState(path: path, version: Self.version(in: r.output))
            s.login = await login(t, path, run)
            if s.login == .no { s.problem = .loggedOut }
            return s
        }
        return .missing
    }

    /// The program's own status command. No file with credentials is ever opened here.
    private func login(_ t: GuideTool, _ path: String, _ run: GuideRunner) async -> GuideToolState.Login {
        switch t {
        case .gh:
            guard let r = await run.run(path, ["auth", "status", "--hostname", "github.com"], limit: 20) else { return .unknown }
            if r.status == 0 { return .yes }
            return r.output.range(of: "not logged in|no accounts|is invalid|gh auth login", options: [.regularExpression, .caseInsensitive]) != nil && !r.timedOut ? .no : .unknown
        case .claude:
            // An old version without this command would take the words for a task.
            guard let help = await run.run(path, ["--help"], limit: 15), help.output.range(of: "(?m)^\\s+auth\\b", options: .regularExpression) != nil,
                  let r = await run.run(path, ["auth", "status"], limit: 15),
                  let hit = r.output.firstMatch(of: /"loggedIn"\s*:\s*(true|false)/) else { return .unknown }
            return hit.1 == "true" ? .yes : .no
        case .codex:
            guard let r = await run.run(path, ["login", "status"], limit: 15) else { return .unknown }
            if r.output.range(of: "not logged in", options: .caseInsensitive) != nil { return .no }
            return r.status == 0 && r.output.range(of: "logged in", options: .caseInsensitive) != nil ? .yes : .unknown
        default: return .none
        }
    }

    private func shellFolders() async -> [String]? {
        guard let shell, FileManager.default.isExecutableFile(atPath: shell) else { return nil }
        let r = await GuideRunner(environment: environment(Self.system)).run(shell, ["-lic", "printf '\\nMACH-PATH:%s\\n' \"$PATH\""], limit: 6)
        guard let line = r?.output.split(separator: "\n").last(where: { $0.hasPrefix("MACH-PATH:") }) else { return nil }
        return line.dropFirst(10).split(separator: ":").map(String.init).filter { $0.hasPrefix("/") }
    }
}
