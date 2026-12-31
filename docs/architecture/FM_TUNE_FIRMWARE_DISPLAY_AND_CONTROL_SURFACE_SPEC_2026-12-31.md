# FM Tune — Firmware Display and Physical Control Surface Specification

Date: 2026-12-31  
Repository: `d5vnphr62h-lang/fm1une`  
Workstream: PR #61 documentation branch  
Status: **DRAFT DESIGN BASELINE — OWNER REVIEW REQUIRED — NOT IMPLEMENTED**

## 1. Purpose and scope

This document turns the existing F1 feature-access/discoverability contract and the 2026-12-31 screen audit into a concrete firmware UI design. It defines what the operator sees, how the physical controls are intended to behave, and the software boundaries needed to implement the interface safely.

This is a design specification only. It does not claim that the display driver, physical input map, audio path, MIDI transports, persistent preset storage or complete FM Tune firmware target are implemented or hardware-verified.

The design target is the FM-1 240×240 TFT in landscape orientation. All 27 musical keys remain musical input in every UI mode. No menu navigation or confirmation action may consume those keys.

## 2. Normative principles

1. **Discoverability:** every editable parameter is visible with its label, current value and unit before an encoder can change it.
2. **No silent omissions:** every WebPlayer feature has a named device access route or an explicit state: `HOST REQUIRED`, `NOT IMPLEMENTED`, `HARDWARE NOT VERIFIED`, or `DISABLED`.
3. **Truthful status:** UI state must reflect the actual owning subsystem. A requested route or setting is not displayed as active until the subsystem confirms it.
4. **Audio isolation:** display rendering, navigation, storage and diagnostics must not block or allocate in the real-time audio callback.
5. **Stable controls:** MASTER always remains final output trim; OCT−/OCT+ only shift the musical target range; the 27-key keybed remains musical.
6. **Context consistency:** KNOB1–KNOB4 always edit the four assignments visibly shown on the current page.
7. **Explicit destructive/persistent actions:** loading a preset and saving a user preset have visible confirmation/state feedback. Factory slots are never overwritten.
8. **Evidence separation:** browser behavior, portable-core behavior, target-build behavior and physical FM-1 behavior are separate evidence domains.

## 3. Display frame and common page chrome

### 3.1 Display constraints

- Logical display: 240×240 pixels.
- Orientation: landscape as established by the physical FM-1.
- The renderer must use the complete active display area; no assumed black side/bottom band.
- Use fixed, deterministic layout regions. Avoid scrolling as the primary way to reach controls.
- Text must remain legible at the native panel resolution. Prefer short labels and explicit units over decorative graphics.
- No colour is a sole carrier of meaning; pair colour with text, shape or icon.

### 3.2 Common layout

Every operational page uses the following logical regions. Exact pixel coordinates and font metrics are to be frozen during the renderer implementation and checked against the real panel.

| Region | Required content |
|---|---|
| Header | Page name; page index/total; active preset slot/name; unsaved marker |
| Main | Page-specific live data, controls or list |
| Parameter strip | Four KNOB1–KNOB4 labels and current values, always in fixed order |
| Focus/status | Focused parameter, full value/unit, concise control hint; audio/MIDI/error indicators as space permits |

The four knob assignments must remain visible on every page, including HOME and pages that primarily show lists or telemetry. If a parameter is unavailable, retain its slot and show a clear unavailable reason rather than silently reassigning it.

### 3.3 Status vocabulary

Use these exact semantic states consistently:

- `READY`: subsystem reports operational and ready.
- `ACTIVE`: subsystem confirms the function is currently active.
- `HOST CONTROLLED`: operation is owned by the connected phone/host, not the FM-1.
- `HOST REQUIRED`: this feature requires a host capability not available on-device.
- `NOT IMPLEMENTED`: no implementation is present.
- `HARDWARE NOT VERIFIED`: code/spec exists but target hardware behavior has not been validated.
- `DISABLED`: intentionally unavailable in the current configuration.
- `ERROR`: subsystem reports a fault; include a concise reason/code when possible.

Never show `ACTIVE` based only on a user request or UI toggle. Use confirmed runtime state.

## 4. Page map and initial knob assignments

The current F1 registry is the source baseline for the assignments below. This specification preserves those assignments as the initial mapping, while identifying mappings that must be redesigned before the contract can be frozen. It does not claim that every mapped parameter has complete firmware processing.

