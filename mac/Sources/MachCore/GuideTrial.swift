import Foundation

/// One submission through the same door as the page, and what became of it.
public struct GuideTrial: Sendable {
    public static let text = "请只回复一句：连接成功"

    public enum Stage: Int, Comparable, Sendable {
        case sending, delivered, accepted, answered
        public static func < (a: Stage, b: Stage) -> Bool { a.rawValue < b.rawValue }
    }
    public struct Progress: Equatable, Sendable {
        public var stage: Stage, answer: String?, refused = false
        public init(stage: Stage, answer: String? = nil, refused: Bool = false) { self.stage = stage; self.answer = answer; self.refused = refused }
    }
    public struct Problem: Error, Equatable { public let text: String }

    private let bench: Workbench, session: URLSession
    public init(_ bench: Workbench) {
        self.bench = bench
        let c = URLSessionConfiguration.ephemeral
        c.connectionProxyDictionary = [:]
        c.httpCookieStorage = nil
        c.httpShouldSetCookies = false
        c.urlCache = nil
        session = URLSession(configuration: c)
    }

    public static func newRequest() -> String { "desk-" + UUID().uuidString.lowercased() }

    /// The same request sent twice arrives once.
    public func submit(_ request: String) async throws {
        struct Hello: Decodable { var csrf: String }
        guard let (data, _) = try? await session.data(from: bench.url("/api/session")), let hello = try? JSONDecoder().decode(Hello.self, from: data) else {
            throw Problem(text: "工作台服务没有响应。")
        }
        var r = URLRequest(url: bench.url("/api/tasks"), timeoutInterval: 30)
        r.httpMethod = "POST"
        let origin = bench.origin.absoluteString
        for (k, v) in ["Content-Type": "application/json", "Origin": origin, "X-Desk-CSRF": hello.csrf, "Cookie": "desk_csrf=" + hello.csrf] { r.setValue(v, forHTTPHeaderField: k) }
        r.httpBody = try JSONSerialization.data(withJSONObject: ["requestId": request, "title": Self.text, "detail": ""])
        guard let (answer, response) = try? await session.data(for: r), let status = (response as? HTTPURLResponse)?.statusCode else { throw Problem(text: "提交没有送出。") }
        guard (200..<300).contains(status) else {
            let said = (try? JSONSerialization.jsonObject(with: answer) as? [String: Any])?["error"] as? String
            throw Problem(text: said ?? "工作台服务返回 \(status)。")
        }
    }

    private struct Snapshot: Decodable {
        struct Reply: Decodable { var body: String }
        struct Outcome: Decodable { var state: String; var text: String? }
        struct Sent: Decodable { var requestId: String?; var kind: String?; var title: String?; var state: String; var reply: Reply?; var result: Outcome? }
        struct Firstmate: Decodable { var canReceive: Bool?; var lock: String? }
        var submissions: [Sent]
        var firstmate: Firstmate?
    }

    public struct News: Equatable, Sendable {
        public var answered: Bool, session: GuideCheck.Session, mine: Progress?
    }

    public static func read(_ data: Data, request: String?) -> News? {
        guard let s = try? JSONDecoder().decode(Snapshot.self, from: data) else { return nil }
        let session: GuideCheck.Session = switch (s.firstmate?.canReceive, s.firstmate?.lock) {
        case (true?, _): .ready
        case (_, "held"?): .started
        case (_, nil): .unreadable
        default: .off
        }
        let mine = request.flatMap { id in s.submissions.first { $0.requestId == id } }.map(progress)
        return News(answered: s.submissions.contains { $0.reply != nil }, session: session, mine: mine)
    }

