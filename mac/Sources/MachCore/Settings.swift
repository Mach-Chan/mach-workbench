import Foundation

/// The settings file: the address of the workbench and the folder of its program.
public struct Settings: Equatable, Sendable {
    public let workbench: Workbench
    public let program: URL

    public var control: URL { program.appending(path: "bin/ctl.sh") }
    public var log: URL { ["var/mach.log", "var/desk.log"].map { program.appending(path: $0) }.first { FileManager.default.fileExists(atPath: $0.path) } ?? program.appending(path: "var/desk.log") }

    public struct Problem: Error, Equatable {
        public let text: String
        public init(text: String) { self.text = text }
    }

    private struct File: Codable { var address: String; var program: String }

    /// The guide moves the workbench to another port or finds its program elsewhere.
    public func save(to file: URL, port: Int? = nil, program: URL? = nil) throws {
        let f = File(address: port.map { "http://127.0.0.1:\($0)" } ?? workbench.origin.absoluteString, program: (program ?? self.program).path)
        let e = JSONEncoder()
        e.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        try e.encode(f).write(to: file, options: .atomic)
    }

    /// Reads the settings file. The first start writes it from the values the app was built with.
    public static func load(from file: URL, builtWith defaults: URL?) throws -> Settings {
        let fm = FileManager.default
        if !fm.fileExists(atPath: file.path) {
            guard let defaults, let data = try? Data(contentsOf: defaults) else {
                throw Problem(text: "没有找到设置文件。请重新构建并安装 Mach。")
            }
            do {
                try fm.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
                try data.write(to: file, options: .atomic)
            } catch {
                throw Problem(text: "设置文件无法写入：\(error.localizedDescription)")
            }
        }
        guard let data = try? Data(contentsOf: file) else { throw Problem(text: "设置文件无法读取。") }
        return try read(data)
    }

    public static func read(_ data: Data) throws -> Settings {
        guard let f = try? JSONDecoder().decode(File.self, from: data) else {
            throw Problem(text: "设置文件的格式有误，需要 address 和 program 两项。")
        }
        guard let bench = Workbench(f.address) else {
            throw Problem(text: "设置文件中的地址无效：\(f.address)。地址必须指向本机，例如 http://127.0.0.1:18924。")
        }
        guard f.program.hasPrefix("/") else {
            throw Problem(text: "设置文件中的程序位置无效：\(f.program)。请填写完整路径。")
        }
        return Settings(workbench: bench, program: URL(filePath: f.program, directoryHint: .isDirectory))
    }
}
