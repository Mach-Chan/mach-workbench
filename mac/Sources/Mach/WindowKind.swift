import AppKit

/// The window of the app. It answers a double click on the strip with the three buttons itself, and AppKit does not
/// get to see that click, so nothing can happen twice.
final class AppWindow: NSWindow {
    var topDoubleClicked: () -> Void = {}
    /// The last press of the mouse, needed to move the window by the page's own header.
    private(set) var pressed: NSEvent?
    private var second = false

    override func sendEvent(_ e: NSEvent) {
        switch e.type {
        case .leftMouseDown:
            pressed = e
            second = e.clickCount > 0 && e.clickCount % 2 == 0 && !styleMask.contains(.fullScreen) && onStrip(e.locationInWindow)
            if second { return }
        case .leftMouseDragged where second: return
        case .leftMouseUp where second:
            second = false
            if onStrip(e.locationInWindow) { topDoubleClicked() }
            return
        default: break
        }
        super.sendEvent(e)
    }

    /// The part above the content, without its buttons. The title is a control as well, but not one to press.
    private func onStrip(_ p: NSPoint) -> Bool {
        guard p.y >= contentLayoutRect.maxY, p.y <= frame.height, p.x >= 0, p.x <= frame.width, let all = contentView?.superview else { return false }
        return !(all.hitTest(p) is NSButton)
    }

    #if DRIVER
    // In a test nothing is ever ordered in, and WebKit stops drawing and moving a page nobody can see. With
    // MACH_TEST_SEEN the window says that it can be seen, although it exists only in memory. Motion then runs and can be measured.
    private static let seen = ProcessInfo.processInfo.environment["MACH_TEST_SEEN"] != nil
    var reallyVisible: Bool { super.isVisible }
    var noted: [String] = []
    override func constrainFrameRect(_ r: NSRect, to screen: NSScreen?) -> NSRect { Self.seen ? r : super.constrainFrameRect(r, to: screen) }
    override var isVisible: Bool { Self.seen || super.isVisible }
    override var occlusionState: NSWindow.OcclusionState { Self.seen ? .visible : super.occlusionState }
    override func performMiniaturize(_ sender: Any?) { noted.append("minimise") }
    override func performZoom(_ sender: Any?) { noted.append("fill"); super.performZoom(sender) }
    override func performDrag(with e: NSEvent) { noted.append("drag") }
    #endif
}
