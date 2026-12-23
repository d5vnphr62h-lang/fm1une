# FM Tune compatibility review of FM-1 report v2.0 — 2026-12-23

## Scope

This review applies only to FM Tune / FM1UNE in this repository. It does not define or modify the Roland S-760 or Moog55 projects.

Reviewed against branch `audit/firmware-readiness-2026-12-23`, head `66ff3dc320dce77573198b325a3bd44f0a9f5da7`, including:
- `web-player/app.js`
- `web-player/index.html`
- `docs/MIDI_PROTOCOL.md`
- `docs/IOS_DIAGNOSTICS.md`
- `docs/PRODUCT_ARCHITECTURE.md`
- PR #41 host CI run #767

This is a source and platform-capability review. It is not a physical FM-1 BLE/USB test or a GarageBand behavior test.

## Findings

### FT-C01 — iOS browser transport assumptions need a precise adapter boundary

**Confirmed from current source:** `web-player/app.js` uses `navigator.requestMIDIAccess({sysex:false})`. There is no Web Bluetooth GATT adapter, BLE-MIDI service discovery, BLE-MIDI packet encoder/decoder, reconnect handling, or transport abstraction in this branch.

**Platform evidence:** iOS/iPadOS Safari's WebKit does not natively implement Web MIDI or Web Bluetooth. Bluefy advertises Web Bluetooth access to compatible BLE GATT peripherals from HTTPS pages. This does not establish that Bluefy exposes the Bluetooth MIDI GATT profile as Web MIDI, nor that the FM-1's particular BLE implementation is compatible.

**Decision:** keep the WebPlayer transport-neutral at the UI boundary, but do not describe Bluefy as a drop-in WebMIDI replacement. A future `BleMidiGattAdapter` would need to implement the Bluetooth MIDI GATT profile explicitly and be validated against the actual FM-1 firmware/device. A native wrapper/bridge is a separate option, not an implicit browser capability.

**Acceptance evidence required:** service/characteristic UUID discovery, notification subscription, write behavior, timestamp-header parsing, running-status handling, packet fragmentation/reassembly, reconnect and permission lifecycle, tested on the target iPhone/iOS/Bluefy/FM-1 combination.

### FT-C02 — Current MIDI implementation is a prototype, not MIDI Learn

The current implementation:
- requests Web MIDI with SysEx disabled;
- listens to every available input;
- automatically selects the first output;
- hardcodes MIDI channel 1 (status nibble 0);
- accepts Note On/Off and a limited CC table;
- has no port chooser, source arbitration, NRPN parser, SysEx parser, mapping persistence, or soft takeover.

The report's generic context-aware MIDI Learn implementation is not present and should not be added to FM Tune merely because the shared report discusses all three products.

**FM Tune scope recommendation:** keep the primary use case focused on audio-in/audio-out vocal processing. MIDI should initially provide optional note/key/scale selection and a small, explicitly documented control surface. Add mapping/learn only when a concrete FM Tune control requirement is defined.

### FT-C03 — Proposed soft-takeover example has correctness gaps

The report's `midi_apply_takeover()` example does not unlock when the incoming value is already exactly equal to the target unless it happens to satisfy one of the strict crossing branches. In particular, a target of 0 with an incoming value of 0 remains locked. It also treats a 7-bit CC value as the only value domain; NRPN needs a separate parameter-number/data-entry state machine and must not be represented by this same `uint8_t cc_number` mapping without an explicit type.

**Decision:** do not copy this example into FM Tune. If soft takeover is later required, add equality handling, direction/reversal behavior, pickup hysteresis policy, mapping identity, and tests for 0/127 boundaries before accepting it.

### FT-C04 — The proposed SysEx chunk format is not ready for implementation

The example has several protocol gaps:
- MIDI SysEx data bytes must be 7-bit. The code masks bytes only while calculating XOR; it spreads the original unmasked bytes into the packet.
- There is no message identifier, so chunks from concurrent or retried messages can be mixed.
- Sequence and total are each limited to 7-bit values without a defined maximum-message contract.
- Each chunk is sent as a separate SysEx message, but receiver reassembly, timeout, duplicate detection, out-of-order behavior, cancellation and memory bounds are unspecified.
- A fixed delay is not receiver flow control. No ACK/NACK, retry limit, window size or timeout behavior is defined.
- The 0x7D educational/non-commercial manufacturer ID is not a substitute for a complete project protocol/versioning and collision policy.

**Decision:** no SysEx chunker is added to FM Tune. SysEx is not currently required for its primary audio-processing workflow. If preset transfer becomes a real requirement, define and test a binary 7-bit-safe envelope independently of USB-MIDI and BLE-MIDI packet framing.

### FT-C05 — BLE-MIDI packetization cannot be reduced to a universal 16-byte chunk

The report's 16-byte limit and 8 ms delay are not universal BLE-MIDI guarantees. BLE-MIDI runs over its defined GATT service and has timestamp-bearing packet framing. Effective write/notification sizes and throughput depend on negotiated ATT MTU, connection parameters, platform stack and peripheral behavior. USB-MIDI has a different packet transport and must not inherit BLE-specific chunk sizes or delays.

