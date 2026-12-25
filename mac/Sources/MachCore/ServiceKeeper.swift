import Foundation

/// What the address of the workbench answers.
public enum Answer: Equatable, Sendable {
    /// The workbench. `session` changes with every start of the service.
    case mach(session: String)
    case foreign   // something else listens there
    case silent    // nobody listens
    case hanging   // somebody listens and says nothing
}

public enum Failure: Equatable, Sendable {
    case noProgram(String)
    case portTaken(Int, by: String?)
    case hanging
    case didNotStart(String)
    case tooSlow(Int)
    case keepsStopping

    public var text: String {
        switch self {
        case .noProgram(let path): "找不到工作台程序。设置文件中的位置是 \(path)，其中没有 bin/ctl.sh。请更正设置文件后重试。"
        case .portTaken(let port, let by): "端口 \(port) 已被其他程序占用\(by.map { "（\($0)）" } ?? "")，工作台无法启动。请先退出该程序，再重试。"
        case .hanging: "工作台服务仍在运行，但没有响应。可以稍后重试；如果一直如此，请查看日志。"
        case .didNotStart(let said): "工作台服务未能启动。" + (said.isEmpty ? "请查看日志了解原因。" : "启动程序的说明：\(said)")
        case .tooSlow(let s): "工作台服务启动超过 \(s) 秒仍未完成。可以稍后重试，或查看日志。"
        case .keepsStopping: "工作台服务在短时间内多次停止，已不再自动启动。请查看日志，处理后重试。"
        }
    }
}

public struct RunResult: Equatable, Sendable {
    public let status: Int32
    public let output: String
    public let timedOut: Bool
    public init(status: Int32, output: String, timedOut: Bool = false) { self.status = status; self.output = output; self.timedOut = timedOut }
}

/// Makes sure that the service answers. It starts it only when nobody listens, only through the program's own
/// control script and only once at a time, and it never stops anything.
@MainActor
public final class ServiceKeeper {
    public enum State: Equatable, Sendable {
        case checking, waiting, starting, running(session: String), failed(Failure)
    }

    public struct Tools: Sendable {
        public var ask: @Sendable () async -> Answer
        /// `ctl.sh start`; nil when the script does not exist.
        public var start: @Sendable () async -> RunResult?
        /// Somebody else is starting or restarting the service right now.
        public var othersAtWork: @Sendable () async -> Bool
        public var portOwner: @Sendable () async -> String?
        public init(ask: @escaping @Sendable () async -> Answer, start: @escaping @Sendable () async -> RunResult?,
                    othersAtWork: @escaping @Sendable () async -> Bool, portOwner: @escaping @Sendable () async -> String?) {
            self.ask = ask; self.start = start; self.othersAtWork = othersAtWork; self.portOwner = portOwner
        }
    }

    public struct Times: Sendable {
        /// A release stops the service and starts it again. That long nobody interferes.
        public var grace: Duration = .seconds(8)
        public var others: Duration = .seconds(40)
        public var step: Duration = .milliseconds(400)
        public var settle: Duration = .seconds(6)
        public var startLimit = 60
        public var startsAllowed = 3
        public var startsWithin: TimeInterval = 600
        public init() {}
    }

    public private(set) var state: State = .checking { didSet { if state != oldValue { changed(state) } } }
    private let tools: Tools, times: Times, program: String, port: Int
    private let changed: @MainActor (State) -> Void
    private var running: Task<Void, Never>?
    private var starts: [Date] = []

    public init(program: String, port: Int, tools: Tools, times: Times = Times(), changed: @escaping @MainActor (State) -> Void) {
        self.program = program; self.port = port; self.tools = tools; self.times = times; self.changed = changed
    }

    public enum Reason: Sendable { case start, lost, wake, retry }

    /// All callers share one attempt.
    public func ensure(_ reason: Reason) async {
        if let running { return await running.value }
        let task = Task { await attempt(reason) }
        running = task
        await task.value
        running = nil
    }

    private func attempt(_ reason: Reason) async {
        if reason == .retry { starts = []; state = .checking }
        var answer = await tools.ask()
        // Right after waking up, or under load, one missing answer means nothing yet.
        if answer == .hanging {
            if case .running = state {} else { state = .waiting }
            answer = await poll(for: times.grace) { $0 != .hanging }
        }
        if answer == .silent {
            if reason == .lost || reason == .wake {
                state = .waiting
                answer = await poll(for: times.grace) { $0 != .silent }
            }
            if answer == .silent, await tools.othersAtWork() {
                state = .waiting
                answer = await poll(for: times.others) { $0 != .silent }
            }
        }
        switch answer {
        case .mach(let session): state = .running(session: session)
        case .foreign: state = .failed(.portTaken(port, by: await tools.portOwner()))
        case .hanging: state = .failed(.hanging)
        case .silent: await start()
        }
    }

    private func start() async {
        let now = Date()
        starts.removeAll { now.timeIntervalSince($0) > times.startsWithin }
        guard starts.count < times.startsAllowed else { state = .failed(.keepsStopping); return }
        starts.append(now)
        state = .starting
        guard let result = await tools.start() else { state = .failed(.noProgram(program)); return }
        // Whatever the script reports: what counts is who answers now.
        let answer = result.status == 0 && !result.timedOut ? await poll(for: times.settle) { if case .mach = $0 { true } else { $0 == .foreign } } : await tools.ask()
        switch answer {
        case .mach(let session): state = .running(session: session)
        case .foreign: state = .failed(.portTaken(port, by: await tools.portOwner()))
        case .hanging where !result.timedOut: state = .failed(.hanging)
        default:
            if result.timedOut { state = .failed(.tooSlow(times.startLimit)) } else {
                let line = result.output.split(whereSeparator: \.isNewline).last.map(String.init) ?? ""
                state = .failed(.didNotStart(line.count > 160 ? line.prefix(159) + "…" : line))
            }
        }
    }

