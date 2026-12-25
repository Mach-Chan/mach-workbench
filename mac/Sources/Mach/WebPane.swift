import AppKit
import MachCore
import WebKit

/// What a web view of the app may do. Both kinds of windows use it: the workbench and its documents.
@MainActor
final class WebPane: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    enum Kind { case page, document }

    let kind: Kind
    let view: WKWebView
    private let bench: Workbench
    private let outside: Outside

    var openDocument: (URL) -> Void = { _ in }
    var openPage: (URL) -> Void = { _ in }
    var appeared: () -> Void = {}
    var loaded: () -> Void = {}
    var failed: (String) -> Void = { _ in }
    var crashed: () -> Void = {}
    var downloadStarted: () -> Void = {}
    var downloadEnded: (URL?, String) -> Void = { _, _ in }
    private var targets: [ObjectIdentifier: URL] = [:]
    var downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]

    init(kind: Kind, bench: Workbench, rules: WKContentRuleList, store: WKWebsiteDataStore, outside: Outside) {
        self.kind = kind
        self.bench = bench
        self.outside = outside
        let c = WKWebViewConfiguration()
        c.websiteDataStore = store
        c.userContentController.add(rules)
        c.preferences.javaScriptCanOpenWindowsAutomatically = false
        // This check asks a service on the internet about addresses.
        c.preferences.isFraudulentWebsiteWarningEnabled = false
        c.preferences.isElementFullscreenEnabled = false
        // Documents are only shown. Nothing written in one may run.
        c.defaultWebpagePreferences.allowsContentJavaScript = kind == .page
        view = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 840), configuration: c)
        super.init()
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = kind == .page
        view.allowsLinkPreview = false
        view.isInspectable = false
    }

    // MARK: where a click leads

    /// Returns true when the address belongs in this very view.
    private func stays(_ url: URL, newWindow: Bool) -> Bool {
        switch (bench.place(of: url), kind) {
        case (.page(let here), .page):
            if newWindow || here.host() != url.host() { openPage(here); return false }
            return true
        case (.page(let here), .document): openPage(here); return false
        case (.document(let here), .page): openDocument(here); return false
        case (.document(let here), .document):
            if newWindow || here.host() != url.host() { openDocument(here); return false }
            return true
        case (.outside(let there), _): outside.open(there); return false
        case (.refused, _): return false
        }
    }

    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, preferences: WKWebpagePreferences) async -> (WKNavigationActionPolicy, WKWebpagePreferences) {
        guard let url = action.request.url else { return (.cancel, preferences) }
        if action.shouldPerformDownload {
            guard case .document = bench.place(of: url) else { return (.cancel, preferences) }
            return (.download, preferences)
        }
        // A new window is decided in createWebViewWith. The workbench has no frames.
        guard let frame = action.targetFrame else { return (.allow, preferences) }
        guard frame.isMainFrame else { return (.cancel, preferences) }
        return (stays(url, newWindow: false) ? .allow : .cancel, preferences)
    }

    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { _ = stays(url, newWindow: true) }
        return nil
    }

    func webView(_ w: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        let http = response.response as? HTTPURLResponse
        if http?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") == true || !response.canShowMIMEType {
            return kind == .document || response.isForMainFrame ? .download : .cancel
        }
        if response.isForMainFrame, let status = http?.statusCode, status != 200 {
            failed(kind == .page ? "工作台页面无法打开，服务返回 \(status)。" : status == 404 ? "未找到该文件。" : "该文件无法打开，服务返回 \(status)。")
            return .cancel
        }
        return .allow
    }

    func webView(_ w: WKWebView, didCommit n: WKNavigation!) { appeared() }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { loaded() }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { report(e) }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { report(e) }
    private func report(_ e: Error) {
        let e = e as NSError
        // Cancelled, or turned into a download or another window: nothing went wrong.
        if e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled || e.domain == "WebKitErrorDomain" && e.code == 102 { return }
        failed("页面无法载入：\(e.localizedDescription)")
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { crashed() }

    // MARK: the page's own dialogs

    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo) async { _ = await outside.alert(m, kind: .message, over: w.window) }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo) async -> Bool { await outside.alert(m, kind: .question, over: w.window) != nil }
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt m: String, defaultText t: String?, initiatedByFrame f: WKFrameInfo) async -> String? { await outside.alert(m, kind: .text(t ?? ""), over: w.window) }
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo) async -> [URL]? {
        await outside.chooseFiles(several: p.allowsMultipleSelection, folders: p.allowsDirectories, over: w.window)
    }
    func webView(_ w: WKWebView, decideMediaCapturePermissionsFor o: WKSecurityOrigin, initiatedBy f: WKFrameInfo, type: WKMediaCaptureType) async -> WKPermissionDecision { .deny }

    // MARK: downloads

    func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self; downloadStarted() }
    func webView(_ w: WKWebView, navigationResponse r: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self; downloadStarted() }

    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String) async -> URL? {
        if let status = (r as? HTTPURLResponse)?.statusCode, status != 200 { downloadEnded(nil, status == 404 ? "未找到该文件。" : "下载失败，服务返回 \(status)。"); return nil }
        let to = Self.free(name, in: downloads)
        targets[ObjectIdentifier(d)] = to
        return to
    }
    func download(_ d: WKDownload, decidedPolicyForHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest) async -> WKDownload.RedirectPolicy {
        guard let url = newRequest.url, case .document = bench.place(of: url) else { return .cancel }
        return .allow
    }
    func downloadDidFinish(_ d: WKDownload) {
        guard let file = targets.removeValue(forKey: ObjectIdentifier(d)) else { return }
        if !outside.offscreen { DistributedNotificationCenter.default().post(name: .init("com.apple.DownloadFileFinished"), object: file.path) }
        downloadEnded(file, "已下载：\(file.lastPathComponent)")
    }
    func download(_ d: WKDownload, didFailWithError e: Error, resumeData: Data?) {
        guard targets.removeValue(forKey: ObjectIdentifier(d)) != nil else { return }
        downloadEnded(nil, "下载失败：\(e.localizedDescription)")
    }

    /// Never over a file that is already there, and never outside the folder.
    static func free(_ name: String, in folder: URL) -> URL {
        var clean = name.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
        while clean.hasPrefix(".") { clean.removeFirst() }
        if clean.isEmpty { clean = "未命名" }
        let ext = (clean as NSString).pathExtension, stem = (clean as NSString).deletingPathExtension
        var to = folder.appending(path: clean), n = 2
        while FileManager.default.fileExists(atPath: to.path) {
            to = folder.appending(path: "\(stem) \(n)" + (ext.isEmpty ? "" : "." + ext))
            n += 1
        }
        return to
    }
}