**Decision:** separate MIDI message encoding from transport packetization. Do not share a generic 16-byte SysEx chunker between BLE-MIDI and USB-MIDI.

### FT-C06 — GarageBand claims must be narrowed to documented behavior

Apple documents connecting compatible Bluetooth MIDI devices to GarageBand for iPhone to play and control Touch Instruments. That does not establish arbitrary CC learn, user-defined CC automation, custom SysEx acceptance, or a parallel browser editor controlling the same device.

The blanket statement that GarageBand blocks custom SysEx and ignores free CC mapping is not supported by the cited Apple user guide. It should be treated as unverified, not as a platform fact.

**Decision:** test each required message class on the actual iOS/GarageBand/FM-1 combination. Keep MIDI control, audio routing and DAW recording as separate paths.

### FT-C07 — Browser WebPlayer is not an in-host GarageBand effect

The current product architecture correctly states that a browser page cannot silently insert its audio stream into GarageBand. The browser WebPlayer can capture/process/play audio within its own Web Audio graph. For in-host processing, the planned native AUv3 effect is the appropriate architecture; alternatively use an external audio interface/routing setup that is explicitly supported and tested.

**Decision:** do not claim that USB/line audio automatically makes the browser WebPlayer an inline GarageBand effect. Maintain the standalone WebPlayer and native AUv3 as distinct products.

### FT-C08 — Current UI/MIDI map does not prove a two-way hardware contract

The browser's current CC map is a project proposal. It is not evidence of stock FM-1 V16 mappings, firmware support, or bidirectional hardware synchronization. Current code sends UI-generated notes/CCs when an output exists and applies supported inbound CCs to UI controls; it has no robust origin tracking or multi-device arbitration.

**Decision:** retain the explicit warning in `docs/MIDI_PROTOCOL.md`. Any automatic FM-1 recognition/learning behavior must be based on verified device identity and observed V16 message behavior, not inferred from the browser's own CC table.

### FT-C09 — MIDI protocol documentation overstated synchronization behavior

A final source/documentation cross-check found that `docs/MIDI_PROTOCOL.md` claimed an implemented parameter snapshot is sent after connection and that repeated identical CC values are deduplicated. The reviewed `refreshMidi()` only attaches input handlers and selects the first output; it sends no initial snapshot. The current `sendCc()` path sends values on local control changes, and no duplicate/origin suppression is implemented in the reviewed browser code.

**Correction:** the MIDI protocol document has been updated to describe the actual behavior. Do not treat connection as state synchronization; a future snapshot protocol needs explicit direction, ownership, versioning and echo suppression tests.

## FM Tune action order

1. Preserve the current audio-first WebPlayer architecture.
2. Define a small transport interface only when adding a second real adapter; do not create an empty abstraction layer prematurely.
3. Keep Web MIDI as the desktop/Android adapter where supported.
4. Prototype a separate BLE-MIDI-over-GATT adapter only after the FM-1 BLE service and characteristics are confirmed.
5. Keep MIDI channel/port selection and origin tracking as explicit future work.
6. Defer MIDI Learn, NRPN and SysEx until a concrete FM Tune requirement justifies their complexity.
7. Validate GarageBand audio integration through the native AUv3 path or a separately tested external routing setup.

## Verification status

| Claim | Status |
|---|---|
| iOS Safari lacks native Web MIDI | Confirmed by platform compatibility evidence |
| iOS Safari lacks native Web Bluetooth | Confirmed by platform compatibility evidence |
| Bluefy supports Web Bluetooth for compatible BLE GATT pages | Confirmed by Bluefy documentation |
| Bluefy automatically exposes FM-1 BLE-MIDI as Web MIDI | Not established |
| Current FM Tune code has a BLE-MIDI adapter | False; absent from reviewed branch |
| Current FM Tune code has MIDI Learn/NRPN/SysEx | False; absent from reviewed branch |
| GarageBand blocks all custom SysEx/free CC | Not established by Apple documentation |
| Browser WebPlayer can be inserted directly as a GarageBand effect | False as an architectural assumption; AUv3 is a separate native target |
| FM-1 USB/BLE MIDI behavior is verified on hardware | Not verified in this review |

## External platform references

- Can I use — Web Bluetooth support: https://caniuse.com/web-bluetooth
- WHATWG Web Bluetooth implementation status: https://github.com/whatwg/bluetooth/blob/main/implementation-status.md
- Bluefy BLE connection guide: https://bluefy.app/guide.html
- Apple GarageBand for iPhone — Bluetooth MIDI devices: https://support.apple.com/en-ie/guide/garageband-iphone/chse356a0321/ios

## CI context

PR #41 host CI run #767 for head `66ff3dc320dce77573198b325a3bd44f0a9f5da7` completed its WebPlayer job successfully. This confirms the existing host checks, not any of the unimplemented BLE-MIDI, GarageBand, or physical FM-1 behaviors above.
