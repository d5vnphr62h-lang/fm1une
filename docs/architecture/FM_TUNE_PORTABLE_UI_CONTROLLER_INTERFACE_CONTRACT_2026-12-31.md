# FM Tune — Portable UI Controller Interface Contract

Date: 2026-12-31  
Repository: `d5vnphr62h-lang/fm1une`  
Workstream: PR #61 documentation branch  
Status: **DESIGN CONTRACT — OWNER-APPROVED INTERACTION — NOT IMPLEMENTED**

## 1. Purpose

Define a deterministic, platform-independent interface for the FM-1 UI controller. The controller must be testable with native host tests and must not depend on the FM-1 SDK, display HAL, DSP implementation, MIDI transport or persistent storage.

This contract implements the interaction rules approved in `FM_TUNE_FIRMWARE_DISPLAY_AND_CONTROL_SURFACE_SPEC_2026-12-31.md` and is consistent with the registry in `fm1-firmware-ui-page-registry-2026-12-31.json`.

## 2. Module boundary

The controller is a pure state-transition module:

`current UI state + normalized input event + read-only capability/parameter view → next UI state + zero or more action requests`

It does not:
- access physical GPIO, encoders, display buses or SDK APIs;
- call DSP functions or write DSP state;
- perform storage, MIDI or audio operations;
- allocate memory dynamically;
- block, wait or use locks;
- infer capability from a page label or browser behavior.

Platform adapters normalize physical events. Service owners execute returned actions and later publish acknowledgements/status through the UI model/telemetry boundary.

## 3. Proposed C-facing data model

The names below are proposed interface identifiers. They are not existing APIs and must be implemented with fixed-width, bounded C types.

### 3.1 Stable enums

| Enum | Values |
|---|---|
| Page ID | HOME, PITCH, INPUT, ENV, EQ, FX, ECHO, SCALE, MIDI, ARP, SEQ |
| Overlay ID | NONE, PRESETS, HELP |
| SELECT context | PARAMETER_FOCUS, PARAMETER_EDIT, LIST_CURSOR, ACTION_CONFIRM |
| Event kind | PAGE_ACTIVATE, HOME, SELECT_ROTATE, SELECT_PRESS, KNOB_DELTA, PRESETS_ROTATE, PRESETS_PRESS, ALGORITHM_ROTATE, ALGORITHM_PRESS, OCTAVE_DELTA, SAVE_PRESS, PLAY_STOP_PRESS, REC_PRESS, BACK, SERVICE_RESULT |
| Service result | ACCEPTED, REJECTED, COMPLETED, FAILED |
| Action kind | NONE, PARAMETER_SET, PRESET_LOAD, PRESET_SAVE, ALGORITHM_SELECT, PLAY, STOP, RECORD_START, RECORD_STOP, MIDI_ENDPOINT_SELECT, SHOW_UNAVAILABLE |

Enum values must be explicitly numbered and versioned if persisted or transmitted. Do not rely on compiler enum width for wire/storage formats.

### 3.2 Normalized input event

A normalized event must contain:
- event kind;
- semantic control ID or page ID as applicable;
- signed delta for relative controls;
- parameter value only for a validated value-bearing event;
- source sequence number;
- source generation/epoch;
- optional service correlation token for result events.

The controller must not accept raw electrical pin states or platform-specific key codes.

### 3.3 UI state

Minimum state:
- current functional page;
- current overlay and preserved parent page;
- SELECT context;
- focused knob slot (0–3 or NONE);
- list cursor and list length;
- pending action and correlation token;
- dirty/unsaved state;
- selected preset identity;
- octave shift;
- last stable error/status code.

The state must be fully initialized by an explicit init function. No implicit reliance on zero-filled memory unless the enum definitions deliberately make zero the safe initial state and tests prove it.

### 3.4 Read-only registry/capability view

The controller receives a bounded, immutable view of:
- page descriptors and physical semantic destinations;
- four knob slots per page;
- parameter IDs and target availability;
- list entries and their action type;
- service capabilities such as recording, preset persistence and MIDI endpoint selection.

A slot is editable only if its parameter descriptor is valid and its capability state is supported. HOST_REQUIRED, NOT_IMPLEMENTED, HARDWARE_NOT_VERIFIED and DISABLED states must never generate a PARAMETER_SET action.

## 4. Transition contract

### 4.1 Parameter page

- On entry, SELECT context is PARAMETER_FOCUS.
- SELECT rotation advances cyclically through four slots.
- SELECT press on an available slot enters PARAMETER_EDIT.
- SELECT press in PARAMETER_EDIT exits to PARAMETER_FOCUS.
- KNOB_DELTA generates PARAMETER_SET only for the focused assignment and only in PARAMETER_EDIT.
- KNOB_DELTA on an unavailable/unassigned slot emits SHOW_UNAVAILABLE or no-op; it never remaps to another parameter.
- Page navigation exits edit mode and enters the destination page's initial focus context.
- MASTER and OCTAVE events are global and remain independent of SELECT context.

### 4.2 List context

- SELECT rotation moves the bounded cursor; it must not wrap unless the specific list descriptor explicitly says wrap.
- SELECT press selects/activates the highlighted entry according to its declared action.
- A destructive/persistent action is represented as a pending confirmation, not executed on the first press.
- PRESETS rotation changes the highlighted slot only; PRESETS press requests load.
- Clean preset load may be requested immediately. Dirty preset load opens explicit DISCARD / CANCEL (and SAVE THEN LOAD only if save capability exists).
- SAVE requires a user-slot destination and a second explicit confirmation.
- Factory slot IDs must be rejected by the controller and independently by the preset service.

### 4.3 Service results

