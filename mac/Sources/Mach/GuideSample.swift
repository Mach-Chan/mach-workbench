import AppKit
import MachCore
import WebKit

/// The workbench with the invented data of demo.mjs. It leaves nothing behind: neither files nor cookies nor a process.
@MainActor
final class GuideSample: WebWindow {
    private let demo: GuideDemo
    private var papers: [DocumentWindow] = []
    var ended: () -> Void = {}

    init(_ demo: GuideDemo, app: AppDelegate) async throws {
        self.demo = demo
        guard let rules = try await WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "sample-\(demo.bench.port)", encodedContentRuleList: demo.bench.contentRules) else {
            throw Settings.Problem(text: "访问限制未能生效。")
        }
        let store = WKWebsiteDataStore.nonPersistent(), outside = app.outside, bench = demo.bench
        func pane(_ kind: WebPane.Kind) -> WebPane {
            let p = WebPane(kind: kind, bench: bench, rules: rules, store: store, outside: outside)
            if let d = app.place.downloads { p.downloads = d }
            return p
        }
        super.init(pane: pane(.page), outside: outside, size: NSSize(width: 1280, height: 840), least: NSSize(width: 420, height: 420))
        window?.title = "Mach 示例"
        window?.center()
        self.pane.openDocument = { [weak self] url in
            let d = DocumentWindow(url, pane: pane(.document), outside: outside)
            d.ended = { [weak self] d in self?.papers.removeAll { $0 === d } }
            self?.papers.append(d)
        }
        self.pane.downloadEnded = { _, _ in }
        bar.say("示例数据均为虚构，关闭后自动删除。", actions: [ActionButton("结束示例") { [weak self] in self?.window?.close() }])
        self.pane.view.load(URLRequest(url: bench.page))
    }
    required init?(coder: NSCoder) { fatalError() }

    func end() {
        papers.forEach { $0.window?.close() }
        papers = []
        demo.end()
    }
    func windowWillClose(_ n: Notification) { end(); ended() }
}
