# FM Tune — Firmware-first development and feature-parity contract

Date: 2026-12-20  
Project: FM Tune / FM1UNE  
Status: architecture proposal; no target firmware or hardware changes authorized.

## 1. Product rule: firmware must not be a reduced webplayer

The WebPlayer is the functional reference implementation and feature inventory. The physical FM-1 has a smaller display and a different interaction model, but that is a presentation/input constraint, not permission to remove product capabilities.

FM Tune therefore has one authoritative feature/parameter model shared by:
- the portable firmware engine and physical FM-1 interface;
- the WebPlayer host and diagnostic interface;
- the future native iOS/CoreMIDI host;
- DAW-facing MIDI adapters.

The firmware and WebPlayer may present different layouts. They must not maintain separate definitions of what the product can do.

**Parity invariant:** every user-visible WebPlayer feature must have a documented firmware disposition: (a) implemented on the FM-1, (b) available through a connected host, (c) intentionally host-only with a documented reason, or (d) not yet implemented. No feature may silently disappear from the firmware UI.

## 2. Lessons carried forward from Moog55

The first Moog firmware experience exposed a capability mismatch: the WebPlayer showed a richer control set than the physical firmware. Some panel controls remained local-only; the event path and host integration had been developed in separate increments, so the firmware did not expose the same functions.

FM Tune must prevent that structurally:
1. Build the portable engine and event/router contracts before device-specific UI wiring.
2. Maintain a single parameter/feature registry with stable IDs, ranges, units, defaults, persistence rules and MIDI mapping metadata.
3. Route every physical encoder, button and key through the same normalized event model used by host input.
4. Route every UI/host parameter change through the same state model used by firmware.
5. Define state snapshots, generation/revision and RESYNC before claiming reliable reconnect or two-way state synchronization.
6. Require feature-parity evidence before calling a firmware build functionally complete.
7. Treat screen layout as a navigation/view problem, not a feature-subtraction mechanism.

## 3. Shared product model

### 3.1 Parameter registry

Each parameter/feature entry must define:
- stable semantic ID (not just a screen label or raw CC number);
- type, range, units, default and validation/clamping rules;
- current value and authoritative owner;
- persistence scope (volatile, preset, global);
- host/firmware availability;
- MIDI mapping by version/profile;
- UI label, grouping, edit method and feedback behavior;
- whether the parameter is safe to coalesce under high-rate updates.

Do not encode feature meaning only in C enums, JavaScript labels, or a MIDI CC table. Generate or validate C/JS representations from one machine-readable schema where practical. If generation is not yet available, add parity tests that compare the two representations.

### 3.2 Event model

All input must normalize into one event envelope containing:
- source and transport identity (physical key, encoder/button, USB MIDI, BLE MIDI, WebPlayer, native iOS host);
- source/session generation;
- MIDI channel and message type where applicable;
- semantic control/event ID and raw data;
- timestamp and ordering metadata;
- note ownership / release identity;
- echo/origin metadata.

The router owns arbitration, note lifetime, duplicate/echo policy, source-scoped panic and reconnect reconciliation. Transport adapters only parse/serialize and report link state. DSP must not parse BLE packets or know UI widget details.

### 3.3 State synchronization

Implement explicit protocol state:
- protocol and schema version;
- session/connection generation;
- monotonically increasing state revision;
- full-state snapshot and acknowledgement;
- stale-generation/stale-revision rejection;
- RESYNC request/response;
- source-scoped cleanup of incomplete multi-message values (e.g. 14-bit CC pairs);
- explicit no-echo handling for state received from the host.

On reconnect, do not reuse an old port identity, sequence counter or state buffer as though it belonged to the new session. Clear session-owned transient state and establish a new handshake before accepting incremental updates. This is specifically intended to prevent the stale-generation/buffer/port-ID problem previously encountered in Moog55.

## 4. Firmware-first staged sequence

### F0 — Hardware and recovery baseline (no flashing)

Record the actual FM-1 hardware revision and stock V16 behavior. Preserve all known-good stock behavior. Identify USB descriptors/VID/PID, BLE service/characteristic, MCU/SDK evidence if obtainable, flash layout and vendor update mechanism. Establish a verified backup and a recovery route before any write operation.

