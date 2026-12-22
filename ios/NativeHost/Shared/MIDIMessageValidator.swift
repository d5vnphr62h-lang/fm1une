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
}