    private static func progress(_ s: Snapshot.Sent) -> Progress {
        guard let body = s.reply?.body else { return Progress(stage: .delivered) }
        if s.state == "refused" { return Progress(stage: .answered, answer: body, refused: true) }
        if let words = answer(in: body) { return Progress(stage: .answered, answer: words) }
        // Accepted first and carried out by somebody else: the answer comes with the result.
        if let r = s.result, r.state != "doing", let t = r.text, !t.isEmpty { return Progress(stage: .answered, answer: t, refused: r.state == "failed") }
        return Progress(stage: .accepted)
    }

    /// “接单 task=… 答复：连接成功” → “连接成功”. Only accepted: nil.
    static func answer(in body: String) -> String? {
        if let at = body.range(of: "答复：") ?? body.range(of: "答复:") {
            let t = body[at.upperBound...].trimmingCharacters(in: .whitespacesAndNewlines)
            return t.isEmpty ? nil : t
        }
        if body.range(of: "^\\s*接单", options: .regularExpression) != nil { return nil }
        return body.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    public func news(_ request: String?) async -> News? {
        guard let (data, status) = try? await Client(bench).get("/api/snapshot?fresh=1", timeout: 20), status == 200 else { return nil }
        return Self.read(data, request: request)
    }
}

/// A port on this computer that nobody listens on.
public enum GuidePort {
    public static func free(_ ports: some Sequence<Int>) -> Int? { ports.first(where: isFree) }

    public static func isFree(_ port: Int) -> Bool {
        let s = socket(AF_INET, SOCK_STREAM, 0)
        guard s >= 0 else { return false }
        defer { close(s) }
        var yes: Int32 = 1
        setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout<Int32>.size))
        var a = sockaddr_in()
        a.sin_family = sa_family_t(AF_INET)
        a.sin_port = in_port_t(port).bigEndian
        a.sin_addr.s_addr = inet_addr("127.0.0.1")
        return withUnsafePointer(to: &a) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(s, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) } } == 0
    }
}

/// The sample of demo.mjs. It ends with the app, however the app ends: the small shell around it waits for the
/// other end of its input to close.
public final class GuideDemo: @unchecked Sendable {
    public let bench: Workbench
    private let process = Process(), input = Pipe(), log: URL

    static let keeper = """
    exec 3<&0
    "$1" "$2" "$3" 3<&- </dev/null & p=$!
    ( read -r _ <&3; kill "$p" 2>/dev/null ) & r=$!
    wait "$p"; s=$?
    kill "$r" 2>/dev/null
    exit $s
    """

    public init?(program: URL, node: String, port: Int, environment: [String: String]) {
        guard let bench = Workbench("http://127.0.0.1:\(port)") else { return nil }
        self.bench = bench
        log = FileManager.default.temporaryDirectory.appending(path: "mach-demo-\(UUID().uuidString).log")
        guard FileManager.default.createFile(atPath: log.path, contents: nil, attributes: [.posixPermissions: 0o600]), let handle = try? FileHandle(forWritingTo: log) else { return nil }
        process.executableURL = URL(filePath: "/bin/bash")
        process.arguments = ["-c", Self.keeper, "mach-demo", node, program.appending(path: "demo.mjs").path, String(port)]
        process.currentDirectoryURL = program
        process.environment = environment
        process.standardInput = input
        process.standardOutput = handle
        process.standardError = handle
        do { try process.run() } catch { try? FileManager.default.removeItem(at: log); return nil }
    }

    public var running: Bool { process.isRunning }

    /// nil when it answers, otherwise what it said.
    public func ready(within limit: Duration = .seconds(15)) async -> String? {
        let clock = ContinuousClock(), end = clock.now + limit, client = Client(bench)
        while clock.now < end, process.isRunning {
            if case .mach = await client.ask() { return nil }
            try? await Task.sleep(for: .milliseconds(120))
        }
        return (try? String(contentsOf: log, encoding: .utf8)) ?? ""
    }

    /// The script removes its data itself. It gets the time for that.
    public func end() {
        try? input.fileHandleForWriting.close()
        try? FileManager.default.removeItem(at: log)
    }
}
