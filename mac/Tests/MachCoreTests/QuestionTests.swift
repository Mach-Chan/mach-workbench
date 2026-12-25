import Foundation
import Testing
@testable import MachCore

private let start = Date(timeIntervalSince1970: 1_798_000_000)
private func q(_ key: String, _ reason: String = "甲还是乙？", asked: TimeInterval = 100, related: [(key: String, reason: String)] = []) -> Question {
    Question(key: key, title: "标题 " + key, reason: reason, asked: start + asked, related: related)
}
private func r(_ all: Question..., complete: Bool = true) -> Reading { Reading(questions: all, complete: complete, number: all.count) }
private func keys(_ n: Announcer.Notice?) -> [String] {
    switch n { case nil: []; case .one(let q): [q.key]; case .several(let all): all.map(\.key) }
}

@Suite struct AnnouncerTests {
    @Test func whatExistsAtTheFirstStartIsNoNews() {
        var a = Announcer()
        #expect(a.take(r(q("fm:a"), q("fm:b")), at: start, quiet: false) == nil)
        #expect(a.take(r(q("fm:a"), q("fm:b")), at: start + 20, quiet: false) == nil)
        #expect(keys(a.take(r(q("fm:a"), q("fm:c")), at: start + 40, quiet: false)) == ["fm:c"])
        #expect(a.take(r(q("fm:a"), q("fm:c")), at: start + 60, quiet: false) == nil)
    }
    @Test func severalBecomeOne() {
        var a = Announcer()
        _ = a.take(r(), at: start, quiet: false)
        let n = a.take(r(q("fm:a"), q("fm:b"), q("lane:c:x")), at: start + 20, quiet: false)
        #expect(keys(n).count == 3 && n?.title == "3 个新问题等你处理" && n?.key == nil)
    }
    @Test func nothingWhileLookingAndNothingLaterEither() {
        var a = Announcer()
        _ = a.take(r(), at: start, quiet: false)
        #expect(a.take(r(q("fm:a")), at: start + 20, quiet: true) == nil)
        #expect(a.take(r(q("fm:a")), at: start + 40, quiet: false) == nil)
    }
    @Test func newWordingUnderTheSameKeyIsANewQuestion() {
        var a = Announcer()
        _ = a.take(r(q("fm:a", "合入吗？")), at: start, quiet: false)
        #expect(a.take(r(q("fm:a", " 合入吗？\n")), at: start + 20, quiet: false) == nil)
        #expect(keys(a.take(r(q("fm:a", "什么时候发布？")), at: start + 40, quiet: false)) == ["fm:a"])
    }
    @Test func aWorkersQuestionThatBecomesAHeldTaskIsNotAnnouncedTwice() {
        var a = Announcer()
        _ = a.take(r(), at: start, quiet: false)
        #expect(keys(a.take(r(q("lane:w:k", "分批补还是一次补？")), at: start + 20, quiet: false)) == ["lane:w:k"])
        let held = q("fm:plan", "【问题】分批补还是一次补？【选项A】分批", related: [("lane:w:k", "分批补还是一次补？")])
        #expect(a.take(r(held), at: start + 40, quiet: false) == nil)
        #expect(a.take(r(held), at: start + 60, quiet: false) == nil)
    }
    @Test func aSourceThatFailsForAWhileAnnouncesNothingAgain() {
        var a = Announcer()
        _ = a.take(r(q("fm:a"), q("lane:b:x")), at: start, quiet: false)
        #expect(a.take(r(q("fm:a"), complete: false), at: start + 20, quiet: false) == nil)
        #expect(a.take(r(q("fm:a"), q("lane:b:x")), at: start + 40, quiet: false) == nil)
    }
    @Test func aFirstReadingWithGapsDoesNotTurnOldQuestionsIntoNews() {
        var a = Announcer()
        _ = a.take(r(q("fm:a", asked: -500), complete: false), at: start, quiet: false)
        // turns up late, but was asked before the first start; the other one is new
        #expect(keys(a.take(r(q("fm:a", asked: -500), q("lane:b:x", asked: -900), q("fm:n", asked: 5)), at: start + 20, quiet: false)) == ["fm:n"])
        #expect(keys(a.take(r(q("fm:old", asked: -900)), at: start + 40, quiet: false)) == ["fm:old"])
    }
    @Test func rememberedOverARestartWithoutAnyText() throws {
        var a = Announcer()
        _ = a.take(r(q("fm:secret-task", "机密内容")), at: start, quiet: false)
        let data = try JSONEncoder().encode(a)
        #expect(!String(decoding: data, as: UTF8.self).contains("secret") && !String(decoding: data, as: UTF8.self).contains("机密"))
        var b = try JSONDecoder().decode(Announcer.self, from: data)
        #expect(keys(b.take(r(q("fm:secret-task", "机密内容"), q("fm:n")), at: start + 9000, quiet: false)) == ["fm:n"])
    }
}

