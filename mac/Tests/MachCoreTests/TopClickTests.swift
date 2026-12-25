import Testing
@testable import MachCore

@Suite struct TopClickTests {
    @Test(arguments: [("Maximize", TopClick.fill), ("Fill", .fill), ("Minimize", .minimise), ("None", .nothing), ("something new", .fill)])
    func theSystemDecides(_ word: String, _ wanted: TopClick) {
        #expect(TopClick(action: word, older: false) == wanted)
        #expect(TopClick(action: word, older: true) == wanted)
    }

    @Test func withoutASettingTheWindowFills() { #expect(TopClick(action: nil, older: false) == .fill) }
    @Test func theOlderSwitchStillCounts() { #expect(TopClick(action: nil, older: true) == .minimise) }
}
