# FM Tune — Firmware UI State Machine and Telemetry Contract

Date: 2026-12-31  
Repository: `d5vnphr62h-lang/fm1une`  
Workstream: PR #61 documentation branch  
Status: **OWNER-APPROVED DESIGN CONTRACT — NOT IMPLEMENTED — HARDWARE-PENDING**

## 1. Purpose

This document translates the owner-approved display/control specification into a testable software contract for the firmware UI controller, page registry and telemetry boundary.

It is a design artifact. It does not assert that a firmware UI, display HAL, target input map, audio telemetry provider, MIDI transport or persistent preset store exists.

The companion machine-readable registry is:

`docs/architecture/fm1-firmware-ui-page-registry-2026-12-31.json`

The registry preserves the 11 functional page identities from the source-inspected F1 inventory, while applying the owner-approved corrections to invalid/duplicated knob assignments.

## 2. Architectural ownership

| Component | Owns | Must not own |
|---|---|---|
| Input adapter | Electrical/device input, debouncing, event normalization | Page policy, DSP state |
| UI controller | Page, overlay, focus, edit mode, cursor, confirmations | Direct DSP mutation, hardware I/O |
| Parameter command interface | Validated parameter requests and acknowledgements | Rendering |
| Preset service | Factory/user slot identity, load/save and dirty-state lifecycle | Display drawing |
| Telemetry publisher | Coherent snapshot publication from subsystem owners | UI navigation |
| Renderer | Deterministic drawing from UI model + snapshot | DSP reads, storage, input polling |
| Display HAL | Panel init, orientation, transfer and error reporting | Feature policy |

Required direction:

`normalized input → UI controller → command/service request → owner acknowledgement → telemetry/UI model → renderer`

The renderer never reads mutable DSP internals. Display work and storage never execute in the real-time audio callback.

## 3. UI state model

The controller maintains one coherent state value with these logical fields:

| Field | Type / values | Meaning |
|---|---|---|
| page | one of 11 page IDs | Current functional page |
| overlay | NONE / PRESETS / HELP | Current overlay; parent page is preserved |
| select_context | PARAMETER_FOCUS / PARAMETER_EDIT / LIST_CURSOR / ACTION_CONFIRM | Meaning of SELECT in current context |
| focused_knob | 0–3 or NONE | Focused visible knob assignment |
| list_cursor | bounded index or NONE | Current overlay/list selection |
| pending_action | NONE / LOAD_PRESET / SAVE_PRESET / MIDI_SELECT / OTHER | Explicit action awaiting confirmation |
| dirty | boolean | Working state differs from last loaded/saved state |
| selected_preset | factory/user slot identity | Current selected/highlighted preset |
| octave_shift | bounded integer | Musical target range shift only |
| last_error | stable code + severity or NONE | Most recent UI/service error |

No field is inferred from a button request alone. The controller updates confirmed runtime state only after acknowledgement or a subsequent authoritative snapshot.

## 4. Normative state transitions

### 4.1 Parameter pages

1. Entering a parameter page sets `select_context=PARAMETER_FOCUS`.
2. SELECT rotation moves focus cyclically across KNOB1–KNOB4. Unassigned slots remain focusable only if the UI needs to expose their unavailable reason; rotating to them must never create a parameter command.
3. SELECT press changes context to `PARAMETER_EDIT` for the focused, available assignment.
4. While in edit context, only the matching physical KNOBn changes the focused parameter. Other KNOB controls cannot silently edit a different parameter.
5. The next SELECT press exits edit and returns to `PARAMETER_FOCUS`.
6. Page navigation exits edit without applying any additional value and clears stale focus if the destination page has a different assignment set.
7. Parameter values shown on screen are confirmed values. If a command is pending, show pending state; do not claim the new value is active until acknowledged.

### 4.2 List pages and overlays

1. Opening PRESETS or HELP stores the parent page and enters `LIST_CURSOR`.
2. SELECT rotation moves the bounded list cursor.
3. SELECT press confirms the highlighted item/action.
4. PRESETS load is immediate only when `dirty=false`. When `dirty=true`, confirmation choices are DISCARD AND LOAD, CANCEL, and (where supported) SAVE THEN LOAD.
5. SAVE always requires an explicit user slot destination and confirmation. Factory slots are read-only.
6. Closing an overlay returns to the preserved parent page and restores a valid focus context.
7. MIDI endpoint selection uses the same list interaction only if a target transport exposes selectable endpoints. Otherwise the page is status-only.

