import CryptoKit
import Foundation

public enum Fingerprint {
    public static func of(_ data: Data, length: Int = 64) -> String {
        String(SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined().prefix(length))
    }

    /// The files the page is made of: what index.html asks for from its own service.
    public static func files(in html: String) -> [String] {
        let re = try! NSRegularExpression(pattern: ##"<(?:script|link)\b[^>]*?\b(?:src|href)="(/[^"#]+)""##)
        let all = re.matches(in: html, range: NSRange(html.startIndex..., in: html)).compactMap { Range($0.range(at: 1), in: html).map { String(html[$0]) } }
        return Array(Set(all)).sorted()
    }

    /// One value for the whole page. `nil` when a file could not be read: an unknown page is never called new.
    public static func page(read: @Sendable (String) async -> Data?) async -> String? {
        guard let index = await read("/") else { return nil }
        var all = of(index)
        for file in files(in: String(decoding: index, as: UTF8.self)) {
            guard let data = await read(file) else { return nil }
            all += "\n" + file + " " + of(data)
        }
        return of(Data(all.utf8))
    }
}

/// When the service came back with a newer page: reload by itself, or ask first.
public enum PageUpdate: Equatable, Sendable {
    case none, wait, offer, reload

    /// - loaded: the page in the window; - served: the page the service has now
    /// - unsent: text in a field that has not been sent; - idle: seconds since the last click or key in the page
    public static func step(loaded: String?, served: String?, unsent: Bool, idle: TimeInterval) -> PageUpdate {
        guard let served, loaded != served else { return .none }
        if unsent { return .offer }
        return idle < 5 ? .wait : .reload
    }
}

/// Unsent text of the page, kept over a restart of the app. The page itself drops anything older than a day.
public struct DraftStore: Sendable {
    public let file: URL
    public init(file: URL) { self.file = file }

    static let life: TimeInterval = 86_400
    static let limit = 2 * 1024 * 1024

    public func load(now: Date = .now) -> [String: String] {
        guard let written = try? FileManager.default.attributesOfItem(atPath: file.path)[.modificationDate] as? Date else { return [:] }
        guard now.timeIntervalSince(written) < Self.life else { try? FileManager.default.removeItem(at: file); return [:] }
        guard let data = try? Data(contentsOf: file), let all = try? JSONDecoder().decode([String: String].self, from: data) else { return [:] }
        return all
    }

    /// Only this user can read the file. With nothing unsent there is no file at all.
    public func save(_ all: [String: String]) throws {
        let fm = FileManager.default
        guard !all.isEmpty else {
            if fm.fileExists(atPath: file.path) { try fm.removeItem(at: file) }
            return
        }
        let data = try JSONEncoder().encode(all)
        guard data.count <= Self.limit else { return }
        try fm.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        let next = file.appendingPathExtension("tmp")
        try? fm.removeItem(at: next)
        guard fm.createFile(atPath: next.path, contents: data, attributes: [.posixPermissions: 0o600]) else { throw CocoaError(.fileWriteUnknown) }
        _ = try fm.replaceItemAt(file, withItemAt: next)
    }
}