| Page | Physical page button | KNOB1 | KNOB2 | KNOB3 | KNOB4 | Design disposition |
|---|---|---|---|---|---|---|
| HOME | HOME | Input gain | Output level | Retune | Flex | Keep as live overview/primary controls |
| PITCH | SEL | Retune | Flex | Humanize | Vibrato | Keep; unavailable parameters must be marked truthfully |
| INPUT | No dedicated button | Input gain | Output level | **TBD** | **TBD** | Existing registry duplicates two parameters; do not treat as four unique controls |
| ENV | ENV | Gate threshold | Compressor threshold | Compressor ratio | Makeup gain | Keep; show units and live reduction/gate state |
| EQ | EDIT | High-pass | Low-mid | Presence | Air | Keep; show band labels and units |
| FX | FX | **TBD** | **TBD** | **TBD** | **TBD** | Existing registry reuses unrelated controls; must be redesigned around actually implemented effects |
| ECHO | LFO | **TBD** | **TBD** | **TBD** | **TBD** | Existing registry reuses unrelated controls; no dedicated echo/LFO parameter bank established |
| SCALE | No dedicated button | Root | Scale | Retune | Flex | Keep; selectors must be reachable without hidden gestures |
| MIDI | GLO | **TBD** | **TBD** | **TBD** | **TBD** | Existing registry maps audio/pitch controls; redesign around MIDI endpoint and transport status only where target supports it |
| ARP | ARP | **TBD** | **TBD** | **TBD** | **TBD** | Show NOT IMPLEMENTED until actual arpeggiator parameters and engine exist |
| SEQ | SEQ | BPM | Swing | Length | Loop | Keep as current baseline; step editing remains a separate unresolved requirement |

### 4.1 Rules for TBD pages

- Do not fill TBD slots with repeated parameters merely to make the page look complete.
- Do not expose a knob assignment for a feature whose processing path does not exist on the target.
- Where fewer than four valid parameters exist, show the unused positions as `—` or `NOT AVAILABLE`.
- FX and ECHO must not be conflated. FX is for implemented character/effect algorithms; ECHO/LFO is for actual delay/modulation controls once implemented.
- MIDI controls must not be used as a disguised audio parameter page. Endpoint selection and connection state are the primary purpose if the firmware transport supports them.
- ARP remains explicitly unavailable until a tested engine exists.

## 5. HOME page content

HOME is the live-performance overview and the default page after boot or HOME press.

Required fields:
- current input/source state, with `HOST CONTROLLED` where applicable;
- detected note or `UNVOICED`;
- target note;
- detected F0 in Hz, when a valid estimator result exists;
- cents deviation/correction amount;
- confidence/voicing state;
- input level and peak/clipping state, when valid telemetry exists;
- correction/processing state;
- bypass and monitor state, independently represented;
- active algorithm;
- preset slot/name and unsaved marker;
- four primary knob assignments and values.

Missing telemetry must be shown as unavailable, not as zero. For example, an unavailable F0 estimate is `F0 —`, not `0 Hz`.

## 6. Page-specific content contract

| Page | Main content required |
|---|---|
| PITCH | detected/target note context; retune, flex, humanize and vibrato values; explicit availability per parameter |
| INPUT | input source/device and input status; gain and level/peak/clipping; host-owned source selection clearly labelled |
| ENV | gate state/threshold; compressor threshold, ratio, makeup and gain-reduction telemetry if available |
| EQ | four band controls with units; enabled/bypass state if implemented |
| FX | list/state of actual supported algorithms and their real parameters; unsupported modes visibly disabled/unavailable |
| ECHO | actual delay/echo and modulation state/parameters only when implemented; otherwise NOT IMPLEMENTED |
| SCALE | root, scale, selected target and quantization status |
| MIDI | MIDI IN and MIDI OUT independently; selected endpoint names; connected/disconnected/error/reconnect states; channel/transport details where supported |
| ARP | NOT IMPLEMENTED until engine and controls pass acceptance tests |
| SEQ | transport state, BPM, swing, length, loop, current step and sequence activity; fixed-sequence limitation must be explicit until an editor exists |
| PRESETS | 12 factory + 4 user slot list, selected slot/name, load state, unsaved marker; storage domain must be identified |
| HELP | control legend and current-page context; no hidden undocumented gestures |

