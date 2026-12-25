import Foundation
import Testing
@testable import MachCore

@Suite struct WorkbenchTests {
    let bench = Workbench("http://127.0.0.1:18924")!

    @Test(arguments: [
        "https://127.0.0.1:18924", "http://example.com:18924", "http://0.0.0.0:18924", "http://127.0.0.1", "http://127.0.0.1:0",
        "http://me@127.0.0.1:18924", "http://127.0.0.1:18924/x", "http://127.0.0.1:18924/?a=1", "file:///etc", "", "127.0.0.1:18924",
        "http://127.0.0.1.example.com:18924",
    ]) func addressMustBeThisComputer(_ text: String) { #expect(Workbench(text) == nil) }

    @Test(arguments: ["http://127.0.0.1:18924/", " http://localhost:18924\n"]) func addressAccepted(_ text: String) { #expect(Workbench(text)?.port == 18924) }

    @Test(arguments: ["http://127.0.0.1:18924/", "http://127.0.0.1:18924/#/inbox/fm%3Aa", "http://localhost:18924/index.html", "http://LOCALHOST:18924"])
    func page(_ text: String) {
        guard case .page(let url) = bench.place(of: URL(string: text)!) else { Issue.record("not the page: \(text)"); return }
        #expect(url.host() == "127.0.0.1")
    }

    @Test func documentKeepsItsAddress() {
        let u = "/api/artifact?task=a-1&file=sub%2F%E8%A1%A8.xlsx"
        #expect(bench.place(of: URL(string: "http://localhost:18924" + u)!) == .document(URL(string: "http://127.0.0.1:18924" + u)!))
    }

    @Test(arguments: [
        "https://example.com/a", "http://127.0.0.1:4387/session/1", "https://127.0.0.1:18924/", "http://127.0.0.1.example.com:18924/",
        "http://localhost.example.com:18924/", "mailto:a@example.com", "http://127.0.0.1/",
    ]) func outside(_ text: String) { #expect(bench.place(of: URL(string: text)!) == .outside(URL(string: text)!)) }

    @Test(arguments: [
        "http://127.0.0.1:18924@example.com/", "https://user:pw@example.com/", "file:///etc/passwd", "javascript:alert(1)",
        "data:text/html,x", "x-apple.systempreferences:", "about:blank", "ssh://example.com", "http:///x",
    ]) func refused(_ text: String) { #expect(bench.place(of: URL(string: text)!) == .refused) }

    @Test func rulesBlockEverythingElse() throws {
        let rules = try #require(try JSONSerialization.jsonObject(with: Data(bench.contentRules.utf8)) as? [[String: [String: String]]])
        #expect(rules[0]["action"]?["type"] == "block" && rules[0]["trigger"]?["url-filter"] == ".*")
        let own = try NSRegularExpression(pattern: rules[1]["trigger"]!["url-filter"]!)
        func hit(_ s: String) -> Bool { own.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil }
        #expect(hit("http://127.0.0.1:18924/app.js"))
        #expect(!hit("http://127.0.0.1:189240/app.js") && !hit("http://127a0.0.1:18924/") && !hit("https://e.com/http://127.0.0.1:18924/"))
    }

    @Test func routes() {
        #expect(Workbench.route(to: "lane:a-1:key.2") == "#/inbox/lane%3Aa-1%3Akey.2")
        #expect(Workbench.route(to: nil) == "#/inbox")
        #expect(Workbench.route(to: "x'); alert(1)//?new=1") == "#/inbox/x%27%29%3B%20alert%281%29%2F%2F%3Fnew%3D1")
    }
}

@Suite struct SettingsTests {
    @Test func firstStartWritesTheFile() throws {
        let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let built = dir.appending(path: "built.json"), file = dir.appending(path: "Mach/settings.json")
        try Data(#"{"address":"http://127.0.0.1:18924","program":"/opt/desk/app"}"#.utf8).write(to: built)
        let s = try Settings.load(from: file, builtWith: built)
        #expect(s.control.path == "/opt/desk/app/bin/ctl.sh" && s.log.path == "/opt/desk/app/var/desk.log")
        // Later the file counts, not what the app was built with.
        try Data(#"{"address":"http://127.0.0.1:29280","program":"/else"}"#.utf8).write(to: file)
        #expect(try Settings.load(from: file, builtWith: built).workbench.port == 29280)
    }
    @Test func mistakesAreNamed() {
        for (text, word) in [("{", "格式"), (#"{"address":"https://example.com","program":"/a"}"#, "地址"), (#"{"address":"http://127.0.0.1:1","program":"a"}"#, "程序位置")] {
            do { _ = try Settings.read(Data(text.utf8)); Issue.record("accepted \(text)") } catch { #expect((error as? Settings.Problem)?.text.contains(word) == true) }
        }
    }
}
