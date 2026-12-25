import Foundation

/// The address of the workbench, and which other addresses belong to it.
public struct Workbench: Equatable, Sendable {
    public let origin: URL
    public let port: Int

    public enum Place: Equatable, Sendable {
        case page(URL)      // the workbench page itself, any route of it
        case document(URL)  // a report or an original it serves
        case outside(URL)   // belongs in the default browser
        case refused        // never opened
    }

    /// Only a plain http address on this computer is accepted: the page and its cookie never leave it.
    public init?(_ text: String) {
        guard let parts = URLComponents(string: text.trimmingCharacters(in: .whitespacesAndNewlines)),
              parts.scheme?.lowercased() == "http", parts.user == nil, parts.password == nil,
              let host = parts.host?.lowercased(), Self.hosts.contains(host),
              ["", "/"].contains(parts.path), parts.query == nil, parts.fragment == nil,
              let port = parts.port, (1...65535).contains(port),
              let origin = URL(string: "http://\(host):\(port)") else { return nil }
        self.origin = origin
        self.port = port
    }

    private static let hosts: Set<String> = ["127.0.0.1", "localhost"]

    public var page: URL { origin.appending(path: "/") }

    public func url(_ path: String) -> URL { URL(string: path, relativeTo: origin)!.absoluteURL }

    public func place(of url: URL) -> Place {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: true),
              let scheme = parts.scheme?.lowercased() else { return .refused }
        if scheme == "mailto" { return .outside(url) }
        guard scheme == "http" || scheme == "https", let host = parts.host?.lowercased(), !host.isEmpty,
              parts.user == nil, parts.password == nil else { return .refused }
        guard scheme == "http", Self.hosts.contains(host), parts.port ?? 80 == port else { return .outside(url) }
        // Both names mean this service. One of them keeps one cookie and one storage.
        var same = parts
        same.scheme = "http"
        same.host = origin.host()
        guard let here = same.url else { return .refused }
        return ["", "/", "/index.html"].contains(parts.path) ? .page(here) : .document(here)
    }

    /// Everything but the workbench is blocked inside the web view, whatever asks for it.
    public var contentRules: String {
        let base = origin.absoluteString.replacingOccurrences(of: ".", with: "\\.")
        let rules: [[String: Any]] = [
            ["trigger": ["url-filter": ".*"], "action": ["type": "block"]],
            ["trigger": ["url-filter": "^" + base + "/"], "action": ["type": "ignore-previous-rules"]],
            ["trigger": ["url-filter": "^data:"], "action": ["type": "ignore-previous-rules"]],
            ["trigger": ["url-filter": "^blob:"], "action": ["type": "ignore-previous-rules"]],
        ]
        let data = try! JSONSerialization.data(withJSONObject: rules, options: [.sortedKeys])
        return String(decoding: data, as: UTF8.self)
    }

    /// The route that shows one question, or the list when no key is given.
    public static func route(to key: String?) -> String {
        guard let key, let safe = key.addingPercentEncoding(withAllowedCharacters: unreserved) else { return "#/inbox" }
        return "#/inbox/" + safe
    }
    private static let unreserved = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
}
