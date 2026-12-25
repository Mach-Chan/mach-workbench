/// What a double click at the top of a window does. System Settings → Desktop & Dock decides it.
public enum TopClick: String, Sendable {
    case fill, minimise, nothing

    /// `action` is AppleActionOnDoubleClick. `older` is the switch systems had before it.
    public init(action: String?, older: Bool) {
        switch action {
        case "Minimize": self = .minimise
        case "None": self = .nothing
        case nil: self = older ? .minimise : .fill
        default: self = .fill // Maximize, Fill
        }
    }
}
