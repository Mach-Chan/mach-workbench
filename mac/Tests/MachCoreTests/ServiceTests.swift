import Foundation
import Testing
@testable import MachCore

/// A stand-in for the workbench program: a real bin/ctl.sh in a temporary folder. The files `up` and `foreign`
/// stand for what listens on the port, `starts` gets one line for every start.
private final class StandIn: Sendable {
    let dir: URL
    init(_ body: String?) throws {
        dir = FileManager.default.temporaryDirectory.appending(path: "mach-test-" + UUID().uuidString)
        try FileManager.default.createDirectory(at: dir.appending(path: "bin"), withIntermediateDirectories: true)
        if let body {
            let text = "#!/bin/bash\nD=\"$(cd \"$(dirname \"$0\")/..\" && pwd)\"\n[ \"$1\" = start ] || exit 2\necho start >> \"$D/starts\"\n" + body + "\n"
            try Data(text.utf8).write(to: script)
        }
    }
    deinit { try? FileManager.default.removeItem(at: dir) }
    var script: URL { dir.appending(path: "bin/ctl.sh") }
    func has(_ name: String) -> Bool { FileManager.default.fileExists(atPath: dir.appending(path: name).path) }
    func put(_ name: String, _ text: String = "") { try? Data(text.utf8).write(to: dir.appending(path: name)) }
    func remove(_ name: String) { try? FileManager.default.removeItem(at: dir.appending(path: name)) }
    var starts: Int { ((try? String(contentsOf: dir.appending(path: "starts"), encoding: .utf8)) ?? "").split(separator: "\n").count }
    var answer: Answer { has("foreign") ? .foreign : has("hang") ? .hanging : has("up") ? .mach(session: "s\(starts)") : .silent }
}

@MainActor private final class Seen { var states: [ServiceKeeper.State] = [] }

@MainActor private func keeper(_ s: StandIn, limit: Int = 5, seen: Seen = Seen(), others: @escaping @Sendable () async -> Bool = { false }) -> ServiceKeeper {
    var t = ServiceKeeper.Times()
    t.grace = .milliseconds(600); t.others = .milliseconds(1500); t.step = .milliseconds(40); t.settle = .milliseconds(800); t.startLimit = limit
    let script = s.script
    return ServiceKeeper(program: s.dir.path, port: 29299, tools: .init(
        ask: { s.answer }, start: { await Control.start(script, limit: limit) }, othersAtWork: others, portOwner: { "python3，进程 7" }),
        times: t) { seen.states.append($0) }
}

