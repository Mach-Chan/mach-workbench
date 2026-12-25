// Turns the favicon of the workbench into a macOS app icon: the same ground and the same strokes, on the
// rounded square of 824 in 1024 that macOS icons use, with their soft shadow.
//
// Usage: swift Scripts/make_icon.swift <favicon.svg> <output-dir>
import AppKit

guard CommandLine.arguments.count == 3, let svg = try? String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8) else {
    print("usage: make_icon.swift <favicon.svg> <output-dir>")
    exit(1)
}
let out = URL(filePath: CommandLine.arguments[2])

func all(_ pattern: String, _ text: String) -> [String] {
    let re = try! NSRegularExpression(pattern: pattern)
    return re.matches(in: text, range: NSRange(text.startIndex..., in: text)).map { String(text[Range($0.range(at: 1), in: text)!]) }
}
func color(_ hex: String) -> CGColor {
    var h = hex.dropFirst().map(String.init)
    if h.count == 3 { h = h.flatMap { [$0, $0] } }
    let v = UInt32(h.joined(), radix: 16)!
    return CGColor(srgbRed: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
}

/// The commands the favicon uses: M L H V, large or small.
func points(_ d: String) -> [CGPoint] {
    var at = CGPoint.zero, list: [CGPoint] = []
    for part in all("([MLHVmlhv][^MLHVmlhv]*)", d) {
        let n = all("(-?[0-9]*\\.?[0-9]+)", part).map { CGFloat(Double($0)!) }, c = part.first!, own = c.isLowercase
        var i = 0
        while i < n.count {
            switch c.uppercased() {
            case "H": at.x = n[i] + (own ? at.x : 0); i += 1
            case "V": at.y = n[i] + (own ? at.y : 0); i += 1
            default: at = CGPoint(x: n[i] + (own ? at.x : 0), y: n[i + 1] + (own ? at.y : 0)); i += 2
            }
            list.append(at)
        }
    }
    return list
}

let ground = color(all("<rect[^>]*fill=\"(#[0-9A-Fa-f]+)\"", svg)[0])
let strokes = all("(<path[^>]*>)", svg).map { (points: points(all(" d=\"([^\"]+)\"", $0)[0]), color: color(all("stroke=\"(#[0-9A-Fa-f]+)\"", $0)[0]), width: CGFloat(Double(all("stroke-width=\"([0-9.]+)\"", $0)[0])!)) }
let every = strokes.flatMap(\.points), box = CGRect(x: every.map(\.x).min()!, y: every.map(\.y).min()!, width: every.map(\.x).max()! - every.map(\.x).min()!, height: every.map(\.y).max()! - every.map(\.y).min()!)

func render(_ px: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let g = NSGraphicsContext(bitmapImageRep: rep)!.cgContext, s = CGFloat(px)
    let small = px <= 32
    // Whole pixels at small sizes, or the edge turns grey.
    let side = small ? (s * 0.875).rounded() : s * 824 / 1024, edge = small ? ((s - side) / 2).rounded(.down) : (s - side) / 2
    let r = CGRect(x: edge, y: small ? s - side - edge : (s - side) / 2, width: side, height: side)
    let shape = NSBezierPath(roundedRect: r, xRadius: side * 0.2255, yRadius: side * 0.2255).cgPath
    g.saveGState()
    if !small { g.setShadow(offset: CGSize(width: 0, height: -s * 0.0098), blur: s * 0.0195, color: CGColor(gray: 0, alpha: 0.3)) }
    g.addPath(shape); g.setFillColor(ground); g.fillPath()
    g.restoreGState()

    // Smaller pictures get a larger mark with thicker strokes.
    let scale = side / 24 * (px <= 16 ? 1.10 : small ? 1.06 : 1.0), extra: CGFloat = px <= 16 ? 1.12 : small ? 1.06 : 1
    let mid = CGPoint(x: r.midX, y: r.midY)
    func put(_ p: CGPoint, _ w: CGFloat) -> CGPoint {
        var q = CGPoint(x: mid.x + (p.x - box.midX) * scale, y: mid.y - (p.y - box.midY) * scale)
        if small, abs(p.x - box.midX) > 1 { let half = w / 2; q.x = (q.x - half).rounded() + half } // upright strokes on whole pixels
        return q
    }
    // The last stroke stands in front. Behind and above it the one before would stick out at its square end.
    let front = strokes.last!, frontWidth = small ? max(1, (front.width * scale * extra).rounded()) : front.width * scale, corner = put(front.points[0], frontWidth)
    for (i, stroke) in strokes.enumerated() {
        g.saveGState()
        defer { g.restoreGState() }
        if i < strokes.count - 1 { g.clip(to: [CGRect(x: 0, y: 0, width: mid.x, height: s), CGRect(x: mid.x, y: 0, width: corner.x - mid.x, height: corner.y + frontWidth / 2)]) }
        let w = small ? max(1, (stroke.width * scale * extra).rounded()) : stroke.width * scale
        g.setStrokeColor(stroke.color); g.setLineWidth(w); g.setLineCap(.square); g.setLineJoin(.miter)
        g.addLines(between: stroke.points.map { put($0, w) })
        g.strokePath()
    }
    return rep.representation(using: .png, properties: [:])!
}

let set = out.appending(path: "AppIcon.iconset")
try? FileManager.default.removeItem(at: set)
try! FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
for base in [16, 32, 128, 256, 512] {
    try! render(base).write(to: set.appending(path: "icon_\(base)x\(base).png"))
    try! render(base * 2).write(to: set.appending(path: "icon_\(base)x\(base)@2x.png"))
}
let task = Process()
task.executableURL = URL(filePath: "/usr/bin/iconutil")
task.arguments = ["-c", "icns", set.path, "-o", out.appending(path: "AppIcon.icns").path]
try! task.run()
task.waitUntilExit()
try? FileManager.default.removeItem(at: set)
exit(task.terminationStatus)
