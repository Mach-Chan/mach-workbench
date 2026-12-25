import AppKit
import MachCore
import UserNotifications

/// Everything the app does outside its own memory and web view. The off-screen test mode replaces it, so that
/// a test never shows a window, a number, a notification or a question on the user's screen.
@MainActor
protocol Outside: AnyObject {
    var offscreen: Bool { get }
    func show(_ window: NSWindow)
    func number(_ text: String?)
    func open(_ url: URL)
    func reveal(_ file: URL)
    func announce(_ notice: Announcer.Notice)
    func withdraw(except keys: Set<String>)
    func askForNotifications()
    func notificationsAllowed() async -> Bool?
    func alert(_ text: String, kind: DialogKind, over window: NSWindow?) async -> String?
    func chooseFiles(several: Bool, folders: Bool, over window: NSWindow?) async -> [URL]?
    func tick()
    /// Seconds without any input on this computer.
    var idle: TimeInterval { get }
    func isInFront(_ window: NSWindow) -> Bool
    /// What the system wants a double click at the top of a window to do.
    var topClick: TopClick { get }
}

enum DialogKind: Equatable { case message, question, text(String) }

@MainActor
final class RealOutside: NSObject, Outside, UNUserNotificationCenterDelegate {
    let offscreen = false
    var topClick: TopClick { TopClick(action: UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick"), older: UserDefaults.standard.bool(forKey: "AppleMiniaturizeOnDoubleClick")) }
    var opened: (String?) -> Void = { _ in }
    private var center: UNUserNotificationCenter { .current() }

    func show(_ window: NSWindow) {
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }
    func number(_ text: String?) { if NSApp.dockTile.badgeLabel != text { NSApp.dockTile.badgeLabel = text } }
    func open(_ url: URL) { NSWorkspace.shared.open(url) }
    func reveal(_ file: URL) { NSWorkspace.shared.activateFileViewerSelecting([file]) }
    func tick() { NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now) }
    var idle: TimeInterval { CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: CGEventType(rawValue: ~0)!) }
    func isInFront(_ window: NSWindow) -> Bool { NSApp.isActive && window.isKeyWindow && window.isVisible && window.occlusionState.contains(.visible) }

    // MARK: notifications
    func start() { center.delegate = self }
    func askForNotifications() { center.requestAuthorization(options: [.alert, .sound]) { _, _ in } }
    func notificationsAllowed() async -> Bool? {
        switch await center.notificationSettings().authorizationStatus {
        case .denied: false
        case .notDetermined: nil
        default: true
        }
    }
    func announce(_ notice: Announcer.Notice) {
        let c = UNMutableNotificationContent()
        c.title = notice.title
        c.body = notice.body
        c.sound = .default
        c.threadIdentifier = "questions"
        if let key = notice.key { c.userInfo = ["key": key] }
        center.add(UNNotificationRequest(identifier: UUID().uuidString, content: c, trigger: nil))
    }
    /// A question that has been answered leaves the notification centre too.
    func withdraw(except keys: Set<String>) {
        Task { [center] in
            let gone = await center.deliveredNotifications().filter { n in
                if let key = n.request.content.userInfo["key"] as? String { return !keys.contains(key) }
                return keys.isEmpty
            }.map(\.request.identifier)
            if !gone.isEmpty { center.removeDeliveredNotifications(withIdentifiers: gone) }
        }
    }
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent n: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive r: UNNotificationResponse) async {
        guard r.actionIdentifier == UNNotificationDefaultActionIdentifier else { return }
        let key = r.notification.request.content.userInfo["key"] as? String
        await MainActor.run { opened(key) }
    }

    // MARK: dialogs
    func alert(_ text: String, kind: DialogKind, over window: NSWindow?) async -> String? {
        let a = NSAlert()
        a.messageText = "Mach"
        a.informativeText = text
        a.addButton(withTitle: "好")
        var field: NSTextField?
        if kind != .message { a.addButton(withTitle: "取消") }
        if case .text(let preset) = kind {
            let f = NSTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24))
            f.stringValue = preset
            a.accessoryView = f
            a.window.initialFirstResponder = f
            field = f
        }
        let answer = if let window, window.isVisible { await a.beginSheetModal(for: window) } else { a.runModal() }
        return answer == .alertFirstButtonReturn ? field?.stringValue ?? "" : nil
    }
    func chooseFiles(several: Bool, folders: Bool, over window: NSWindow?) async -> [URL]? {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = several
        p.canChooseDirectories = folders
        p.canChooseFiles = true
        let answer = if let window, window.isVisible { await p.beginSheetModal(for: window) } else { p.runModal() }
        return answer == .OK ? p.urls : nil
    }
}