@Suite @MainActor struct ServiceTests {
    @Test func alreadyRunningIsLeftAlone() async throws {
        let s = try StandIn("touch \"$D/up\""); s.put("up")
        let k = keeper(s)
        await k.ensure(.start)
        #expect(k.state == .running(session: "s0") && s.starts == 0)
    }
    @Test func startsWhenNobodyAnswers() async throws {
        let s = try StandIn("touch \"$D/up\"; echo started"), seen = Seen()
        let k = keeper(s, seen: seen)
        await k.ensure(.start)
        #expect(k.state == .running(session: "s1") && s.starts == 1)
        #expect(seen.states == [.starting, .running(session: "s1")])
    }
    @Test func manyCallersOneStart() async throws {
        let s = try StandIn("sleep 0.3; touch \"$D/up\"")
        let k = keeper(s)
        async let a: Void = k.ensure(.start), b: Void = k.ensure(.lost), c: Void = k.ensure(.wake), d: Void = k.ensure(.retry)
        _ = await (a, b, c, d)
        #expect(s.starts == 1 && k.state == .running(session: "s1"))
    }
    @Test func aBackgroundChildThatHoldsTheOutputDoesNotBlock() async throws {
        let s = try StandIn("touch \"$D/up\"; sleep 4 & echo started")
        let k = keeper(s), t = ContinuousClock().now
        await k.ensure(.start)
        #expect(k.state == .running(session: "s1") && ContinuousClock().now - t < .seconds(2))
    }
    @Test func failureSaysWhatTheScriptSaid() async throws {
        let s = try StandIn("echo first; echo 'did not come up; see desk.log' >&2; exit 1")
        let k = keeper(s)
        await k.ensure(.start)
        #expect(k.state == .failed(.didNotStart("did not come up; see desk.log")))
        // 重试 works after the cause is gone
        s.put("up")
        await k.ensure(.retry)
        #expect(k.state == .running(session: "s1") && s.starts == 1)
    }
    @Test func portTaken() async throws {
        let s = try StandIn("exit 1"); s.put("foreign")
        let k = keeper(s)
        await k.ensure(.start)
        #expect(k.state == .failed(.portTaken(29299, by: "python3，进程 7")) && s.starts == 0)
        #expect(Failure.portTaken(29299, by: "python3，进程 7").text.contains("29299"))
    }
    @Test func portTakenWhileStarting() async throws {
        let s = try StandIn("touch \"$D/foreign\"; echo 'port is taken' >&2; exit 1")
        let k = keeper(s)
        await k.ensure(.start)
        #expect(k.state == .failed(.portTaken(29299, by: "python3，进程 7")))
    }
    @Test func slowStartIsWaitedFor() async throws {
        let s = try StandIn("sleep 1.2; touch \"$D/up\"")
        let k = keeper(s)
        await k.ensure(.start)
        #expect(k.state == .running(session: "s1"))
    }
    @Test func tooSlowIsSaid() async throws {
        let s = try StandIn("sleep 20")
        let k = keeper(s, limit: 1)
        await k.ensure(.start)
        #expect(k.state == .failed(.tooSlow(1)))
    }
    @Test func succeededScriptWithoutAService() async throws {
        let s = try StandIn("echo started")
        let k = keeper(s)
        await k.ensure(.start)
        #expect(k.state == .failed(.didNotStart("started")))
    }
    @Test func hangingServiceIsNotStartedAgain() async throws {
        let s = try StandIn("touch \"$D/up\""); s.put("hang")
        let k = keeper(s)
        await k.ensure(.start)
        #expect(k.state == .failed(.hanging) && s.starts == 0)
    }
    @Test func missingProgram() async throws {
        let s = try StandIn(nil)
        let k = keeper(s)
        await k.ensure(.start)
        #expect(k.state == .failed(.noProgram(s.dir.path)))
    }
    @Test func aRestartBySomebodyElseIsNotDisturbed() async throws {
        // The service is gone for a moment, as during a release, and comes back by itself.
        let s = try StandIn("touch \"$D/up\"")
        let k = keeper(s)
        let other = Task.detached { try? await Task.sleep(for: .milliseconds(300)); s.put("up") }
        await k.ensure(.lost)
        await other.value
        #expect(k.state == .running(session: "s0") && s.starts == 0)
    }
    @Test func aStartBySomebodyElseIsWaitedFor() async throws {
        let s = try StandIn("touch \"$D/up\"")
        let k = keeper(s, others: { true })
        let other = Task.detached { try? await Task.sleep(for: .milliseconds(900)); s.put("up") }
        await k.ensure(.start)
        await other.value
        #expect(k.state == .running(session: "s0") && s.starts == 0)
    }
    @Test func stoppedLaterIsStartedAgainButNotForever() async throws {
        let s = try StandIn("touch \"$D/up\"")
        let k = keeper(s)
        for i in 1...3 {
            s.remove("up")
            await k.ensure(.lost)
            #expect(s.starts == i && k.state == .running(session: "s\(i)"))
        }
        s.remove("up")
        await k.ensure(.lost)
        #expect(s.starts == 3 && k.state == .failed(.keepsStopping))
        await k.ensure(.retry)
        #expect(s.starts == 4 && k.state == .running(session: "s4"))
    }
    @Test func seesAScriptRunningElsewhere() async throws {
        let s = try StandIn("sleep 1.5")
        #expect(await !Control.othersAtWork(s.script))
        async let run = Control.start(s.script, limit: 5)
        try await Task.sleep(for: .milliseconds(400))
        #expect(await Control.othersAtWork(s.script))
        _ = await run
    }
}

@Suite struct PageUpdateTests {
    @Test func reloadsOnlyWhenNothingIsLost() {
        #expect(PageUpdate.step(loaded: "a", served: "a", unsent: false, idle: 99) == .none)
        #expect(PageUpdate.step(loaded: "a", served: nil, unsent: false, idle: 99) == .none)
        #expect(PageUpdate.step(loaded: "a", served: "b", unsent: true, idle: 99) == .offer)
        #expect(PageUpdate.step(loaded: "a", served: "b", unsent: false, idle: 1) == .wait)
        #expect(PageUpdate.step(loaded: "a", served: "b", unsent: false, idle: 6) == .reload)
        #expect(PageUpdate.step(loaded: nil, served: "b", unsent: false, idle: 6) == .reload)
    }
    @Test func filesOfThePage() {
        let html = ##"<script src="/shell.js"></script><link rel="icon" href="/favicon.svg" type="x"><link rel="stylesheet" href="/style.css"><script src="/app.js" defer></script><script src="/shell.js"></script><a href="/x"></a><use href="#i"/>"##
        #expect(Fingerprint.files(in: html) == ["/app.js", "/favicon.svg", "/shell.js", "/style.css"])
    }
    @Test func anyChangedFileIsANewPage() async {
        let html = #"<script src="/app.js"></script>"#
        func page(_ js: String?) async -> String? { await Fingerprint.page { $0 == "/" ? Data(html.utf8) : js.map { Data($0.utf8) } } }
        let a = await page("1"), b = await page("2"), again = await page("1"), broken = await page(nil)
        #expect(a != b && a == again && a != nil && broken == nil)
    }
}

@Suite struct DraftTests {
    @Test func keptPrivatelyForADay() throws {
        let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = DraftStore(file: dir.appending(path: "drafts.json"))
        #expect(store.load().isEmpty)
        try store.save(["mach.drafts.v1": "一段"])
        try store.save(["mach.drafts.v1": "两段"])
        #expect(store.load() == ["mach.drafts.v1": "两段"])
        #expect(try FileManager.default.attributesOfItem(atPath: store.file.path)[.posixPermissions] as? Int == 0o600)
        #expect(store.load(now: .now + 90_000).isEmpty && !FileManager.default.fileExists(atPath: store.file.path))
        try store.save(["a": "b"]); try store.save([:])
        #expect(!FileManager.default.fileExists(atPath: store.file.path))
    }
}