- Every action request with asynchronous completion receives a correlation token.
- A result with a stale token or stale source generation is ignored and cannot overwrite current UI state.
- ACCEPTED means queued/accepted, not applied. The UI shows PENDING.
- COMPLETED means the service confirms completion; only then update confirmed state/dirty status.
- REJECTED or FAILED clears pending state, preserves the last confirmed parameter value and exposes the stable error code.
- A page change does not cancel an in-flight service operation unless that service explicitly supports cancellation.

### 4.4 27-key ownership

Musical key events are not routed through the UI controller's navigation event set. The input adapter sends key down/up to the musical event owner in all UI states. UI tests must prove that controller transitions do not consume, reinterpret or suppress key events.

## 5. Boundedness and deterministic behavior

- No dynamic allocation.
- Fixed maximum action count per input event; default maximum is one action unless an explicit compound transition is documented.
- Fixed maximum page/list/parameter counts derived from the registry.
- Invalid event IDs, out-of-range values and malformed service results are rejected deterministically.
- Duplicate/stale source sequence numbers are ignored.
- Controller transition must not depend on wall-clock time. Timeout/staleness is decided by the service/telemetry layer and delivered as an event/state.
- No floating-point DSP calculations occur in the UI controller.

## 6. Required unit-test vectors

Tests should compare complete before/after state and emitted action records, not only return codes.

| ID | Initial state | Event | Expected |
|---|---|---|---|
| CT-01 | initialized | none | HOME, no overlay, PARAMETER_FOCUS, no pending action |
| CT-02 | PITCH, focus KNOB1 | SELECT_ROTATE +1 | focus KNOB2; no action |
| CT-03 | PITCH, focus KNOB4 | SELECT_ROTATE +1 | focus KNOB1; no action |
| CT-04 | PITCH, focus KNOB2, FOCUS | SELECT_PRESS | PARAMETER_EDIT; no parameter mutation |
| CT-05 | PITCH, focus KNOB2, EDIT | SELECT_PRESS | PARAMETER_FOCUS |
| CT-06 | PITCH, focus KNOB2, EDIT, parameter available | KNOB_DELTA +1 | exactly one PARAMETER_SET for KNOB2's parameter |
| CT-07 | INPUT, focus KNOB3, EDIT, slot unassigned | KNOB_DELTA +1 | no PARAMETER_SET; unavailable feedback |
| CT-08 | FX, slot unavailable | SELECT_PRESS then KNOB_DELTA | no parameter command |
| CT-09 | PITCH, EDIT | PAGE_ACTIVATE EQ | EQ, PARAMETER_FOCUS; no edit command |
| CT-10 | HOME, no overlay | PRESETS_PRESS | PRESETS overlay, parent HOME retained |
| CT-11 | PRESETS list cursor 0 | SELECT_ROTATE −1 | cursor remains 0 (bounded) |
| CT-12 | PRESETS, clean state, factory slot selected | SELECT_PRESS | one PRESET_LOAD request |
| CT-13 | PRESETS, dirty state | SELECT_PRESS | confirmation state; no PRESET_LOAD yet |
| CT-14 | confirmation, CANCEL | confirm cancel | no load; parent and dirty state preserved |
| CT-15 | SAVE flow, factory destination | confirm | reject; no PRESET_SAVE |
| CT-16 | SAVE flow, user destination, confirmed | confirm | one PRESET_SAVE request |
| CT-17 | action pending token A | result token B | ignore stale result |
| CT-18 | action pending | ACCEPTED | remain pending; do not mark applied |
| CT-19 | parameter pending | REJECTED | restore/retain last confirmed value; stable error visible |
| CT-20 | any page/overlay/edit context | HOME | HOME, overlay NONE, no musical-key side effect |
| CT-21 | any page | OCTAVE_DELTA +1 | octave changes within bounds; page unchanged |
| CT-22 | any page | MASTER delta | output-trim action only; page/focus unchanged |
| CT-23 | any UI state | musical key down/up at adapter | delivered to musical owner; no UI action |
| CT-24 | duplicate event sequence | repeat event | second event ignored |
| CT-25 | source generation changed | stale service result | stale result ignored |
| CT-26 | invalid page/parameter/event ID | event | deterministic rejection; state unchanged |
| CT-27 | REC unavailable/HOST_REQUIRED | REC_PRESS | SHOW_UNAVAILABLE; no record action |
| CT-28 | MIDI endpoint capability absent | MIDI select | status-only; no endpoint action |

## 7. Test harness requirements

- Native C11, strict warnings and deterministic fixtures.
- No SDK headers in controller or test source.
- Run under the repository's existing native test workflow once the implementation branch is created.
- Include negative tests for invalid IDs, stale tokens, out-of-range values, factory-slot save and unavailable capabilities.
- If a WASM build is later useful, it is supplementary; native tests remain the first acceptance layer.
- Test output must report each case and a nonzero process exit on failure.

## 8. Implementation gate and scope

The next source implementation should be isolated in a new branch based on the PR #61 documentation branch. It should add only:
- the pure controller header/source;
- native unit tests and minimal test build integration;
- registry consistency tests if the existing harness supports them.

It must not add display HAL, physical event IDs, audio/MIDI drivers, preset storage, F0 estimator, output trim DSP or changes to existing DSP behavior.

F0 remains NOT RUN; F1 remains IN PROGRESS / NOT PASSED; F2 remains BLOCKED BY F0/F1. A pure controller unit-test pass would establish UI state-machine correctness only. It would not satisfy F0/F1 or prove physical controls/display.

## 9. Evidence boundary

This document is a design contract and test plan, not implementation evidence. The UI interaction semantics are owner-approved; the C identifiers and interface shape are proposed for implementation and require source-level review during the implementation PR.

No firmware source, DSP behavior, WebPlayer, target build, hardware, license, default branch or PR merge state is changed by this document.
