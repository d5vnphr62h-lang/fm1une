# MIDI control protocol (proposal v0)

This is the FM1UNE project-level mapping. It is not the stock M-VAVE FM-1 V16 mapping and does not claim compatibility with every DAW. Keep it versioned and configurable.

## Transport and channel
- USB-MIDI 1.0 is the preferred wired control path where supported.
- BLE-MIDI is optional; pairing, reconnect, packet timing and throughput require device testing.
- MIDI carries control and musical metadata, not microphone audio.
- The current browser prototype uses MIDI channel 1 only (status nibble 0). Channel selection is not implemented.
- iOS Safari must not be assumed to expose Web MIDI. A verified companion/native bridge is required where the browser does not provide the API.

## Current FM1UNE project CC map

The values below describe the current WebPlayer source at the inspected PR #28 snapshot. They are provisional FM1UNE assignments, not stock-firmware assignments.

| CC | Parameter | Range | Current WebPlayer behavior |
|---:|---|---:|---|
| 20 | Key/root | 0–11 | Inbound and outbound |
| 21 | Scale preset | 0–2 | Inbound and outbound; Major, Minor, Chromatic |
| 22 | Retune | 0–127 | Inbound and outbound |
| 23 | Flex | 0–127 | Inbound and outbound |
| 24 | Humanize | 0–127 | Inbound and outbound |
| 25 | Vibrato depth | 0–127 | Inbound and outbound |
| 26 | Unassigned | — | No implementation |
| 27 | Input gain | 0–127 | Inbound and outbound |
| 28 | Output level | 0–127 | Inbound and outbound |
| 29 | Bypass | 0–1 | Inbound and outbound |
| 30 | EQ high-pass | 0–127 | Inbound and outbound |
| 31 | EQ low-mid | 0–127 | Inbound and outbound |
| 32 | EQ presence | 0–127 | Inbound and outbound |
| 33 | EQ air | 0–127 | Inbound and outbound |
| 34 | Sequence BPM | 0–127 | Inbound and outbound |
| 35 | Sequence swing | 0–127 | Inbound and outbound |
| 36 | Sequence length | 0–127 | Inbound and outbound |
| 37 | Sequence loop | 0–127 | Inbound and outbound |

**Collision correction:** CC30 is already assigned to FM1UNE EQ high-pass, not preset selection. CC26 is currently unassigned. CC7 is not part of this FM1UNE project map.

The 27-key on-screen keyboard sends Note On on pointer-down and matching Note Off on pointer-up/cancel. All 27 keys remain musical note inputs; do not repurpose keys as mode buttons or context controls.

## Current implementation boundaries
- All available MIDI inputs are listened to; the first available MIDI output is selected automatically.
- Incoming supported CCs update UI/DSP state without calling the outbound CC sender. This avoids the simple receive-to-send echo path.
- Bypass is accepted inbound as well as sent outbound.
- Incoming Note On/Off events select and release target notes.
- There is no explicit input/output port chooser, configurable channel, or complete multi-device source arbitration.
- Note ownership is keyed by physical input-port identity + channel + note. Two separate input devices sending the same channel/note remain independent; disconnect cleanup releases only notes owned by the removed input. This is covered by a runtime regression test. Stable identity is based on the Web MIDI input `id` where exposed, with object identity as a fallback.
- There is no verified cross-platform state handshake or robust reconnect/resynchronization protocol.
- The current app does not claim SysEx support.

## Origin-aware synchronization design
Future bidirectional routing should attach metadata to every normalized event:
- origin: UI, FM1_HARDWARE, DAW, MIDI_INPUT, or INTERNAL;
- sourcePortId: stable input/output identity where exposed;
- channel, messageType, parameterId, value, and monotonic receive timestamp;
- ownershipKey: for notes, at minimum source port + channel + note.

Rules:
1. Apply inbound MIDI to canonical parameter state without echoing the same event back to its source.
2. Forward a parameter change only to explicitly selected destinations and only when its origin policy permits it.
3. Keep Note On/Off ownership per source port; release only notes owned by that source on disconnect or focus loss.
4. Do not throttle Note On, Note Off, panic, or transport messages.
5. On reconnect, re-enumerate ports, invalidate stale destinations, release notes owned by disconnected ports, then perform explicit state resynchronization.
6. Do not add a SysEx identity or manufacturer ID without a separately reviewed protocol and legal identifier strategy.

## Continuous-controller rate limiting
For continuous CC controls, use a last-value-wins queue per output port + channel + controller. A provisional BLE target is one update per parameter every 20 ms (within the 15–30 ms design range). This is a design target, not a measured device limit.
- Coalesce intermediate knob/slider values while a send is pending.
- Send the newest value at the next eligible interval.
- Keep discrete state changes and note/transport messages immediate.
- Reset/discard pending sends when an output disconnects.
- Record queue drops/coalesces in diagnostics; never log from the AudioWorklet render path.

## Versioned parameter descriptor
Each parameter should ultimately have one machine-readable descriptor shared by browser, native adapters and tests: id, cc, minimum, maximum, default, curve, unit, direction, persistence, and supported origins.
The descriptor is the source for validation and serialization. UI labels and physical FM-1 control assignments remain adapter metadata. Do not change current CC assignments while introducing this descriptor.

## V16 and community-firmware claims — deliberately not adopted
The supplied meta-analysis mentions V16 FX CC 70–93, CC7 master volume, eight-part operation, simultaneous USB/BLE/3.5 mm MIDI, and other firmware-specific behavior. These claims are not verified here against an authoritative V16 manual or protocol capture. They must not be imported into the FM1UNE map or treated as established stock-firmware behavior.

Do not move FM1UNE controls to CC70–93, do not assign CC7 as FM1UNE master volume, and do not infer a three-port simultaneous-routing guarantee. Validate any stock-firmware mapping independently before adding a hardware profile.

## Required verification
- Unit tests for parameter range/curve conversion and descriptor uniqueness.
- Multi-input tests with identical notes from different source ports.
- RX-to-state tests proving inbound CCs are not echoed.
- TX tests for per-parameter coalescing and immediate Note On/Off.
- Disconnect tests proving source-owned notes are released and stale queues discarded.
- Port-selection and reconnect/resync tests on supported desktop Chromium.
- Separate Android USB/BLE and iOS bridge tests.
- Measure GarageBand behavior on the target iOS version; MIDI control does not transport vocal audio.