PRESETS and HELP are required destinations even though the current F1 page registry does not list them as parameter pages. They may be implemented as overlays/subviews with explicit navigation and return behavior. The final page count and index convention must be frozen before coding.

## 7. Physical control semantics

These are the intended semantic assignments from the existing F1 discoverability contract. Actual electrical/event IDs and physical delivery remain HARDWARE-PENDING.

| Control | Required behavior |
|---|---|
| MASTER encoder | Always adjusts final output trim; never page-dependent |
| SELECT encoder rotate | Moves focus through the four visible knob assignments or through the active list, according to the visible focus context |
| SELECT press | Enters/exits parameter edit or confirms the currently focused list/action; the screen must show which action is active |
| PRESETS encoder rotate | Browses preset slots without loading them |
| PRESETS press | Requests load of the highlighted preset; show confirmation/state feedback before replacing unsaved working state |
| ALGORITHM encoder rotate | Selects among algorithms actually available on the target |
| ALGORITHM press | Confirms selection; unavailable algorithms cannot be activated |
| KNOB1–KNOB4 | Edit only the corresponding visible assignment on the current page |
| OCT− / OCT+ | Shift musical target range only; bounded range must be shown; never navigate menus |
| FX / SEL / ENV / LFO / EDIT / GLO / ARP / SEQ | Open their corresponding named page; unavailable pages still open and explain status |
| HOME | Return to live overview without changing the 27-key musical role |
| SAVE | Save only to a user slot; require explicit destination and confirmation; never overwrite factory slots |
| PLAY/STOP | Start/stop the supported engine/sequence context; show state and reject unsupported action visibly |
| REC | Start/stop only if a target recording implementation exists; otherwise show HOST REQUIRED or NOT IMPLEMENTED |
| 27 keys | Musical Note On/Off input in all UI modes; never menu shortcuts |

### 7.1 Focus model

- Exactly one UI focus target is active at a time.
- The focused item is visually distinct and named in the focus/status region.
- On a parameter page, SELECT rotation cycles KNOB1–KNOB4 focus; the corresponding physical knob changes only that parameter.
- On a list page (PRESETS, MIDI endpoint list, HELP index), SELECT rotation moves the list cursor; SELECT press confirms.
- The screen must visibly indicate whether SELECT currently controls parameter focus, list selection or edit confirmation.
- Do not rely on double-click or long-press unless a physical event has been confirmed and the gesture is explicitly displayed in help.

This focus model is a proposed clarification of the earlier semantic contract and requires owner approval before implementation.

### 7.2 Preset safety

- Factory slots are read-only.
- User slots are the only save destinations.
- SAVE must not silently fall back to U1.
- Before a save, show destination slot and preset name; require confirmation.
- Before loading a preset while unsaved changes exist, show a discard/return decision.
- Persistent storage must be power-loss-safe and respect FM-1 internal-memory constraints. Do not assume SD storage.
- The UI must distinguish factory preset identity from the current working copy.

## 8. Input event and UI state architecture

Recommended logical pipeline:

`Physical input event → input normalization → UI control router → UI state model → parameter command / action request`

Rules:
- Normalize encoder direction, button press/release and key down/up before UI handling.
- Preserve source and event ownership for musical key events.
- Apply debouncing and event-rate limits in the hardware adapter, not in the renderer.
- The UI router emits commands; it does not write DSP mutable state directly.
- Parameter changes are submitted through the owning control/runtime API and acknowledged through state snapshots.
- UI navigation and display refresh must not delay audio processing.
- A panic/stop/reconnect event must not leave the UI displaying stale active state.

## 9. Telemetry snapshot contract

The renderer consumes an immutable, versioned snapshot. It must not read mutable DSP internals directly.

Minimum logical fields (availability is explicit per field):
- snapshot sequence/version and monotonic timestamp;
- input source and source status;
- input RMS, peak and clipping;
- pitch validity/voicing, F0 Hz, note, confidence;
- target note, cents deviation and correction-active state;
- key/root and scale;
- input gain and output trim;
- bypass and monitor actual state;
- algorithm identity and availability;
- MIDI IN and MIDI OUT state independently, including endpoint identity where available;
- preset slot, name, factory/user identity and dirty/unsaved state;
- engine and sequence transport state;
- active page/focus/edit context;
- diagnostic severity, stable error code and short display text.

