import Foundation

/// Strict MIDI 1.0 channel-voice validation shared by the host and its tests.
/// System messages and SysEx are intentionally outside bridge protocol v1.
public enum MIDIMessageValidator {
    public static func normalize(_ bytes: [UInt8]) -> [UInt8]? {
        guard let status = bytes.first, (0x80...0xEF).contains(status) else {
            return nil
        }

        let kind = status & 0xF0
        let expectedCount = (kind == 0xC0 || kind == 0xD0) ? 2 : 3
        guard bytes.count == expectedCount else { return nil }
        guard bytes.dropFirst().allSatisfy({ $0 <= 0x7F }) else { return nil }
        return bytes
    }

    /// Decodes one 32-bit Universal MIDI Packet carrying a MIDI 1.0 channel-voice message.
    public static func decodeMIDI1UMPWord(_ word: UInt32) -> [UInt8]? {
        guard (word >> 28) == 0x2 else { return nil }
        let status = UInt8((word >> 16) & 0xFF)
        let data1 = UInt8((word >> 8) & 0xFF)
        let data2 = UInt8(word & 0xFF)
        let kind = status & 0xF0
        let bytes = (kind == 0xC0 || kind == 0xD0)
            ? [status, data1]
            : [status, data1, data2]
        return normalize(bytes)
    }
}
