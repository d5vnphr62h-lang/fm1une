# MIDI control protocol (proposal v0)

This is a proposed project-level mapping, not a claim about stock FM-1 firmware or GarageBand behavior. Keep the mapping versioned and configurable.

## Transport

- USB-MIDI 1.0: preferred wired control path where the FM-1 USB implementation supports it.
- BLE-MIDI: optional wireless path; platform support and reconnection behavior must be tested.
- MIDI carries control and musical metadata. It does not carry the microphone audio stream.

## Channel

The browser prototype sends and accepts Control Change messages on MIDI channel 1 only (status nibble 0). Other channels are ignored on input. Explicit channel selection is not implemented.

## Control-change map

| CC | Parameter | Range | Status in browser prototype 0.1 |
|---:|---|---:|---|
| 20 | Key/root | 0–11 | Implemented; key selector only |
| 21 | Scale preset | 0–2 | Implemented subset: Major, Minor, Chromatic |
| 22 | Retune | 0–127 | Implemented |
| 23 | Flex | 0–127 | Implemented |
| 24 | Humanize | 0–127 | Implemented |
| 25 | Vibrato depth | 0–127 | Implemented |
| 26 | Formant mode | 0–3 | Proposed only; not implemented |
| 27 | Input gain | 0–127 | Control metadata only; no audio gain stage |
| 28 | Output level | 0–127 | Control metadata only; no audio output stage |
| 29 | Bypass | 0–1 | Outbound only; no DSP bypass or inbound UI sync |
| 30 | Preset | 0–15 | Proposed only; not implemented |

The 27-key on-screen keyboard sends MIDI Note On on pointer-down and the matching Note Off on pointer-up/cancel (channel 1, velocity 100). These notes are currently control events only; the WebPlayer stores the most recently held note as a target selection, but the AudioWorklet does not yet apply pitch correction. This target-note path is separate from CC key/scale quantization.

## Bidirectional state

- The prototype does **not** send an initial parameter snapshot when a port connects. It sends supported CC values only in response to local UI/control changes.
- Incoming supported CCs on channel 1 update corresponding UI controls without echoing the update.
- There is no origin tracking, duplicate suppression, or multi-source arbitration. The first available output is selected automatically and all available inputs are listened to; there is no port chooser.
- The connection status reports input/output counts. A zero-port state is not a bidirectional synchronization state.

## SysEx (optional future extension)

Reserve a manufacturer-independent project message envelope only after selecting a legal project ID strategy. Include protocol version, message type, payload length, and checksum. Do not impersonate Antares or M-VAVE manufacturer IDs. No SysEx handshake is implemented in 0.1.

## Future proposal (not implemented)

The full project mapping may reserve CC 26 for formant mode and CC 30 for preset selection. A configurable channel and explicit port selection may be added after host compatibility testing. Do not treat this proposal as an implemented contract.

## Implementation boundary

The current browser prototype includes AudioWorklet capture/metering and a provisional YIN-based fundamental-frequency estimator for a 65–1000 Hz range. It does not yet include a pitch shifter or completed vocal DSP. BLE-MIDI-specific behavior and standalone FM-1 firmware remain unverified/unimplemented. Microphone access is used for analysis and an explicitly gated monitor path.
