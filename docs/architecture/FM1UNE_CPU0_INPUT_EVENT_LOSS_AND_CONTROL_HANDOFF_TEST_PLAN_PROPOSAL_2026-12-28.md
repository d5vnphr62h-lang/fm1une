# FM1UNE CPU0 input event-loss and control-handoff test plan — 2026-12-28

**Status:** TEST PLAN PROPOSAL — not implemented, not executed, not hardware-validated, and not approval to change product or platform code.

**Scope:** FM1UNE-specific physical-key, button, encoder, USB/TRS MIDI and BLE-MIDI ingress, plus handoff to the CPU0 audio callback.

## 1. Source baseline

This plan is based on the source-inspected platform audit:

- FM1UNE docs branch parent: `85147d228864e39a994db15b74a8f21b29966745`
- fm1-base: `tidelands/fm1-base@ef33f45cd9ed0b999e897378cb549922cf6f0176`
- Felucca BSP: `hugelton/felucca-bsp@5e54988edf17cb2c189de1c1abbfcbbc92541824`

Relevant findings already documented in:
- `FM1UNE_CPU0_INPUT_PRODUCER_AND_EVENT_QUEUE_PLATFORM_AUDIT_2026-12-28.md`
- `FM1UNE_CPU0_CONTROL_EVENT_AND_DSP_SNAPSHOT_HANDOFF_CONTRACT_PROPOSAL_2026-12-28.md`
- `FM1UNE_CPU0_AUDIO_ADAPTER_OWNERSHIP_AND_RAM_CPU1_INTEGRATION_CONSTRAINTS_2026-12-28.md`

The exact feature flags and built platform configuration for a future integrated FM1UNE candidate are not yet established. Source-level capacities must not be reported as observed runtime overflow or measured event loss.

## 2. Objectives

The tests must establish, before a control adapter is integrated:
1. whether all 27 physical note keys can produce reliable press/release semantics;
2. whether platform queue overflow is observable and recoverable;
3. whether repeated same-key edges are preserved or explicitly coalesced;
4. whether button and encoder input has one deterministic reader;
5. whether USB/TRS and BLE MIDI event loss, source identity and disconnect behavior are bounded;
6. whether main-loop events can be handed to `app_render()` without concurrent mutation of the DSP runtime;
7. whether the callback adopts a fixed amount of work within the actual audio deadline.

No single host-side test can establish all seven objectives.

## 3. Preconditions

Before running any target or hardware test:
- pin the exact FM1UNE candidate SHA, fm1-base SHA and BSP gitlink SHA;
- record `APP_TOUCH`, `APP_KEY_SENSE`, `FM1B_TRS`, `FM1B_BLE`, `FM1B_BLE_CENTRAL`, MIDI timestamp and input-scan feature flags;
- record input scan rate, TIMER5 rate, audio block/half-buffer frames and measured audio clock;
- establish the exact public APIs available to app code;
- decide whether the internal static `fm1_input_note_edges()` helper is prohibited, accepted as a pinned source-coupled dependency, or must be exposed through a separately reviewed platform API;
- establish an approved way to observe queue overflow without modifying protected platform code;
- use a development/test harness that does not alter stock firmware, flash, bootloader or licenses.

If a required observation cannot be made through an existing supported API, mark the test BLOCKED / INSTRUMENTATION REQUIRED. Do not silently add instrumentation to the BSP under this proposal.

## 4. Host-side deterministic model tests

These tests can be written and run without hardware once the input adapter's contract is agreed.

| ID | Scenario | Required assertion |
|---|---|---|
| H-01 | One physical key press then release | Exactly one owned Note On and matching Note Off |
| H-02 | Press and release of different keys in same scan interval | Both key identities preserved |
| H-03 | Same key pressed twice before consumer service | Behavior matches explicit retrigger/coalescing policy; no accidental stuck note |
| H-04 | Press event without release due simulated overflow | Adapter enters documented reconciliation/fail-safe path |
| H-05 | Release event without matching owned press | Ignored safely and counted; does not release another source's note |
| H-06 | Two sources hold same MIDI note | Releasing one source does not silence the other |
| H-07 | One source disconnects while holding notes | Only that source's note ownership is cleared |
| H-08 | Old-generation event arrives after reconnect | Event is rejected and cannot recreate a stale note |
| H-09 | Encoder reports positive/negative detents | Signed delta is accumulated with defined saturation |
| H-10 | Two readers attempt same encoder role | Test/architecture prevents double consumption |
| H-11 | Parameter updates arrive rapidly | Absolute parameter snapshot coalesces to newest complete generation |
| H-12 | Ordered Note On/Off mixed with parameter updates | Parameter coalescing never reorders or drops note edges |
| H-13 | Command mailbox reaches capacity | Overflow policy is deterministic; Note Off/stop/panic recovery is preserved |
| H-14 | More commands arrive than callback budget | Callback drains only fixed budget; backlog is visible and ordered |
| H-15 | Lifecycle reset requested during active processing | Reset is deferred/serialized; no concurrent runtime mutation |
| H-16 | Telemetry read during publication | UI receives a complete old or new snapshot, never a torn mixture |