**Exit gate:** hardware identity and a credible recovery procedure are documented and independently reviewed. If not, firmware remains unflashed.

### F1 — Feature inventory and parity contract

Freeze the WebPlayer's current feature inventory as the reference baseline. Inventory every control, page, parameter, preset action, audio function, diagnostic, MIDI operation and host-dependent capability. Map each item to:
- portable engine/service;
- physical FM-1 control and screen route;
- WebPlayer route;
- native iOS/CoreMIDI host route;
- DAW route;
- tests and acceptance evidence.

The small FM-1 display must use pages, focus, encoder navigation, context actions and status views to expose the full feature set. It may show fewer values simultaneously, but it must not omit access to a feature. The 27 piano keys always remain musical input; do not repurpose them as menu shortcuts.

**Exit gate:** no unclassified WebPlayer feature; every not-yet-supported item has an explicit status and implementation stage.

### F2 — Portable firmware core (host-buildable first)

Build and test the portable C core without depending on the FM-1 screen or vendor SDK:
- normalized event model and source ownership;
- central MIDI router and echo prevention;
- note allocator/held-note ownership and panic recovery;
- parameter/state registry;
- preset serialization and validation;
- DSP/audio processing interfaces;
- state synchronization and RESYNC;
- diagnostics and error reporting.

Use host-native unit tests, sanitizers, C/C++ header compatibility and deterministic test vectors. The core must expose complete state to both firmware UI and WebPlayer adapters.

**Exit gate:** portable core tests pass, event/state contracts are versioned, and feature registry matches the F1 inventory.

### F3 — Physical FM-1 firmware integration

Only after F0 and F2:
- add the verified hardware HAL and USB/BLE adapters;
- connect all 27 keys, encoders, buttons and display to the shared model;
- expose every feature through a navigable screen flow;
- implement independent master/audio routing and explicit monitoring/bypass status;
- implement persistent preset operations only through validated storage boundaries;
- provide boot status, diagnostics, safe panic and connection feedback.

The FM-1 display is a compact control surface for the full engine, not a separate limited instrument. Include an explicit feature-access map in the UI tests.

**Exit gate:** every feature in the F1 matrix is reachable or explicitly host-only; no dead controls; no hidden engine features without a documented access path.

### F4 — Automated parity and protocol verification

Run the same behavioral test vectors against:
- portable firmware core;
- WebPlayer state/parameter adapter;
- native host protocol adapter when available.

Test parameter defaults/ranges, preset round-trips, note-on/off, overlapping notes, source isolation, CC123, echo loops, reconnect, stale snapshots, RESYNC, queue saturation and panic. Add a machine-readable parity report to CI.

**Exit gate:** no unexplained behavior divergence between WebPlayer and firmware for shared features.

### F5 — Transport integration, independently

Validate each transport as its own acceptance lane:
- BLE-MIDI packet parser, timestamp/framing and writes;
- USB-MIDI descriptors, endpoints, enumeration and class compliance;
- disconnect/reconnect and stale-note cleanup;
- independent IN and OUT routing;
- source ownership and feedback suppression.

The stock V16 owner tests already demonstrate physical BLE note input to a host and bidirectional note triggering in the tested MIDI Connect host when IN and OUT are both enabled/routed. This is evidence for the tested stock-V16 host path, not proof that custom firmware's adapters are implemented or that every physical control mapping is known.

**Exit gate:** transport-specific tests and physical captures pass separately. Do not infer USB support from BLE support.

### F6 — iPhone native host and WebPlayer integration

Ordinary iOS Safari/Chrome does not expose Web MIDI in the tested environment. A native iOS host using CoreMIDI (with BLE MIDI and, if validated, USB MIDI) must provide the device endpoints to the WebPlayer through a defined bridge. Keep the bridge API narrow and versioned.

The native host must:
- enumerate input and output separately;
- expose stable endpoint identities for the active session;
- send/receive MIDI without routing loops;
- provide reconnect generations and state resync;
- surface audio input/output capability separately from MIDI;
- preserve the WebPlayer feature model and diagnostics.