    private func poll(for limit: Duration, until done: (Answer) -> Bool) async -> Answer {
        let clock = ContinuousClock(), end = clock.now + limit
        var answer = await tools.ask()
        while !done(answer), clock.now < end {
            try? await Task.sleep(for: times.step)
            answer = await tools.ask()
        }
        return answer
    }
}

/// Runs the program's own script. Its environment holds nothing beyond what the script needs.
public enum Control {
    public static func start(_ script: URL, limit: Int, path: String? = nil) async -> RunResult? {
        guard FileManager.default.isReadableFile(atPath: script.path) else { return nil }
        return await run("/bin/bash", [script.path, "start"], limit: limit, path: path)
    }

    /// A start or restart by somebody else, seen in the list of processes.
    public static func othersAtWork(_ script: URL) async -> Bool {
        guard let r = await run("/bin/ps", ["-axo", "command="], limit: 5) else { return false }
        return r.output.split(whereSeparator: \.isNewline).contains { line in
            line.contains(script.path) && ["start", "restart", "ui", "install"].contains { line.contains(script.lastPathComponent + " " + $0) }
        }
    }

    public static func portOwner(_ port: Int) async -> String? {
        guard let r = await run("/usr/sbin/lsof", ["-nP", "-iTCP:\(port)", "-sTCP:LISTEN", "-Fpc"], limit: 5) else { return nil }
        var pid = "", name = ""
        for line in r.output.split(whereSeparator: \.isNewline) {
            if line.hasPrefix("p"), pid.isEmpty { pid = String(line.dropFirst()) }
            if line.hasPrefix("c"), name.isEmpty { name = String(line.dropFirst()) }
        }
        return name.isEmpty ? nil : pid.isEmpty ? name : "\(name)，进程 \(pid)"
    }

    static func run(_ tool: String, _ arguments: [String], limit: Int, path: String? = nil) async -> RunResult? {
        // The output goes to a file: a pipe would stay open as long as a background child holds it.
        let out = FileManager.default.temporaryDirectory.appending(path: "mach-" + UUID().uuidString)
        guard FileManager.default.createFile(atPath: out.path, contents: nil, attributes: [.posixPermissions: 0o600]),
              let handle = try? FileHandle(forWritingTo: out) else { return nil }
        defer { try? FileManager.default.removeItem(at: out) }
        let p = Process()
        p.executableURL = URL(filePath: tool)
        p.arguments = arguments
        p.currentDirectoryURL = URL(filePath: "/")
        p.environment = ["HOME": NSHomeDirectory(), "PATH": path ?? "/usr/bin:/bin:/usr/sbin:/sbin", "LANG": "en_US.UTF-8"]
        p.standardInput = FileHandle.nullDevice
        p.standardOutput = handle
        p.standardError = handle
        let ended = AsyncStream<Void> { c in p.terminationHandler = { _ in c.yield(); c.finish() } }
        do { try p.run() } catch { return nil }
        let late = await withTaskGroup(of: Bool.self) { group in
            group.addTask { for await _ in ended { return false }; return false }
            group.addTask { (try? await Task.sleep(for: .seconds(limit))) != nil }
            let first = await group.next() ?? false
            group.cancelAll()
            return first
        }
        // Only this script itself is ended, never what it started.
        if late, p.isRunning { p.terminate() }
        try? handle.close()
        let text = (try? String(contentsOf: out, encoding: .utf8)) ?? ""
        return RunResult(status: late ? -1 : p.terminationStatus, output: text, timedOut: late)
    }
}

/// Asks the service. Never through a proxy, never with a stored cookie.
public struct Client: Sendable {
    private let bench: Workbench
    private let session: URLSession
    public init(_ bench: Workbench) {
        self.bench = bench
        let c = URLSessionConfiguration.ephemeral
        c.connectionProxyDictionary = [:]
        c.httpCookieStorage = nil
        c.urlCache = nil
        c.httpShouldSetCookies = false
        c.waitsForConnectivity = false
        session = URLSession(configuration: c)
    }

    public func get(_ path: String, timeout: TimeInterval) async throws -> (Data, Int) {
        var r = URLRequest(url: bench.url(path), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
        r.httpMethod = "GET"
        let (data, response) = try await session.data(for: r)
        return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
    }

    public func read(_ path: String) async -> Data? {
        guard let (data, status) = try? await get(path, timeout: 10), status == 200 else { return nil }
        return data
    }

    public func ask() async -> Answer {
        struct Hello: Decodable { var csrf: String; var ui: String }
        do {
            let (data, status) = try await get("/api/session", timeout: 4)
            guard status == 200, let hello = try? JSONDecoder().decode(Hello.self, from: data), hello.csrf.count == 64 else { return .foreign }
            // The token itself is not kept, only enough to notice that it changed.
            return .mach(session: Fingerprint.of(Data(hello.csrf.utf8), length: 12))
        } catch let e as URLError {
            switch e.code {
            case .cannotConnectToHost, .cannotFindHost, .networkConnectionLost: return .silent
            case .timedOut: return .hanging
            default: return .foreign
            }
        } catch { return .silent }
    }
}