The model should use deterministic simulated time and explicitly seeded source generations. It should not depend on host scheduling luck.

## 5. Physical key acceptance tests

### 5.1 Twenty analog-sensed keys

The pinned platform source has a 16-entry sensor event queue. Its producer drops an event when full; the inspected push path does not expose a counter or sticky overflow marker.

| ID | Scenario | Required evidence |
|---|---|---|
| KEY-A01 | Single press/release for each of the 20 sensed keys | Correct key ID, edge type and velocity |
| KEY-A02 | Chords of increasing size | No missing or duplicated edges |
| KEY-A03 | Rapid press/release repetitions on one key | Retrigger behavior and minimum captured pulse documented |
| KEY-A04 | Deliberately delay main-loop consumption | Queue fill behavior measured; overflow detection/recovery proven or test marked blocked |
| KEY-A05 | Force more than 16 pending events in a controlled harness | Exact loss behavior, counter/flag visibility and note recovery documented |
| KEY-A06 | Sensor bounce/retrigger behavior | No assumption of alternating press/release; adapter policy validated |
| KEY-A07 | Consumer drains events while additional events arrive | Ordering and queue ownership remain valid |

A successful short run without observed overflow does not prove that the queue cannot overflow. Record maximum service gap and the peak queued-event count if the platform exposes it.

### 5.2 Seven top-row digital keys

The public app API exposes current held state through `plat_keys()`. The pinned BSP also has an internal static press-edge bitmask helper, but it is not a public `plat.h` contract and coalesces repeated presses of the same key.

| ID | Scenario | Required evidence |
|---|---|---|
| KEY-D01 | Single press and release of each top-row key | Correct identity and held-state transition |
| KEY-D02 | Short pulse entirely between main-loop reads | Determine whether internal press-edge latch preserves the press |
| KEY-D03 | Repeated same-key press before edge bits are consumed | Confirm bitmask coalescing and chosen policy |
| KEY-D04 | Multiple different keys pressed before read | All key bits preserved |
| KEY-D05 | Read/clear edge latch while scan ISR updates it | No lost update under the actual IRQ-safe contract |
| KEY-D06 | Press/release state reconciliation | A press-only edge plus released current state is converted to the approved short-note behavior |

Do not build product logic around the static BSP helper without a separate API/governance decision. If no supported public path can preserve the required edge semantics, the test outcome is BLOCKED and a platform API proposal is required.

### 5.3 Full 27-key operation

- Test every key individually and in representative chords.
- Verify that all 27 remain musical keys in every UI/page/mode.
- Test simultaneous analog-key and top-row-key activity.
- Test source loss, panic and recovery while multiple keys are held.
- Confirm that no menu operation or encoder gesture silently repurposes a musical key.

## 6. Buttons and encoders

| ID | Scenario | Required assertion |
|---|---|---|
| CTRL-01 | Short button press between polls | Determine whether the platform preserves it; do not assume held-state polling captures every pulse |
| CTRL-02 | Button held across multiple app frames | One logical press, not repeated accidental actions unless repeat is explicitly designed |
| CTRL-03 | Multiple button transitions in one service interval | Document which transitions are observable and any loss |
| ENC-01 | Each encoder role turned clockwise/counterclockwise | Signed detent direction and magnitude verified |
| ENC-02 | Fast encoder rotation during UI redraw | No lost or double-consumed detents |
| ENC-03 | Main loop is delayed while encoder rotates | Accumulator range, saturation and loss behavior documented |
| ENC-04 | Parameter selected changes while detents are pending | Define whether pending delta applies to old or new parameter; test chosen policy |
| ENC-05 | Encoder read by UI and control adapter | Architecture enforces one consuming reader |

Call `plat_enc(role)` exactly once per role in the central input adapter. Other modules consume the adapter's normalized result, not the platform accumulator.

## 7. MIDI ingress tests

USB, TRS and BLE must be tested separately. The source-level ring capacities are not proof of a particular feature configuration or of lossless runtime operation.

### 7.1 USB-MIDI and TRS

| ID | Scenario | Required assertion |
|---|---|---|
| MIDI-U01 | USB Note On/Off at low event rate | Correct packet decode, port and source identity |
| MIDI-U02 | TRS Note On/Off at low event rate | Correct packet decode and independent ownership |
| MIDI-U03 | USB and TRS concurrent traffic | Shared-ring ordering and source distinction preserved |
| MIDI-U04 | Burst approaching shared 64-packet ring capacity | Backpressure and overflow behavior observed |
| MIDI-U05 | TRS traffic while USB ring is near full | No silent assumption that USB backpressure protects TRS |
| MIDI-U06 | USB host disconnect while notes held | Supported loss notification clears only that source's note ownership |
| MIDI-U07 | USB device-side disconnect/reconnect | Determine available notification and fresh-generation behavior |
| MIDI-U08 | Consumer deliberately stalls | Ring overflow flag/counter and recovery are observable; otherwise mark API gap |