### 4.3 Global controls

- MASTER changes final output trim on every page and is not page-dependent.
- OCT−/OCT+ change musical target range only, within the defined bound; they never navigate UI.
- HOME returns to HOME and closes overlays. It does not repurpose or consume key events.
- Page buttons open their named page only after their physical event mapping is verified.
- PLAY/STOP and REC issue service requests only where the corresponding target capability exists. Unsupported actions produce an explicit unavailable status.
- All 27 musical keys remain Note On/Off input in every UI context.

### 4.4 Error and lifecycle transitions

- A rejected command returns to the previous confirmed value and exposes a stable error/status.
- Panic, stop, disconnect and reconnect events invalidate stale ACTIVE indicators immediately.
- Stale telemetry is rendered as STALE/UNAVAILABLE, never as a valid zero.
- Display/HAL failure must not block audio or corrupt controller state. The controller retains the last valid model and records a display fault for diagnostics.

## 5. Telemetry snapshot contract

### 5.1 Snapshot envelope

A snapshot is immutable once published and contains:

| Field | Requirement |
|---|---|
| schema_version | Explicit integer major/minor or versioned schema identifier |
| sequence | Monotonically increasing publication sequence |
| timestamp_ticks | Monotonic target tick value; never wall-clock time |
| source_generation | Generation/epoch for source reconnect or reset |
| fields | Typed values with explicit validity state |

Every field uses one of these states:

- `VALID`: value is current and authoritative.
- `UNAVAILABLE`: no provider or capability is present.
- `STALE`: last value exists but exceeded its freshness policy.
- `ERROR`: provider reports a fault; include stable error code.

Numeric zero is a valid measurement and must never encode missingness.

### 5.2 Required field groups

| Group | Minimum fields |
|---|---|
| Audio input | source identity, source status, RMS, peak, clipping |
| Pitch | voiced/unvoiced, F0 Hz, detected note, confidence |
| Correction | target note, cents deviation, correction active/state |
| Musical context | root, scale, octave shift |
| Processing | input gain, output trim, bypass, monitor, algorithm identity/availability |
| MIDI | MIDI IN state and MIDI OUT state independently; endpoint identity, channel and fault/reconnect state where supported |
| Presets | slot identity, name, factory/user, dirty/unsaved, load/save operation state |
| Sequencer | transport state, BPM, swing, length, loop, current step/activity where implemented |
| Diagnostics | severity, stable code, concise display text |
| UI | current page, overlay, select context, focused knob, pending action |

A field's availability state is independent of its numeric/enum payload. Consumers must check state before using payload.

### 5.3 Freshness and consistency

- The producer defines freshness limits per field group; the renderer must not invent them.
- Snapshot sequence and source generation allow the consumer to reject older or pre-reconnect data.
- The UI consumes a coherent snapshot copy, not a mixture of fields from different publication sequences.
- If a snapshot is missed, retain the previous snapshot only until its freshness limit; then mark affected fields STALE.
- Pitch invalidity is represented explicitly as UNVOICED/UNAVAILABLE, not as 0 Hz.
- MIDI IN and MIDI OUT have independent state, error and endpoint fields.

### 5.4 Real-time constraints

- Publication and consumption use a bounded, non-blocking handoff suitable for the target.
- No heap allocation, blocking mutex, file I/O, logging with unbounded latency or display bus transfer occurs in the audio callback.
- The renderer runs at an independent UI cadence and may reduce refresh rate under load.
- Snapshot construction must not perform expensive formatting, string allocation or drawing.
- Strings shown by the renderer are stable IDs/enums resolved through static tables or bounded buffers outside the audio callback.

## 6. Parameter registry contract

Every assignable parameter entry must provide:

- stable parameter ID;
- page ID and knob slot;
- label and unit;
- type (integer, fixed-point, boolean or enum);
- minimum, maximum, default and step/quantization;
- availability state and owning subsystem;
- command ID and acknowledgement semantics;
- persistence policy (working state, factory read-only, user-persisted or transient);
- validation/test reference.