Apple documents CoreMIDI as the iOS API for hardware MIDI endpoints and BLE-MIDI peripherals. Do not equate this with browser Web MIDI support.

**Exit gate:** real iPhone test for IN and OUT independently, then combined; reconnect, latency and audio routing recorded.

### F7 — GarageBand and other DAW acceptance

GarageBand iPhone is a compatibility target, not the owner of the FM Tune feature set. Apple documents connecting Bluetooth MIDI devices to play and control GarageBand Touch Instruments. That establishes a supported controller-input path. It does not establish that GarageBand offers arbitrary MIDI note output back to the FM-1 or full bidirectional DAW control.

Therefore:
- test FM-1 → GarageBand as controller input;
- verify which buttons/CCs GarageBand actually recognizes;
- treat GarageBand → FM-1 general MIDI output as unsupported until a real supported path is demonstrated;
- use the FM Tune native CoreMIDI host or another DAW with explicit MIDI output for full bidirectional validation;
- test audio recording/monitoring separately from MIDI control.

**Exit gate:** a capability matrix by host and direction, with no generalized claims based on one application.

### F8 — Release candidate and flash authorization

Before any firmware write:
- exact target build, commit, compiler/toolchain and binary hash;
- verified backup and restore/recovery instructions;
- hardware revision and bootloader compatibility;
- memory/stack/CPU/audio deadline measurements;
- independent code/security/license review;
- complete F0–F7 evidence and explicit owner approval.

No flash, merge to main, release or license change is implied by this plan.

## 5. Display and feature parity requirements

The 240×240 display is allowed to be compact, not incomplete.

Required UI behavior:
- every shared feature has a reachable page or action;
- a consistent navigation model across pages;
- visible current mode, selected parameter and edit value;
- clear indication when a parameter is host-controlled or unavailable on-device;
- clear MIDI IN/OUT state and selected route;
- audio input, monitor, bypass and output status separated;
- preset name/slot and unsaved-change indicator;
- nonblocking diagnostics, with the piano keyboard remaining musical input;
- no hidden dependency on a WebPlayer screen to access a core firmware capability.

A feature parity report must list each feature, its firmware screen/action, WebPlayer control, MIDI representation (if any), and automated/physical test.

## 6. GarageBand boundary

GarageBand compatibility must be tested as a host-specific integration layer. The FM-1 firmware must not be constrained to GarageBand's control subset. Core MIDI and BLE-MIDI are system transport capabilities; GarageBand's user-facing feature set is a separate application capability boundary.

The firmware should expose standard, documented MIDI behavior and optional profile mappings. Host-specific translations belong in the host adapter, not in the core DSP or event router.

## 7. Immediate implementation order

1. Produce the F1 WebPlayer feature inventory and parity matrix.
2. Freeze the shared parameter registry and normalized event contract.
3. Audit current FM Tune firmware/runtime and WebPlayer implementations against those contracts.
4. Implement missing portable core/router behavior with host tests.
5. Add display navigation and physical control mapping against the same registry.
6. Add BLE and USB HALs as independently validated adapters.
7. Build the native iPhone CoreMIDI host/bridge.
8. Test GarageBand input, then other DAWs and full bidirectional hosts.
9. Only then consider a flashable candidate, subject to F0 recovery and explicit approval.

## 8. Acceptance principle

A firmware build is not feature-complete merely because it boots, plays notes or displays a few parameters. It is feature-complete only when it implements the shared FM Tune feature contract, exposes all applicable features through the FM-1 control/display model, passes parity tests against the WebPlayer, and passes its transport/host acceptance tests.

## 9. External platform references

- Apple GarageBand for iPhone — Bluetooth MIDI devices can play and control Touch Instruments: https://support.apple.com/en-by/guide/garageband-iphone/chse356a0321/2.3.18/ios/26
- Apple CoreMIDI — system API for communication with hardware MIDI devices: https://developer.apple.com/documentation/CoreMIDI
- Apple MIDI Bluetooth — BLE MIDI peripheral input/output and iOS automatic reconnection behavior: https://developer.apple.com/documentation/coremidi/midi-bluetooth