@Suite struct ReadingTests {
    func snapshot(_ mine: String, degraded: String = "[]", sources: String = "{}", complete: Bool = true, answered: String = "[]") -> Reading? {
        Reading(snapshot: Data(#"{"schema":"mach-snapshot.v2","mine":\#(mine),"answered":\#(answered),"degraded":\#(degraded),"sources":\#(sources),"alert":{"complete":\#(complete)}}"#.utf8))
    }
    @Test func numberIsWhatThePageShows() {
        let two = #"[{"key":"fm:a","title":"甲"},{"key":"lane:b:k","id":"b","title":"乙","reason":"选哪个"}]"#
        #expect(snapshot(two)?.number == 2)
        #expect(snapshot("[]")?.number == 0)
        // The page shows “—” only when the list itself could not be read.
        #expect(snapshot(two, degraded: #"["lanes"]"#, complete: false)?.number == nil)
        #expect(snapshot(two, sources: #"{"backlog":{"ok":false}}"#, complete: false)?.number == nil)
        let rules = snapshot(two, degraded: #"["rules","lanes:x.status: EISDIR"]"#, complete: false)
        #expect(rules?.number == 2 && rules?.complete == false)
    }
    @Test func aWorkersQuestionInsideItsHeldTaskCountsOnce() {
        #expect(snapshot(#"[{"key":"fm:plan","origin":"w","title":"甲"},{"key":"lane:w:k","id":"w","title":"乙"}]"#)?.number == 1)
        #expect(snapshot(#"[{"key":"lane:w:k","id":"w","title":"乙"}]"#, answered: #"[{"key":"fm:plan","origin":"w","title":"甲"}]"#)?.number == 0)
    }
    @Test func somethingElseIsNoSnapshot() {
        #expect(Reading(snapshot: Data("{}".utf8)) == nil && Reading(snapshot: Data("<html>".utf8)) == nil)
    }
    @Test func relatedQuestionsAndTimes() {
        let x = snapshot(#"[{"key":"fm:p","title":"甲","reason":"r","holdSetAt":"2026-12-25T07:00:00Z","related":[{"task":"w","key":"k","text":"原话"}]},{"key":"fm:q","since":"2026-12-25"}]"#)
        #expect(x?.questions[0].earlier == [Question(key: "lane:w:k", title: "", reason: "原话", asked: nil).id])
        #expect(x?.questions[0].asked == Date(timeIntervalSince1970: 1_798_182_000))
    }
    @Test func wordsOfAQuestion() {
        #expect(Question.ask("待定：【问题】默认带二维码吗？\n【选项A】带：能扫\n【建议】A") == "默认带二维码吗？")
        #expect(Question.ask("\n 要不要合入？\n第二行") == "要不要合入？")
        #expect(Question.ask(String(repeating: "长", count: 300)).count == 140)
        let n = Announcer.Notice.one(Question(key: "fm:a", title: "分享海报", reason: "【问题】默认带二维码吗？", asked: nil))
        #expect(n.title == "分享海报" && n.body == "默认带二维码吗？" && n.key == "fm:a")
    }
}
