import Foundation

/// Where things are on Guide/office.png: three rooms side by side, below them one patch per person and light.
/// Made with the drawing code of the office page (public/iso.js), see Guide/ART.md.
enum GuideArt {
    static let room = CGSize(width: 384, height: 238)
    struct Patch { let at: CGPoint, size: CGSize, from: CGPoint }
    enum Light: Int { case off, on, day }
    static let people: [Light: [Patch]] = [
        .off: [
            Patch(at: CGPoint(x: 16, y: 38), size: CGSize(width: 47, height: 50), from: CGPoint(x: 0, y: 238)),
            Patch(at: CGPoint(x: 118, y: 43), size: CGSize(width: 47, height: 49), from: CGPoint(x: 47, y: 238)),
            Patch(at: CGPoint(x: 170, y: 43), size: CGSize(width: 47, height: 49), from: CGPoint(x: 94, y: 238)),
            Patch(at: CGPoint(x: 77, y: 131), size: CGSize(width: 44, height: 29), from: CGPoint(x: 141, y: 238)),
            Patch(at: CGPoint(x: 151, y: 131), size: CGSize(width: 45, height: 29), from: CGPoint(x: 185, y: 238)),
            Patch(at: CGPoint(x: 77, y: 181), size: CGSize(width: 44, height: 29), from: CGPoint(x: 230, y: 238)),
            Patch(at: CGPoint(x: 151, y: 181), size: CGSize(width: 46, height: 29), from: CGPoint(x: 274, y: 238)),
        ],
        .on: [
            Patch(at: CGPoint(x: 17, y: 38), size: CGSize(width: 46, height: 50), from: CGPoint(x: 320, y: 238)),
            Patch(at: CGPoint(x: 118, y: 43), size: CGSize(width: 46, height: 49), from: CGPoint(x: 366, y: 238)),
            Patch(at: CGPoint(x: 171, y: 43), size: CGSize(width: 46, height: 49), from: CGPoint(x: 412, y: 238)),
            Patch(at: CGPoint(x: 77, y: 131), size: CGSize(width: 44, height: 29), from: CGPoint(x: 458, y: 238)),
            Patch(at: CGPoint(x: 151, y: 131), size: CGSize(width: 45, height: 29), from: CGPoint(x: 502, y: 238)),
            Patch(at: CGPoint(x: 77, y: 181), size: CGSize(width: 44, height: 29), from: CGPoint(x: 547, y: 238)),
            Patch(at: CGPoint(x: 151, y: 181), size: CGSize(width: 46, height: 29), from: CGPoint(x: 591, y: 238)),
        ],
        .day: [
            Patch(at: CGPoint(x: 27, y: 38), size: CGSize(width: 24, height: 50), from: CGPoint(x: 637, y: 238)),
            Patch(at: CGPoint(x: 129, y: 43), size: CGSize(width: 24, height: 49), from: CGPoint(x: 661, y: 238)),
            Patch(at: CGPoint(x: 181, y: 43), size: CGSize(width: 24, height: 49), from: CGPoint(x: 685, y: 238)),
            Patch(at: CGPoint(x: 77, y: 131), size: CGSize(width: 36, height: 28), from: CGPoint(x: 709, y: 238)),
            Patch(at: CGPoint(x: 159, y: 131), size: CGSize(width: 37, height: 28), from: CGPoint(x: 745, y: 238)),
            Patch(at: CGPoint(x: 77, y: 181), size: CGSize(width: 36, height: 28), from: CGPoint(x: 782, y: 238)),
            Patch(at: CGPoint(x: 159, y: 181), size: CGSize(width: 38, height: 28), from: CGPoint(x: 818, y: 238)),
        ],
    ]
}
