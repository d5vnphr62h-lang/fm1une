# MIDI control protocol (proposal v0)

**Scope:** this document describes the current WebPlayer MIDI behavior and its project-level CC proposal. It is not a claim about stock M-VAVE FM-1 firmware, physical encoder messages, or GarageBand behavior.

**Source snapshot reviewed:** `main` at `5234384030888fe8ec7c127a6da5972d382341a0`.

## Transport

- Web MIDI is used where the browser/OS exposes it; SysEx is disabled.
- A future native iOS WKWebView/CoreMIDI bridge is in Draft PR candidates and is not part of current main.
- USB-MIDI and BLE-MIDI firmware transport support and physical interoperability remain unverified.
- MIDI carries note/control data, not microphone audio.

## Channel

The current main WebPlayer sends and accepts channel-1 messages only (status nibble 0, zero-based channel index 0). Other input channels are ignored.

## Control-change map

The following is the actual `CC` object in `web-player/app.js` on the source snapshot above. Values are 7-bit unless stated otherwise.

| CC | Parameter | Range / conversion | Current WebPlayer behavior | Firmware parity |
|---:|---|---|---|---|
| 20 | Key/root | 0–11 | Inbound/outbound pitch-class selection | Shared C quantizer primitive; firmware UI/MIDI binding unverified |
| 21 | Scale | 0–2 over MIDI: Major, Minor, Chromatic | Inbound/outbound; values above 2 are clamped/suppressed | Shared C quantizer primitive; Minor Pentatonic index 3 is local-only |
| 22 | Retune | 0–127 | Inbound/outbound; shared pitch-slew time mapping | Shared C pitch-slew primitive; firmware control binding unverified |
| 23 | Flex | 0–127; Worklet deadband up to 45 cents | Inbound/outbound | Worklet JS policy; no equivalent firmware runtime parameter found |
| 24 | Humanize | 0–127 | Inbound/outbound and stored; no active audible DSP effect | Not implemented |
| 25 | Vibrato | 0–127 | Inbound/outbound and stored; no active audible DSP effect | Not implemented |
| 26 | Formant mode | — | Not in current app CC map; proposal only | Not implemented |
| 27 | Input gain | 0–127; linear multiplier raw/127 | Inbound/outbound; applied by shared C dynamics | C dynamics primitive exists; firmware MIDI CC binding unverified |
| 28 | Output level | 0–127; WebPlayer multiplier raw/127 | Inbound/outbound; WebPlayer output path | WebPlayer-only |
| 29 | Bypass | 0–1 | Inbound/outbound; controls Worklet processing bypass | Firmware binding unverified |
| 30 | EQ high-pass | 0–127; 55–180 Hz | Inbound/outbound | Shared C EQ primitive |
| 31 | EQ low-mid | 0–127; approximately −6.1 to +6 dB | Inbound/outbound | Shared C EQ primitive |
| 32 | EQ presence | 0–127; approximately −6.1 to +6 dB | Inbound/outbound | Shared C EQ primitive |
| 33 | EQ air | 0–127; 0–8 dB | Inbound/outbound | Shared C EQ primitive |
| 34 | Sequencer BPM | 0–127; maps to 40–240 BPM | Inbound/outbound | Shared C sequence timing |
| 35 | Sequencer swing | 0–127; maps to 0–0.75 | Inbound/outbound | Shared C sequence timing |
| 36 | Sequencer length | 0–127; maps to 1–16 steps | Inbound/outbound | C core supports up to 32; WebPlayer UI is limited to 16 |
| 37 | Sequencer loop | 0–127; values >=64 mean ON | Inbound/outbound | Shared C sequence loop flag |

**Important correction:** CC 30 is EQ high-pass in the current app, not preset selection. CC 31–33 are EQ parameters and CC 34–37 are sequencer parameters. The previous table's CC 30 preset assignment was incorrect for current source.

The current app has no MIDI CC mapping for gate threshold, compressor threshold, compressor ratio or compressor makeup gain. Those controls exist in the WebPlayer and use shared C dynamics, but are not part of this CC table.

### Scale index 3

The factory preset source defines a fourth local scale, Minor Pentatonic (index 3). The current MIDI implementation deliberately suppresses outbound values above 2 and clamps inbound CC 21 to 2. There is also a UI inconsistency: `adjustControl()` permits index 3 while knob-drag handling caps the value at 2. Do not send or claim index 3 over MIDI until this is explicitly resolved.

## Note messages

- The 27-key on-screen keyboard sends Note On on pointer-down and the matching Note Off on pointer-up/cancel, on channel 1.
- Incoming Note On (velocity > 0) establishes an active target note; Note Off and Note On velocity 0 release it.
- Note ownership in current main is keyed by the app's logical MIDI channel/note path, not by a fully selected physical port identity.
- Note messages are control/target selection. They do not carry audio.

## Bidirectional state and port selection

- The current main WebPlayer binds the same handler to every enumerated input.
- It automatically selects the first enumerated output.
- There is no explicit port chooser or persisted no-port selection in current main.
- Incoming mapped CCs update the UI without being echoed back. Bypass uses the explicit no-transmit path for inbound CC.
- The current main app does **not** send a complete parameter snapshot automatically when a MIDI connection is established.
- Source-aware port lifecycle, stable selection and native iOS CoreMIDI bridging are Draft candidate work, not current-main capabilities.

## WebPlayer DSP and firmware boundary

Current main uses the shared C core through WebAssembly for:
- pitch quantization and pitch-slew ratio;
- dual-head pitch shifting;
- input gain, high-pass, gate and compressor dynamics;
- four-band EQ;
- sequence timing, advancement and tie/rest resolution.

The WebPlayer still owns its provisional F0 analysis, flex deadband policy, output gain/peak ceiling, feedback delay path and robot/telephone character processing. Humanize and vibrato controls are currently stored/transmitted but have no active DSP effect. This is not a claim of studio-grade sound quality or target-hardware real-time performance.

Bypass disables pitch correction, gate/compression, EQ, feedback and character saturation. Input trim, output gain and final peak ceiling remain active; therefore it is not a mathematically transparent unity bypass.

## SysEx (future proposal only)

No SysEx handshake or parser is implemented in current main. Do not add a manufacturer identity or adopt a generic Interspecs SysEx framing proposal implicitly. Any future project envelope requires a separately reviewed identity strategy, version, length validation, checksum, bounded parser and explicit interoperability tests.

## Required follow-up

1. Keep the current source-derived CC table separate from any owner-approved firmware/physical control map.
2. Resolve the scale-index-3 UI inconsistency.
3. Implement and test humanize/vibrato before advertising audible behavior.
4. Reconcile CC mappings with the parameter registry and conversion tests.
5. Add explicit MIDI port selection and lifecycle handling through the native host/WebPlayer adapter candidate.
6. Capture exact physical FM-1 messages before assigning device-side controls.

