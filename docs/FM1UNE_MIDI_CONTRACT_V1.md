# FM1UNE MIDI 1.0 contract v1

This contract defines the Web MIDI normalization boundary used by FM1UNE. It is
not a USB-MIDI packet parser or BLE-MIDI GATT codec: those transports require
their own framing/timestamp adapters before producing complete MIDI messages.

## Normalized messages

- Note On, Note Off (including Note On velocity 0 normalized to Note Off)
- Control Change, Program Change, Pitch Bend (14-bit 0..16383)
- Channel Pressure and Polyphonic Aftertouch
- System Real-Time and System Common kept separate from channel voice controls
- SysEx retained as a distinct payload type; no project-specific interpretation

## Safety and routing

- Reject malformed status/data bytes and incomplete channel messages; do not mask
  invalid high-bit data into apparently valid 7-bit values.
- Channel is represented as 1..16.
- WebPlayer MIDI Learn and semantic profile inference are not added here.
- FM Tune remains audio-first and retains its current small Note/CC surface.
- One input and one output may be auto-selected only when each side has exactly
  one available port. Ambiguous port sets are not silently selected.
- Note ownership is keyed by source port and channel/note. Disconnect releases
  notes owned by the removed input.

## Fixture contract

The file web-player/tests/fixtures/midi-contract-v1.json is the canonical neutral
vector set for this first adapter. Other projects may copy the vectors while
keeping their own project-specific mappings and tests separate.