A page may expose fewer than four assignable parameters. Unused slots display `—` or `NOT AVAILABLE`. Duplicate bindings are forbidden unless explicitly justified and separately approved. The current source inventory's repeated INPUT, FX, ECHO and MIDI mappings are not copied as valid assignments.

No parameter may be placed on a firmware knob solely because it exists in the WebPlayer. The target implementation and command owner must be established first.

## 7. Test plan

### State-machine unit tests

- UI-SM-01: default state is HOME, no overlay, no pending action.
- UI-SM-02: SELECT rotation cycles focus through four assignments on parameter pages.
- UI-SM-03: SELECT press enters edit; next press exits edit.
- UI-SM-04: only the focused KNOBn changes the selected parameter.
- UI-SM-05: unassigned slot never emits a parameter command.
- UI-SM-06: SELECT list cursor is bounded and press confirms the focused item.
- UI-SM-07: PRESETS and HELP preserve and restore parent page.
- UI-SM-08: clean preset load follows immediate-load policy.
- UI-SM-09: dirty preset load requires explicit confirm/discard/cancel.
- UI-SM-10: SAVE cannot target a factory slot and requires explicit user slot + confirmation.
- UI-SM-11: HOME closes overlay and returns to HOME.
- UI-SM-12: MASTER remains output trim independent of page.
- UI-SM-13: OCT controls cannot emit page-navigation events.
- UI-SM-14: all 27 keys retain musical Note On/Off ownership in every UI context.
- UI-SM-15: command rejection restores confirmed value and surfaces error.
- UI-SM-16: panic/stop/reconnect clears stale ACTIVE state.

### Telemetry contract tests

- UI-TM-01: valid numeric zero remains distinguishable from unavailable.
- UI-TM-02: stale snapshot/field is marked STALE after configured freshness limit.
- UI-TM-03: older sequence is rejected.
- UI-TM-04: pre-reconnect source generation is rejected after reconnect.
- UI-TM-05: MIDI IN and MIDI OUT can independently be READY, ACTIVE, UNAVAILABLE or ERROR.
- UI-TM-06: invalid pitch does not render 0 Hz or a false note.
- UI-TM-07: renderer consumes a coherent snapshot version.
- UI-TM-08: missing provider yields UNAVAILABLE rather than fabricated defaults.
- UI-TM-09: no audio callback path performs allocation, blocking, storage or display transfer.

### Registry tests

- UI-RG-01: exactly 11 functional pages in the approved order.
- UI-RG-02: PRESETS and HELP are overlays, not numbered functional pages.
- UI-RG-03: each page has exactly four knob slots.
- UI-RG-04: INPUT has only inputGain/outputLevel in KNOB1/2; KNOB3/4 are null.
- UI-RG-05: FX/ECHO/MIDI/ARP have no invented knob assignments.
- UI-RG-06: every non-null knob ID resolves to a parameter registry entry.
- UI-RG-07: no duplicate assignment exists on a page without an explicit exception.
- UI-RG-08: page button names are semantic only until hardware event IDs are proven.

## 8. Implementation order and gates

1. Implement a portable UI state model and deterministic transition tests without hardware dependencies.
2. Implement and validate the parameter/page registry parser and static consistency tests.
3. Define the concrete C telemetry types and bounded snapshot handoff in the portable runtime boundary.
4. Add renderer model/golden tests using fixed telemetry fixtures.
5. Verify the actual panel and physical event IDs under F0; do not guess mappings.
6. Implement display HAL and target event adapter only against verified hardware facts.
7. Integrate with runtime/DSP after F0/F1 gates permit it.

F0 remains NOT RUN; F1 remains IN PROGRESS / NOT PASSED; F2 remains BLOCKED BY F0/F1. These design documents do not change those gates.

## 9. Evidence and change boundary

The 11-page, 24-parameter, 23-control source inventory is pinned to blob `7762fff86ff291466030162a1cec18c26738357b`. It is an inventory baseline, not implementation proof.

The approved page corrections and SELECT interaction are design decisions. Their implementation status remains NOT IMPLEMENTED. Physical mappings remain HARDWARE-PENDING.

Documentation-only. No firmware source, DSP, WebPlayer, target build, hardware, license, default branch or PR merge state is changed.
