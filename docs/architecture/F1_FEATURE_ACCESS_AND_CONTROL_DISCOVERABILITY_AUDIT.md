# FM Tune — F1 feature access, control discoverability and parity audit

Date: 2026-12-21  
Project: FM Tune / FM1UNE  
Status: source audit and UI contract; documentation only  
Base workstream: `architecture/firmware-first-feature-parity-2026-12-20` (Draft PR #24)

## 1. Purpose

This document turns the firmware-first parity rule into an implementation and acceptance contract. It specifically prevents the first-firmware failure mode seen in the Moog55 work: capabilities designed in the WebPlayer becoming absent, inaccessible or undiscoverable on the physical display.

The FM-1 display may show fewer values at once. It may not hide the existence of a function, provide no route to it, or require the operator to memorize undocumented button combinations.

**Hard rule:** every WebPlayer-visible feature must have a named firmware access route or a visible, reasoned status such as HOST REQUIRED, NOT IMPLEMENTED, HARDWARE NOT VERIFIED or DISABLED. No silent omissions.

## 2. Source baseline inspected

The audit inspected the current `main` source for:

- `web-player/app.js`
- `web-player/index.html`
- `web-player/worklet/fm1-media-processor.js`
- `docs/MIDI_PROTOCOL.md`
- `docs/FEATURE_PARITY.md`
- `docs/VOICE_ENGINE_SPEC.md`
- `firmware/README.md`
- `firmware/portable/fm1_firmware_runtime.c` and its header
- `dsp-core/` public headers and implementation files
- existing native, WebAssembly and WebPlayer parity tests

The audit also inspected the proposed firmware-first plan in Draft PR #24 and the independent MIDI port-enumeration changes in Draft PR #22.

This is a repository source audit. It is not a physical FM-1 test, a vendor-target build, or proof that the stock firmware's physical control map is known.

## 3. Current implementation facts

### 3.1 Already shared between WebPlayer and portable firmware

The repository documents and tests shared C implementations for:

- scale/key quantization;
- absolute-note pitch slew / retune;
- voiced-confidence hysteresis and octave-jump guard;
- dual-head time-domain pitch shifting;
- input gain, high-pass, gate/expander and compressor;
- four-band EQ;
- sequence timing, BPM/swing, loop advance and tie/rest resolution.

The WebPlayer calls the shared C core through WebAssembly; the portable firmware adapter calls the same core natively. This is the correct foundation. Do not fork these algorithms into separate JavaScript and firmware implementations.

### 3.2 Known parity gaps — must remain visible

| Capability | Current source status | Firmware policy |
|---|---|---|
| YIN F0 estimator / candidate selection | Browser AudioWorklet implementation; not in portable firmware adapter | Mark HOST-ONLY / NOT PORTED until a shared or target-validated estimator exists |
| Output gain and hard peak ceiling | WebPlayer-side implementation; not in shared DSP core | Do not claim parity; port and test before feature-complete firmware |
| Robot / telephone / feedback character effects | WebPlayer-side implementation; not in portable firmware adapter | Expose as unavailable or host-required until implemented and tested |
| Microphone/file capture, monitor and recording | Browser platform adapter; physical audio path not verified | Separate audio-HAL workstream; never imply BLE MIDI transports audio |
| Physical 27-key mapping | WebPlayer has 27 visual keys; physical note map not verified | Preserve all 27 keys as musical input; confirm note/velocity/down/up mapping in F0 |
| Physical encoders, buttons and TFT | UI semantics are specified, but target HAL and actual device mapping are not verified | Do not hard-code guessed hardware IDs |
| USB-MIDI and BLE-MIDI firmware adapters | Stock BLE MIDI host observations exist; custom firmware transport implementation is not established | Validate USB and BLE independently; stock behavior is not proof of custom firmware support |
| Native iOS/CoreMIDI host | Separate planned integration | Show host/transport status explicitly; do not imply ordinary iOS Safari has Web MIDI |

### 3.3 WebPlayer surface and functional areas

The current WebPlayer source exposes these control areas:

- HOME
- PITCH
- INPUT
- ENV
- EQ
- FX
- ECHO
- SCALE
- MIDI
- ARP
- SEQ

It also contains:

- four context-sensitive knobs;
- MASTER, SELECT, PRESETS and ALGORITHM encoders;
- octave down/up;
- SAVE;
- PLAY/STOP and REC;
- microphone/lavalier or audio-file source selection;
- input-device selection;
- key/root and scale selection;
- MIDI connect and independent MIDI IN / MIDI OUT selection in the PR #22 draft;
- bypass, monitor and feedback toggles;
- audio output route selection;
- a 27-key musical keyboard;
- audio meters, clipping, pitch/frequency/confidence/target telemetry and diagnostic status;
- 12 factory preset definitions and four user slots in the current WebPlayer code;
- sequence controls for BPM, swing, length and loop.

A control or page appearing in the HTML is not proof that its underlying DSP function is complete. The parity matrix must distinguish control surface, state handling, actual processing, host dependency and test evidence.

## 4. Required discoverability model on the physical FM-1

### 4.1 The operator must never be blind

Every display page must show, at minimum:

1. page name and page position (for example `PITCH 2/8`);
2. the four active KNOB1–KNOB4 assignments, with short but unambiguous parameter names;
3. the current value and unit for the focused parameter;
4. which encoder/button action changes, selects, confirms or exits;
5. the active preset/slot and an unsaved-change marker where applicable;
6. transport and audio status relevant to that page;
7. a visible unavailable/host-required state for anything not executable on-device.

No parameter may be editable through an encoder while its name and current value are hidden.

### 4.2 Context help and control legend

Provide a discoverable control-help view reachable from a clearly labelled action (for example a long-press on SELECT only if the physical event supports it and the display explicitly advertises it). The help view must list the actual control names and their current context:

- MASTER — output level;
- SELECT — focus/navigation; press to confirm;
- PRESETS — browse preset slots; press to load;
- ALGORITHM — choose an available algorithm; press to confirm;
- KNOB1–KNOB4 — the four parameters currently shown on screen;
- OCT− / OCT+ — shift the musical target-key range;
- FX, SEL, ENV, LFO, EDIT, GLO, HOME, SAVE, ARP, SEQ, PLAY/STOP and REC — current function and availability.

Do not rely on hidden long-presses, undocumented double-clicks or remembered combinations. If a gesture exists, show it in the UI and include it in the control test.

### 4.3 Consistent navigation

Use one consistent model throughout:

- SELECT encoder rotates focus / list selection.
- SELECT press confirms or enters edit mode.
- HOME returns to the live-performance page.
- A page button opens its named page.
- KNOB1–KNOB4 edit the four labelled parameters shown on the current page.
- PRESETS browses; press loads; SAVE writes only to a user slot after explicit confirmation.
- MASTER always controls the final output trim and is never silently reassigned.
- OCT− / OCT+ affect the musical target range only.
- PLAY/STOP and REC have separate, visible running/recording states.

The final physical behavior must be reconciled with the actual F0 hardware map. This is the required semantic UI contract, not a claim that the current stock buttons have already been verified.

### 4.4 27-key rule

All 27 physical keys remain musical input in every mode. They must not become menu shortcuts, page selectors, confirmation keys or diagnostic hotkeys. Key-down and key-up are separate events; held-note ownership must be preserved through source changes and reconnects.

### 4.5 Diagnostic visibility

Diagnostics must not cover or disable the musical keybed. On the physical display, diagnostics should be a compact status page or a non-blocking status strip. At minimum show:

- audio input present / absent;
- input level and clipping;
- pitch detected / unvoiced and confidence;
- target note and correction state;
- bypass and monitor state;
- MIDI IN and MIDI OUT independently;
- connection generation/reconnect state where available;
- preset slot and unsaved state;
- errors and unavailable capabilities.

## 5. Initial page-to-feature access matrix

This table is the minimum navigation contract. Parameter labels and ranges must ultimately come from the shared machine-readable parameter registry, not duplicate hard-coded UI strings.

| Page / action | WebPlayer function area | Firmware access requirement | Current implementation caveat |
|---|---|---|---|
| HOME | live input, pitch/target, levels and main controls | live overview with status and four labelled primary controls | display/HAL not yet integrated |
| PITCH | retune, flex, humanize, vibrato | all four parameters editable and values visible | shared pitch core exists; F0 estimator still browser-only |
| INPUT | source, input gain, output level, input device | input status/settings where hardware supports them; host-only source selection explicitly labelled | physical audio path unverified |
| ENV | gate threshold, compressor threshold/ratio/makeup | all implemented dynamics parameters reachable with units | shared dynamics core exists; exact spec coverage must be checked |
| EQ | high-pass, low-mid, presence, air | all four bands reachable with current values | shared EQ core exists |
| FX | effect/character controls | expose each actual implemented effect; show unavailable items rather than dead controls | character effects are not at firmware parity |
| ECHO / LFO | delay/echo and modulation controls | separate named parameter groups; never imply LFO controls are active if they are not | current WebPlayer page mapping reuses controls; feature implementation needs audit |
| SCALE | root, scale, correction controls | key/scale selection with explicit labels | shared quantization core exists |
| MIDI | MIDI input/output and routing status | show IN and OUT independently, selected endpoint and connection state | PR #22 improves WebPlayer selectors; physical firmware adapters unverified |
| ARP | arpeggiator page | visible NOT IMPLEMENTED / HOST REQUIRED until actual arpeggiator exists | current WebPlayer code explicitly reports ARP not implemented |
| SEQ | BPM, swing, length, loop, step playback | sequence editor/status and start/stop; every control must have a visible value | shared timing and tie/rest core exists; full editor/control parity must be verified |
| PRESETS | 12 factory + 4 user slots in current app | browse all 16; protect factory slots; show selected name/slot and unsaved state | current WebPlayer persistence is browser localStorage, not device storage |
| SAVE | save working state | explicit user-slot save, confirmation and power-safe storage | hardware persistence format not yet validated |
| ALGORITHM | clean/robot/telephone selection | show available modes and disable unsupported modes visibly | WebPlayer mode selection exists; effects not all portable |
| MASTER | final output level | always visible, independent of page | output clamp/ceiling not shared yet |
| OCT− / OCT+ | musical keybed range | octave shift only; keybed stays musical | physical mapping unverified |
| PLAY/STOP | audio engine start/stop | visible engine state and deterministic stop cleanup | target audio HAL unverified |
| REC | recording | show recording state, destination and capability | browser recording exists; firmware record path unverified |
| BYPASS / MONITOR / FEEDBACK | audio routing and effect safety controls | independent status and explicit on/off feedback | hardware audio path unverified |
| AUDIO ROUTE | system/speaker/Bluetooth route selection | host-managed routing marked HOST CONTROLLED; never pretend FM-1 chooses phone route | browser/OS-specific |
| DIAGNOSTICS | meters, F0, confidence, MIDI/audio status | compact status view; never obscure keybed or hide errors | diagnostics exist in WebPlayer; target telemetry not integrated |

## 6. Shared feature registry — required fields

Before the firmware UI grows, define one machine-readable registry (JSON or equivalent schema) with these fields for every feature and parameter:

- stable semantic ID;
- display label and short label;
- data type;
- canonical unit;
- minimum, maximum, step and default;
- validation/clamping rule;
- persistence scope (volatile, preset, global);
- owning subsystem;
- WebPlayer availability;
- portable-core availability;
- firmware availability;
- host-required flag and reason;
- MIDI protocol/version mapping, if any;
- page/group and encoder assignment metadata;
- read/write permissions and safe update/coalescing policy;
- test-vector identifier and acceptance status.

The registry must generate or validate both C and JavaScript representations. Until generation exists, CI must compare both representations and fail on missing IDs, mismatched ranges/defaults or unmapped visible controls.

## 7. Mandatory CI and review gates

A firmware or UI PR must not be accepted as feature-complete unless CI can demonstrate:

1. Every WebPlayer page and control ID is classified in the registry.
2. Every parameter has a firmware route, or a visible HOST REQUIRED / NOT IMPLEMENTED / HARDWARE NOT VERIFIED disposition.
3. Every physical button/encoder semantic action has a test; unknown hardware IDs remain explicitly unverified.
4. Every page displays all four active knob labels and values.
5. Every parameter can be reached without using the 27-key musical keyboard as a menu.
6. Factory preset slots cannot be overwritten by SAVE.
7. User preset save/load round-trips the full versioned parameter snapshot.
8. Unsupported modes cannot display a false ACTIVE state.
9. MIDI IN and MIDI OUT are independent and have separate connection/error states.
10. Audio source, monitor, bypass, feedback, recording and output routing are represented independently.
11. Shared DSP behavior is tested with the same deterministic vectors in native C and WebAssembly.
12. The report lists all remaining parity gaps; zero unclassified controls is required, but zero unimplemented features is not required until the relevant product stage.

Add a generated CI artifact named `feature-parity-report` listing each feature, current status, firmware route, WebPlayer route and test evidence.

## 8. Implementation order from this audit

1. Freeze this F1 inventory against the WebPlayer source.
2. Add the machine-readable feature/parameter registry and validate it in CI.
3. Add a firmware display/navigation model that renders registry metadata, not hand-written labels.
4. Add a complete control-help/legend view and visible unavailable states.
5. Extend the parity test so every WebPlayer control/page has a classification and a firmware access route.
6. Port the remaining shared DSP gaps in a measured order; do not promise hardware execution before profiling.
7. Only after the F0 hardware/recovery gate, bind semantic controls to verified FM-1 hardware events.
8. Run the same feature and parameter vectors against WebPlayer and native firmware core.

## 9. Explicit non-claims

- This document does not claim that a vendor-specific FM-1 firmware image exists.
- It does not claim the actual FM-1 MCU, RAM/flash budget, display driver, audio codec, USB descriptors or bootloader are known.
- It does not claim all WebPlayer UI controls currently perform complete DSP processing.
- It does not claim the physical encoder/button map has been captured.
- It does not authorize flashing, merging, release, license changes or overwriting stock firmware.

The first release gate is not "the screen lights up". It is "the operator can discover every available function, see what each control will do, and distinguish implemented, host-only and unavailable features without guessing".