Each telemetry field must distinguish at least: valid value, unavailable, stale and error. Do not overload numeric zero to mean missing.

Concurrency:
- DSP/control owners publish snapshots using a bounded, non-blocking handoff suitable for the target.
- UI reads a coherent snapshot copy at its own cadence.
- No heap allocation, blocking lock, file I/O or display bus transfer occurs in the audio callback.
- Display update cadence is independent of audio block cadence and may be reduced when the system is under load.

## 10. Display abstraction and rendering boundary

Required layers:
1. **Display HAL adapter:** panel initialization, orientation, framebuffer/region transfer, backlight if supported, error reporting.
2. **Renderer:** deterministic drawing of page model and common chrome; no DSP or hardware input ownership.
3. **UI state/controller:** page, focus, selection, dirty state, navigation and confirmation state.
4. **Control router:** normalized physical events to UI actions or musical input.
5. **Telemetry provider:** immutable state snapshot from DSP, audio, MIDI, preset and runtime owners.

The portable UI model must be testable without a physical display. The PI32v2 probe is not evidence that the FM Tune display adapter exists; do not reuse probe-only rendering as product implementation without a separately verified adapter contract.

## 11. Acceptance criteria

| ID | Acceptance requirement | Evidence required |
|---|---|---|
| UI-01 | Full 240×240 active display area and correct landscape orientation | target render test + physical panel check |
| UI-02 | Common chrome shows page, position, preset and dirty state | renderer/golden test |
| UI-03 | Four knob labels and values remain visible on every editable page | page model + renderer tests |
| UI-04 | Focused parameter name/value/unit always visible | state-transition and render tests |
| UI-05 | Missing/stale/error telemetry is never shown as a valid zero | telemetry and renderer tests |
| UI-06 | HOME displays note/target/F0/cents/confidence and input level when valid | snapshot fixture + render test |
| UI-07 | MIDI IN and OUT states are independent and truthful | routing tests + target evidence |
| UI-08 | Preset load/save protects factory slots and unsaved state | state-machine tests + storage tests |
| UI-09 | SELECT behavior is explicit in parameter and list contexts | input/state-machine tests |
| UI-10 | MASTER remains final output trim on every page | control-router tests |
| UI-11 | OCT−/OCT+ only change musical target range | control-router tests |
| UI-12 | All 27 keys remain musical Note On/Off input on every page | event ownership tests + physical test |
| UI-13 | Unsupported features show the correct unavailable state | page/feature status tests |
| UI-14 | UI and display work do not block audio callback | static architecture checks + target profiling |
| UI-15 | Error, panic, stop and reconnect states update without stale ACTIVE display | state-transition tests |
| UI-16 | Physical control event mapping is verified, not guessed | F0 hardware evidence and repeatable test record |

A passing renderer test does not prove physical panel or physical control operation. Hardware criteria require physical FM-1 evidence.

## 12. Open design decisions requiring owner review

The following are intentionally not silently decided:

1. **SELECT rotation scope:** proposed behavior is parameter focus on parameter pages and list cursor on list pages. Confirm this model.
2. **Page count/index:** should PRESETS and HELP be counted as numbered pages or treated as overlays?
3. **INPUT page:** choose two additional genuinely independent, implemented parameters or retain two visible assignments and mark KNOB3/4 unused. Do not duplicate values.
4. **FX page:** determine which effect engines/parameters are approved for firmware and available under the target resource budget.
5. **ECHO/LFO page:** decide whether a real delay/echo and modulation engine is in scope; otherwise retain explicit NOT IMPLEMENTED.
6. **MIDI page:** decide the minimum firmware endpoint/transport controls after the USB/BLE target transport contract is verified.
7. **PRESETS press/load:** confirm whether loading requires a second confirmation always or only when unsaved changes exist.
8. **REC:** confirm whether recording is a firmware requirement or a host-only function.
9. **HOME density:** confirm whether the full telemetry set fits legibly at 240×240 or whether some diagnostics are moved to a dedicated status/help view while remaining discoverable.
10. **Page-button availability:** confirm whether all listed physical page buttons are present and individually addressable on the actual FM-1 hardware. Their event mapping remains HARDWARE-PENDING.

## 13. Implementation sequence

