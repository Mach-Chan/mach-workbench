import Foundation

/// Runs one program for the guide and hands its output on line by line. The environment is written here and
/// nowhere else: an app does not get the one of the shell.
public struct GuideRunner: Sendable {
    public var environment: [String: String]
    public init(environment: [String: String]) { self.environment = environment }

    /// nil when the program could not be started at all.
    public func run(_ tool: String, _ arguments: [String], in folder: URL? = nil, limit: Double,
                    line: (@Sendable (String) -> Void)? = nil) async -> RunResult? {
        // A file, not a pipe: a pipe stays open as long as a child in the background holds it.
        let out = FileManager.default.temporaryDirectory.appending(path: "mach-guide-" + UUID().uuidString)
        guard FileManager.default.createFile(atPath: out.path, contents: nil, attributes: [.posixPermissions: 0o600]),
              let handle = try? FileHandle(forWritingTo: out) else { return nil }
        defer { try? FileManager.default.removeItem(at: out) }
        let p = Process()
        p.executableURL = URL(filePath: tool)
        p.arguments = arguments
        p.currentDirectoryURL = folder ?? URL(filePath: "/")
        p.environment = environment
        p.standardInput = FileHandle.nullDevice
        p.standardOutput = handle
        p.standardError = handle
        do { try p.run() } catch { return nil }
        let job = Job(p)
        return await withTaskCancellationHandler {
            let clock = ContinuousClock(), end = clock.now + .seconds(limit)
            var said = 0, late = false, growing = ""
            func tell(all: Bool) {
                guard let line else { return }
                let data = (try? Data(contentsOf: out)) ?? Data(), lines = Self.lines(of: data)
                // The last line may still be growing.
                let ready = all ? lines.count : max(0, lines.count - 1)
                while said < ready { line(lines[said]); said += 1 }
                // A progress rewrites its line and ends it only when it is done. That one is told as it goes.
                if !all, let last = lines.last, last != growing, let open = data.split(separator: 10, omittingEmptySubsequences: false).last, open.contains(13) { growing = last; line(last) }
            }
            while p.isRunning {
                if clock.now >= end { late = true; p.terminate(); break }
                if Task.isCancelled { p.terminate() }
                try? await Task.sleep(for: .milliseconds(40))
                if Task.isCancelled { await Self.pause(40) }
                tell(all: false)
            }
            // A program that was asked to end gets a moment to clean up behind itself.
            for _ in 0..<50 where p.isRunning { await Self.pause(40) }
            if p.isRunning { kill(p.processIdentifier, SIGKILL); p.waitUntilExit() }
            tell(all: true)
            try? handle.close()
            let text = Self.lines(of: (try? Data(contentsOf: out)) ?? Data()).joined(separator: "\n")
            return RunResult(status: late ? -1 : p.terminationStatus, output: text, timedOut: late)
        } onCancel: { job.end() }
    }

    private final class Job: @unchecked Sendable {
        private let process: Process
        init(_ p: Process) { process = p }
        func end() { if process.isRunning { process.terminate() } }
    }

    /// A pause that a cancelled task gets as well.
    private static func pause(_ ms: Int) async {
        await withCheckedContinuation { c in DispatchQueue.global().asyncAfter(deadline: .now() + .milliseconds(ms)) { c.resume() } }
    }

    /// Without colours, and of a line that rewrites itself (a progress) only what it says last.
    public static func lines(of data: Data) -> [String] {
        String(decoding: data, as: UTF8.self)
            .replacingOccurrences(of: "\u{1B}\\[[0-9;?]*[A-Za-z]", with: "", options: .regularExpression)
            .split(separator: "\n", omittingEmptySubsequences: true)
            .map { $0.split(separator: "\r").last.map(String.init) ?? "" }
            .filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
    }

    /// A progress as git writes it: “Receiving objects:  45% (9/20)”.
    public static func percent(in data: Data) -> Int? {
        let text = String(decoding: data.suffix(400), as: UTF8.self)
        guard let hit = text.matches(of: /Receiving objects:\s+(\d+)%/).last else { return nil }
        return Int(hit.1)
    }

    /// For a line of the shell.
    public static func quoted(_ text: String) -> String {
        if text.range(of: "^[A-Za-z0-9_./~+:@%-]+$", options: .regularExpression) != nil { return text }
        return "'" + text.replacingOccurrences(of: "'", with: "'\\''") + "'"
    }
}