The pinned BSP source sets an internal MIDI overflow flag when its shared ring rejects a packet. The public application visibility and reset/recovery path must be confirmed before treating this as usable FM1UNE telemetry.

### 7.2 BLE-MIDI

| ID | Scenario | Required assertion |
|---|---|---|
| MIDI-B01 | BLE host link sends Note On/Off | Correct PORT_BLE and host-link identity |
| MIDI-B02 | BLE central device link sends Note On/Off, if enabled | Correct device-link identity distinct from host |
| MIDI-B03 | BLE input ring reaches 64-packet capacity | Dropped-packet behavior is observable or explicitly classified as an API gap |
| MIDI-B04 | BLE transport Start/Clock/Stop queue saturation | Defined behavior for the separate 32-entry due-time queue |
| MIDI-B05 | BLE disconnect while notes held | Source-owned notes released and stale queued packets invalidated |
| MIDI-B06 | BLE reconnect | New generation; no old note/CC/transport events replayed |
| MIDI-B07 | BLE burst delivery and timestamp mode | Packet order/timestamp semantics preserved within the documented platform contract |

The pinned `radio.c` receive functions run from the radio stack's main-loop poll in the inspected source. This does not imply an application MIDI callback executes in an ISR. Reconfirm this when platform revision or BLE stack changes.

## 8. CPU0 handoff and real-time callback tests

Only after ingress adapter tests pass:

| ID | Scenario | Required assertion |
|---|---|---|
| RT-01 | Main-loop publishes one parameter snapshot | Audio callback sees one complete generation |
| RT-02 | Main-loop publishes while callback begins | No torn snapshot; critical-section duration bounded |
| RT-03 | Continuous parameter burst | Latest complete snapshot adopted at a block boundary |
| RT-04 | Ordered note burst | FIFO order preserved and fixed command budget respected |
| RT-05 | Note Off/stop/panic under ordinary queue saturation | Approved emergency/reconciliation semantics execute |
| RT-06 | Callback receives maximum permitted command count | Worst-case callback time remains within exact target half-buffer deadline |
| RT-07 | app_tick/app_tick_fast fire during render | They do not mutate the live DSP runtime or callback-owned workspace |
| RT-08 | Telemetry publication while UI reads | Complete, coherent telemetry snapshot only |
| RT-09 | USB playback ingress active during DSP workload | No retained callback-scoped USB input pointer; no buffer lifetime violation |
| RT-10 | Worst-case UI, MIDI and DSP workload | Maximum block time, late DMA and underrun counters remain within approved budget |

Use the exact generated target configuration. Do not assume `APP_BLOCK=256` in a CI probe proves the integrated candidate's actual `HALF_FRAMES` or render deadline.

## 9. Stress and soak campaign

After deterministic tests:
- test all enabled producers simultaneously: physical keys, buttons, encoders, USB-MIDI, TRS, BLE-MIDI, UI and USB audio where enabled;
- run at each supported input scan rate and exact audio block/rate configuration;
- include display redraw, storage activity and connection churn;
- run controlled main-loop stalls to exercise bounded platform rings;
- record maximum main-loop service gap, event arrival rate, queue occupancy where observable, dropped events, source resets and resync count;
- run a sustained soak long enough to expose cumulative queue, counter-wrap and note-ownership defects.

A soak with zero observed loss is evidence for that exact workload and duration only.

## 10. Required reporting fields

Every run must include:
- FM1UNE commit, platform/BSP commits and toolchain identity;
- FM-1 hardware/chip revision where known and firmware identity;
- exact build flags and enabled input/transport features;
- input scan rate, TIMER5 rate, audio sample clock and render block size;
- host/transport identities and event generator;
- event rate, test duration and deliberate stall intervals;
- expected and observed event traces;
- maximum queue occupancy if observable, overflow/drop counters and recovery results;
- Note On/Off ownership state before and after each disconnect;
- maximum render duration, DMA lateness, underruns and stack/RAM observations where applicable;
- raw logs and exact candidate SHA.

## 11. Acceptance gates

Do not claim lossless 27-key input until all key edge and overflow tests have a proven resolution.

Do not claim reliable MIDI input until each enabled transport has passed burst, saturation, disconnect and reconnect tests with observable recovery behavior.

Do not integrate the DSP handoff until ownership, snapshot publication, command capacity and callback budget are specified and host-tested.

Do not enable CPU1 as part of this test plan. CPU1 is a later, separate proposal after single-core CPU0 integration has passed target timing and ownership review.

## 12. Change control

This file is a project-specific test proposal only. It does not authorize implementation, test instrumentation in protected platform code, feature-flag changes, PR edits, merges, firmware packaging, installation or flashing.

No tests in this plan have been executed. No product code, platform/BSP code, test workflow, PR, license or stock firmware was changed.
