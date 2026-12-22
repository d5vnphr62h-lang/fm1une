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

    func testDecodesMIDI1ChannelVoiceUMPWord() {
        let noteOn = (UInt32(0x2) << 28) | (UInt32(0x90) << 16) | (UInt32(60) << 8) | 100
        XCTAssertEqual(MIDIMessageValidator.decodeMIDI1UMPWord(noteOn), [0x90, 60, 100])

        let programChange = (UInt32(0x2) << 28) | (UInt32(0xC0) << 16) | (UInt32(7) << 8)
        XCTAssertEqual(MIDIMessageValidator.decodeMIDI1UMPWord(programChange), [0xC0, 7])
    }

    func testRejectsNonMIDI1UMPAndMalformedChannelVoiceWords() {
        XCTAssertNil(MIDIMessageValidator.decodeMIDI1UMPWord(UInt32(0x4) << 28))
        let invalidData = (UInt32(0x2) << 28) | (UInt32(0x90) << 16) | (UInt32(60) << 8) | 128
        XCTAssertNil(MIDIMessageValidator.decodeMIDI1UMPWord(invalidData))
    }
}
