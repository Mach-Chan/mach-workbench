import AppKit

@MainActor private func launch() {
    let app = NSApplication.shared
    #if DRIVER
    let delegate = Driver.delegate()
    #else
    // A second copy of the app hands over to the one that is running.
    if let id = Bundle.main.bundleIdentifier,
       let other = NSRunningApplication.runningApplications(withBundleIdentifier: id).first(where: { $0 != .current && !$0.isTerminated }) {
        other.activate()
        exit(0)
    }
    let outside = RealOutside(), delegate = AppDelegate(outside: outside, place: .real)
    outside.opened = { [weak delegate] in delegate?.openQuestion($0) }
    outside.start()
    app.setActivationPolicy(.regular)
    #endif
    app.delegate = delegate
    withExtendedLifetime(delegate) { app.run() }
}
MainActor.assumeIsolated { launch() }
