import CryptoKit
import Foundation

/// One question that waits for the user.
public struct Question: Equatable, Sendable {
    public let key: String
    public let title: String
    /// What is asked, in one line. Empty when the record says nothing beyond the title.
    public let words: String
    public let asked: Date?
    /// The same question under its earlier names: a worker's question that became a held task.
    public let earlier: [String]
    public let earlierKeys: [String]
    /// A task can be asked something new under the same key and even the same time, so the wording is part of it.
    public let id: String

    public init(key: String, title: String, reason: String, asked: Date?, related: [(key: String, reason: String)] = []) {
        self.key = key
        self.title = Self.tidy(title).isEmpty ? key : Self.tidy(title)
        self.words = Self.ask(reason)
        self.asked = asked
        self.id = Self.identity(key, reason)
        self.earlier = related.map { Self.identity($0.key, $0.reason) }
        self.earlierKeys = related.map(\.key)
    }

    static func identity(_ key: String, _ reason: String) -> String {
        let one = reason.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        return Fingerprint.of(Data((key + "\n" + one).utf8), length: 16)
    }

    /// The page lists a marked question by the text after 【问题】; anything else by its first line.
    static func ask(_ reason: String) -> String {
        var text = Substring(reason)
        if let mark = text.range(of: #"【\s*问题\s*】"#, options: .regularExpression) {
            text = text[mark.upperBound...]
            if let next = text.range(of: #"【\s*(选项[^】]*|建议|背景|资料|问题)\s*】"#, options: .regularExpression) {
                text = text[..<next.lowerBound]
            }
        } else {
            text = text.drop(while: \.isWhitespace)
            text = text.prefix(while: { !$0.isNewline })
        }
        return clip(tidy(text.split(whereSeparator: \.isWhitespace).joined(separator: " ")), 140)
    }

    static func tidy(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }

    static func clip(_ s: String, _ n: Int) -> String { s.count > n ? s.prefix(n - 1) + "…" : s }
}

/// What the snapshot of the service says about 待我处理, counted the way the page counts it.
public struct Reading: Equatable, Sendable {
    public let questions: [Question]
    /// False when a source could not be read. A question may then be missing without having been answered.
    public let complete: Bool
    /// The number beside 待我处理. `nil` is the page's “—”: not known, which is not the same as none.
    public let number: Int?

    public init(questions: [Question], complete: Bool, number: Int?) {
        self.questions = questions; self.complete = complete; self.number = number
    }

    private struct Snapshot: Decodable {
        struct Source: Decodable { var ok: Bool? }
        struct Related: Decodable { var task: String?; var key: String?; var text: String? }
        struct Card: Decodable {
            var key: String?, id: String?, title: String?, reason: String?, source: String?, origin: String?
            var holdSetAt: String?, updatedAt: String?, since: String?
            var related: [Related]?
        }
        struct Alert: Decodable { var complete: Bool? }
        var schema: String?
        var mine: [Card]
        var degraded: [String]?
        var sources: [String: Source]?
        var answered: [Card]?
        var alert: Alert?
    }

    public init?(snapshot data: Data) {
        guard let s = try? JSONDecoder().decode(Snapshot.self, from: data), s.schema?.hasPrefix("mach-snapshot.") == true else { return nil }
        let failed = Set((s.sources ?? [:]).filter { $0.value.ok == false }.map(\.key)).union(s.degraded ?? [])
        var cards = s.mine.filter { $0.key != nil }
        // A worker's question whose task has a held task of its own is shown inside that one.
        let hosts = Set((cards + (s.answered ?? [])).filter { $0.key?.hasPrefix("fm:") == true }.compactMap(\.origin))
        cards.removeAll { $0.key!.hasPrefix("lane:") && hosts.contains($0.id ?? "") }
        questions = cards.map { c in
            Question(key: c.key!, title: c.title ?? "", reason: c.reason ?? "", asked: Self.date(c.holdSetAt ?? c.updatedAt ?? c.since),
                     related: (c.related ?? []).compactMap { r in r.task.map { ("lane:\($0):\(r.key ?? "")", r.text ?? "") } })
        }
        complete = s.alert?.complete ?? failed.isEmpty
        number = failed.contains("backlog") || failed.contains("lanes") ? nil : questions.count
    }

    static func date(_ text: String?) -> Date? {
        guard let text else { return nil }
        if let d = try? Date(text, strategy: .iso8601) { return d }
        return try? Date(text, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true))
    }
}

/// Decides when a question is news. Remembers which ones were there before, as fingerprints without any text.
public struct Announcer: Codable, Equatable, Sendable {
    public enum Notice: Equatable, Sendable {
        case one(Question)
        case several([Question])
    }

    private var known: [String: Date] = [:]
    private var began: Date?
    /// Set once every source has been read. Until then an old question may turn up late.
    private var settled = false

    public init() {}

    /// `quiet`: the user sees the list right now, or has switched notifications off.
    public mutating func take(_ r: Reading, at now: Date, quiet: Bool) -> Notice? {
        let first = began ?? now
        let starting = began == nil
        began = first
        var news: [Question] = []
        for q in r.questions {
            let seen = known[q.id] != nil || q.earlier.contains { known[$0] != nil }
            let old = starting || !settled && (q.asked.map { $0 < first } ?? true)
            if !seen && !old { news.append(q) }
            // Once a day is enough to tell which entries are still in use.
            if known[q.id].map({ now.timeIntervalSince($0) > 86_400 }) ?? true { known[q.id] = now }
        }
        if r.complete { settled = true }
        // A source that cannot be read hides questions for a while, so entries are kept long after they are gone.
        known = known.filter { now.timeIntervalSince($0.value) < 30 * 86_400 }
        if quiet || news.isEmpty { return nil }
        return news.count == 1 ? .one(news[0]) : .several(news)
    }
}

extension Announcer.Notice {
    public var title: String {
        switch self {
        case .one(let q): q.title
        case .several(let all): "\(all.count) 个新问题等你处理"
        }
    }
    public var body: String {
        switch self {
        case .one(let q): q.words.isEmpty || q.words == q.title ? "等你答复" : q.words
        case .several(let all): all.prefix(4).map(\.title).joined(separator: "\n") + (all.count > 4 ? "\n……" : "")
        }
    }
    /// The question a click opens; several open the list.
    public var key: String? { if case .one(let q) = self { q.key } else { nil } }
}
