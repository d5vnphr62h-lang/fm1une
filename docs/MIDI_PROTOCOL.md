# MIDI control protocol (proposal v0)

This is a proposed project-level mapping, not a claim about stock FM-1 firmware or GarageBand behavior. Keep the mapping versioned and configurable.

## Transport

- USB-MIDI 1.0: preferred wired control path where the FM-1 USB implementation supports it.
- BLE-MIDI: optional wireless path; platform support and reconnection behavior must be tested.
- MIDI carries control and musical metadata. It does not carry the microphone audio stream.

## Channel and message plan

Use a configurable MIDI channel; default proposal is channel 1 (zero-based channel nibble 0).

| CC | Parameter | Range | Meaning |
|---:|---|---:|---|
| 20 | Key/root | 0–11 | C through B |
| 21 | Scale preset | 0–15 | Project-defined scale table |
| 22 | Retune | 0–127 | Fast to slow correction |
| 23 | Flex | 0–127 | Allow more natural pitch deviation |
| 24 | Humanize | 0–127 | Timing/pitch variation |
| 25 | Vibrato depth | 0–127 | Added vibrato depth |
| 26 | Formant mode | 0–3 | Off / preserve / shift down / shift up (subject to DSP support) |
| 27 | Input gain | 0–127 | Input trim |
| 28 | Output level | 0–127 | Output trim |
| 29 | Bypass | 0–1 | Effect bypass |
| 30 | Preset | 0–15 | Project preset slot |

## Bidirectional state

- Physical control movement sends CC to the host.
- Host/DAW automation may send CC back to update the device display and parameter state.
- Do not echo an incoming update back to its source. Track origin and suppress mirrored transmission for the same update.
- On connection, use a defined state-sync sequence (version/capability handshake, then parameter snapshot). Do not assume a DAW supports custom SysEx until tested.

## SysEx (optional future extension)

Reserve a manufacturer-independent project message envelope only after selecting a legal project ID strategy. Include protocol version, message type, payload length, and checksum. Do not impersonate Antares or M-VAVE manufacturer IDs.

## Implementation status

This mapping is a proposal only. The current browser prototype uses a subset and does not yet implement explicit port selection, complete inbound state synchronization, protocol negotiation, or robust echo suppression. See [known limitations](KNOWN_LIMITATIONS.md).
