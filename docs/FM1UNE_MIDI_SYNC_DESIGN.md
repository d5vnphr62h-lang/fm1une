# FM1UNE MIDI synchronization and FM-1 integration design

Status: architecture integration note, 2026-12-22. This records safe additions from the supplied M-VAVE FM-1 meta-analysis. It does not claim proposed synchronization features are implemented or that stock V16 behavior has been verified.

## Decisions
1. Preserve the existing FM1UNE CC map and channel-1 prototype behavior. See MIDI_PROTOCOL.md.
2. Keep the 27-key keyboard exclusively musical: all 27 keys generate Note On/Off. Do not turn upper keys into context controls.
3. Keep audio DSP, MIDI transport, UI, and device-specific firmware adapters separated.
4. Use one canonical parameter state and explicit event-origin metadata to prevent feedback loops.
5. Treat USB-MIDI, BLE-MIDI, browser MIDI, and any iOS companion bridge as distinct transport adapters.
6. Keep GarageBand integration separate from audio transport. MIDI does not carry microphone/vocal audio.

## Recommended event pipeline
UI / physical FM-1 / DAW / internal sequencer
  -> source-aware event normalization
  -> central ownership and echo-policy router
  -> canonical parameter/note state
  -> Web Audio/DSP and explicitly selected MIDI destinations
  -> diagnostics/TFT

The AudioWorklet receives validated messages and performs bounded audio work. It must not enumerate MIDI ports, manipulate DOM, perform storage I/O, or emit diagnostic logs from its render callback.

## Event envelope
Normalized events should carry protocol version, origin (UI, FM1_HARDWARE, DAW, MIDI_INPUT, INTERNAL), source port identity where available, channel, message kind, parameter ID or note number, value/velocity, monotonic receive time, and note ownership identity.
Origin is metadata, not a MIDI payload field. Do not encode private routing tags into CC values.

## Ownership and echo prevention
- Track active notes by source port + channel + note.
- A disconnect or visibility loss releases notes owned by that source only.
- An inbound CC updates canonical state but is not automatically sent back to its source.
- Outbound mirroring uses an explicit destination policy; avoid broadcasting every update to every connected port.
- If a bridge strips source identity, bounded recent-event suppression is only a fallback, not the primary ownership model.
- All Notes Off/panic is deliberate and scoped to the intended channel/port.

## Continuous CC transport
Use last-value-wins coalescing per output + channel + controller. A provisional 20 ms interval is a reasonable starting point for BLE tests, not a guaranteed BLE throughput limit.
Never coalesce Note On/Off, sustain transitions, transport start/stop, panic/All Notes Off, or explicit state-sync framing.
On output loss, discard queued values for that destination. On reconnect, refresh port identity and resynchronize from canonical state only after the destination is selected.

## Parameter source of truth
A versioned descriptor should define each project parameter once: stable ID, CC, range, default, curve, unit, direction, persistence and allowed origins. Generate/validate browser and native adapter tables from this descriptor in a later implementation step.
Do not change existing CC assignments while introducing the descriptor. CC30 is already EQ high-pass in inspected FM1UNE code; CC26 is unassigned; CC7 is not currently an FM1UNE parameter. V16 CC70–93 and any V16 global-volume or multi-port claims remain unverified and are not adopted.

## Platform and DAW boundaries
- Desktop Chromium: primary Web MIDI development/test environment.
- Android Chromium: test USB-OTG, BLE-MIDI, hot-plug and reconnect independently.
- iOS Safari: do not assume Web MIDI availability. A companion/native bridge is a separate adapter with explicit permission and port-state contracts.
- GarageBand: validate actual note/CC/recording behavior on the target iOS version. Do not claim arbitrary CC automation or browser-audio insertion without device evidence.

## Implementation sequence
1. Correct and freeze the current FM1UNE project CC map.
2. Add a versioned parameter descriptor and uniqueness/range tests.
3. Add source-port-aware note ownership and release-on-disconnect.
4. Add selected input/output ports and deterministic reconnect handling.
5. Add CC coalescing with tests proving immediate discrete events.
6. Add state resynchronization after explicit port selection/reconnect.
7. Validate desktop, Android and iOS bridge behavior separately.
8. Only after protocol and hardware evidence, add an optional stock FM-1 profile. Keep it separate from the FM1UNE project map.

## Validation status
This is an architecture/specification integration. It does not certify hardware MIDI behavior, BLE timing, iOS Safari Web MIDI, GarageBand compatibility, or stock V16 protocol semantics. Those remain explicit test items.