1. Owner review and freeze of this interaction/page contract.
2. Finalize page registry and parameter IDs, labels, units, ranges, defaults and availability.
3. Define and test the UI state machine and immutable telemetry snapshot.
4. Implement host-independent renderer and golden/layout tests.
5. Verify the actual panel/display HAL and physical input event map under the separate F0 hardware/recovery gate.
6. Implement target display adapter and control router against verified hardware facts.
7. Integrate the portable runtime and DSP only after F0/F1 gates permit it.
8. Run target acceptance tests and physical FM-1 validation; do not infer success from the isolated probe build.

## 14. Evidence and change boundary

Source baseline: the PR #61 branch's F1 registry and the 2026-12-31 screen/proposal audit. The existing F1 registry is treated as an inventory baseline, not an owner-frozen design. This document proposes a more explicit control/focus model and flags gaps rather than rewriting the existing evidence as implementation.

Documentation-only change. No firmware, DSP, WebPlayer, hardware, license, default branch or PR merge state is changed by this specification.


## 12.1 Recommended default decisions — proposed, not owner-approved

To keep the design moving without disguising unresolved implementation as complete, the following defaults are recommended for the next review. These are proposals only; they do not freeze the owner contract.

| # | Decision area | Recommended default | Reason / constraint |
|---|---|---|---|
| 1 | SELECT rotation | Parameter pages: rotate focus across KNOB1–KNOB4; press selects the focused assignment for editing. List pages: rotate list cursor; press confirms. A second press exits edit. | One consistent encoder; current mode is always displayed. No hidden gestures. |
| 2 | Page count/index | PRESETS and HELP are overlays/subviews, not part of the eleven functional-page count. Show the parent page in the header when an overlay is open. | Keeps the existing functional page registry stable and avoids inflating page numbering. |
| 3 | INPUT knobs | KNOB1 = input gain; KNOB2 = output level; KNOB3/4 = — until two real, supported input parameters exist. | Better to expose two honest assignments than duplicate controls or invent parameters. Source/device selection remains a list/action, not a knob. |
| 4 | FX | Keep the FX page button and page destination, but show only algorithms and parameters proven to exist in the target build. Unsupported character effects are visibly NOT IMPLEMENTED or HARDWARE NOT VERIFIED. | Browser Robot/Telephone/feedback paths do not prove firmware parity. Do not invent a parameter bank. |
| 5 | ECHO/LFO | Retain the page destination as a status/availability page; do not assign knobs until a real delay/modulation engine and parameter contract are accepted. | No dedicated target parameter bank is currently established. |
| 6 | MIDI | Treat MIDI as a transport/status page first: independent IN and OUT state, endpoint identity, channel and fault/reconnect state. Use KNOB1–4 only for selectable transport parameters that are actually supported; otherwise show —. | Prevents unrelated audio parameters from masquerading as MIDI controls. |
| 7 | PRESETS load | Loading without unsaved edits may load immediately after PRESETS press. If dirty, require explicit confirm/discard or cancel. SAVE always requires an explicit user destination and confirmation. | Avoids unnecessary friction while protecting unsaved work and factory slots. |
| 8 | REC | Firmware default is HOST REQUIRED unless a target recording path is implemented, stored and tested. Keep browser MediaRecorder behavior host-side. | Browser recording is not evidence of an FM-1 recording subsystem or storage path. |
| 9 | HOME density | HOME shows performance-critical live values first: detected/target note, F0/cents/confidence, input level/peak, correction, bypass/monitor and preset/dirty state. Detailed diagnostics live in a separate HELP/STATUS subview. | Preserves a readable performance display at 240×240 without hiding diagnostic access. Missing telemetry remains explicit. |
| 10 | Page buttons | Treat documented button names as semantic destinations, but do not assume event IDs or complete availability until F0 physical inspection proves them. Missing controls are HARDWARE NOT VERIFIED, not emulated through the 27 keys. | Prevents guessed hardware mappings and preserves the musical keybed rule. |

### Recommended decision status

- Proposed defaults: **10**
- Owner-approved decisions: **0**
- Implementation status: **NOT IMPLEMENTED**
- Hardware status: **HARDWARE-PENDING**

These recommendations are sufficient for a coherent next design revision, but must not be described as owner-approved until the owner explicitly accepts or changes them.
