import XCTest
@testable import FM1UNEBridgeCore

final class MIDIMessageValidatorTests: XCTestCase {
    func testAcceptsThreeByteChannelVoiceMessages() {
        XCTAssertEqual(MIDIMessageValidator.normalize([0x90, 60, 100]), [0x90, 60, 100])
        XCTAssertEqual(MIDIMessageValidator.normalize([0xB0, 20, 64]), [0xB0, 20, 64])
    }

    func testAcceptsTwoByteProgramAndChannelPressureMessages() {
        XCTAssertEqual(MIDIMessageValidator.normalize([0xC0, 7]), [0xC0, 7])
        XCTAssertEqual(MIDIMessageValidator.normalize([0xD0, 32]), [0xD0, 32])
    }

    func testRejectsSystemExclusiveAndSystemMessages() {
        XCTAssertNil(MIDIMessageValidator.normalize([0xF0, 1, 2]))
        XCTAssertNil(MIDIMessageValidator.normalize([0xF8]))
        XCTAssertNil(MIDIMessageValidator.normalize([0xFF]))
    }

    func testRejectsIncorrectLengthsAndSevenBitViolations() {
        XCTAssertNil(MIDIMessageValidator.normalize([0x90, 60]))
        XCTAssertNil(MIDIMessageValidator.normalize([0xC0, 7, 8]))
        XCTAssertNil(MIDIMessageValidator.normalize([0x90, 60, 128]))
    }
}
