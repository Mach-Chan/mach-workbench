// swift-tools-version:6.0
import PackageDescription

let package = Package(
    name: "Mach",
    platforms: [.macOS(.v14)],
    targets: [
        // Addresses, questions, service, reloading, drafts: no windows, fully tested.
        .target(name: "MachCore", path: "Sources/MachCore"),
        // The AppKit app around the page.
        .executableTarget(
            name: "Mach",
            dependencies: ["MachCore"],
            path: "Sources/Mach",
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
        .testTarget(name: "MachCoreTests", dependencies: ["MachCore"], path: "Tests/MachCoreTests"),
    ]
)
