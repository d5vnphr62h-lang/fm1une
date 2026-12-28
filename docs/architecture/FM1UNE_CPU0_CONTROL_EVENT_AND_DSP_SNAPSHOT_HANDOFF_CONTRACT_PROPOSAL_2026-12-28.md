# FM1UNE CPU0 control-event and DSP-snapshot handoff contract — 2026-12-28

Status: DESIGN PROPOSAL / SOURCE-INSPECTED INPUT. Not owner-approved implementation requirements. No product implementation, concurrency proof, target timing proof or hardware validation.

## 1. Purpose and scope

Define a bounded ownership boundary between physical/UI/MIDI control inputs and the mutable DSP runtime on CPU0. This document extends, but does not replace, the CPU0 audio-adapter ownership audit.

The intended first integrated candidate remains single-owner:
- main-loop/control context owns input polling, protocol decoding, validation and pending control intent;
- `app_render()` is the sole mutator of the live `Fm1FirmwareRuntime`, detector workspace and callback-time DSP state;
- commands are adopted at a defined audio-block boundary;
- no UI, MIDI, encoder, key or transport handler calls runtime mutation APIs directly.

This is a proposal only. It does not choose the final product control map, audio signal flow, MIDI mapping, command capacity, queue implementation or failure policy.

## 2. Evidence baseline and limits

FM1UNE documentation branch:
- `architecture/interspecs-runtime-ownership-2026-12-27`
- parent HEAD before this document: `8d4506354963e588d443df42e48f38fa1153d50f`

Relevant inspected FM1UNE sources:
- `ci/fm1-bringup/app.h`: `APP_BLOCK=256u`; app callbacks declared; CI-only probe.
- `ci/fm1-bringup/app.c`: `app_input_only()` polls touch keys, platform buttons and encoders; `app_frame()` calls input polling and redraw; current probe does not integrate MIDI or DSP.
- `firmware/portable/fm1_firmware_runtime.h`: one mutable aggregate containing sequence, scale, pitch slew/guard, pitch shifter, dynamics, EQ and timing state.
- `firmware/portable/fm1_firmware_runtime.c`: init clears the complete aggregate; sequence lifecycle, EQ/dynamics configure/process, pitch guard and pitch-slew APIs mutate that aggregate.
- `docs/MIDI_PROTOCOL.md`: browser prototype control mapping and transport are proposals; current channel-1 CC subset is not a firmware MIDI implementation contract.
- `docs/architecture/F1_FEATURE_ACCESS_AND_CONTROL_DISCOVERABILITY_AUDIT.md`: all 27 physical keys must remain musical input; controls must be discoverable and no hardware IDs may be guessed.

Pinned platform/BSP baseline from the preceding audits:
- `tidelands/fm1-base@ef33f45cd9ed0b999e897378cb549922cf6f0176`
- `hugelton/felucca-bsp@5e54988edf17cb2c189de1c1abbfcbbc92541824`

The inspected platform documents `plat_lock()/plat_unlock()` as a nested interrupt mask that restores the prior interrupt state. This is a candidate for very short CPU0 publication critical sections only. It is not a general queue, lock-free protocol, RTOS primitive or permission to protect DSP work. The CPU1 mailbox's `csync` is not a substitute for CPU0 ISR publication.

Important evidence gaps:
- the current FM1UNE target probe does not integrate the runtime, MIDI transport or USB route;
- exact callback context for each future USB-MIDI/BLE-MIDI receive path is not yet established;
- touch-key polling cadence, edge-latching guarantees and encoder delta semantics are not yet proven;
- no target-safe generic queue or C11 atomic publication contract has been established;
- actual generated audio block size and physical event timing remain target/configuration dependent.

## 3. Ownership model

| Data / operation | Proposed exclusive owner | Other contexts may |
|---|---|---|
| Raw physical input polling | main-loop input adapter | consume normalized event copies |
| MIDI packet decode and source identity | serialized control dispatcher | provide packets only through a proven callback handoff |
| Pending UI/control intent | main-loop control model | read immutable copies |
| Published DSP parameter snapshot | main-loop publisher until publication; then immutable to readers | audio callback copies it |
| Discrete ordered commands | serialized control dispatcher before publication; audio callback after dequeue | submit through bounded ingress contract |
| Live `Fm1FirmwareRuntime` | `app_render()` only while audio is active | no direct access |
| YIN/pitch detector workspace | one explicitly designated DSP owner | no concurrent access |
| Per-block DSP scratch and output | `app_render()` | no access |
| Telemetry snapshot | `app_render()` produces; main loop consumes copied snapshot | UI reads only published copy |
| Lifecycle init/reset/destruction | lifecycle owner while audio is stopped/quiescent | no concurrent processing |

No object may have two mutable owners. A pointer to a callback-scoped USB input block must be consumed synchronously inside `app_render()`; it must never be placed in a command, queue or retained state.

## 4. Separate state snapshots from ordered events

A single undifferentiated queue is not the preferred abstraction. The input types have different semantics.

### 4.1 Latest-value parameter state

Continuous absolute parameters can use a latest-wins snapshot:
- root/key and scale selection;
- retune, flex, humanize and vibrato values;
- input/output level and dynamics thresholds;
- EQ band values;
- bypass/monitor and other explicitly state-like toggles;
- selected page/focus only if the audio engine actually needs it (normally UI-only).

The snapshot must be fixed-size, versioned and fully initialized. It must contain normalized, validated values, not pointers into UI widgets or transient transport buffers. Each field needs a defined range, unit, default and mapping version from the shared parameter contract.

Intermediate values may be coalesced: if a knob moves rapidly, the audio engine may adopt the newest complete value at the next block boundary. This is appropriate only for absolute state, not for note edges or ordered transport commands.

### 4.2 Ordered discrete commands

Commands whose order or edge semantics matter must not be silently coalesced:
- Note On and Note Off;
- sequence start/stop/reset and step actions;
- preset load/selection commit;
- save confirmation/commit;
- panic/all-notes-off;
- source disconnect/reconnect and generation changes;
- any future command whose semantics depend on a preceding command.

A command record should be a bounded value object with at least:
- command type and schema/version;
- source identity (physical key, USB-MIDI port, BLE-MIDI peer, UI, internal);
- source generation/session identifier;
- channel/note or parameter/slot identifier where relevant;
- normalized value or fixed-size payload;
- sequence/order number if the selected transport can supply one.

Do not store pointers to caller-owned payloads. Large sequence/preset payloads need a separately validated, owned staging object and an explicit lifetime contract; a pointer to a temporary UI or MIDI buffer is invalid.

### 4.3 Relative encoder motion

Relative encoder deltas are not absolute values. They must be accumulated with a defined saturation and acceleration policy before becoming a normalized parameter snapshot. They must not be treated as “last value wins”. If the hardware reports absolute positions instead, that fact must be established per encoder before mapping.

## 5. Candidate publication design — not yet implementation-approved

### 5.1 Parameter snapshot

A possible CPU0-only design is a two-slot fixed-size snapshot:
1. Main-loop control owner builds the complete next snapshot in the inactive slot.
2. It enters a very short `plat_lock()` section and publishes the active-slot index plus generation.
3. At the start of `app_render()`, the callback enters the corresponding short critical section, copies the active snapshot into callback-owned local storage, then leaves the critical section.
4. The callback uses only its local copy for the remainder of the block. It never retains a pointer to a shared slot.

The copy must be bounded and its worst-case interrupt-mask duration measured. The publisher must be the sole writer. The exact slot protocol must be reviewed against the platform's nested interrupt semantics and any other possible publisher before implementation. Do not assume that merely declaring the slots or index `volatile` makes the protocol safe.

The two-slot pattern is viable only if the callback copies the full snapshot before releasing the short read-side critical section; it must not keep reading the shared slot during DSP processing. The inactive slot can then be prepared outside the critical section while the callback uses its local copy.

### 5.2 Discrete command mailbox

An ordered bounded FIFO may be required for non-coalescible events, but its implementation depends on the proven producer topology:
- If all producers are serialized through one main-loop dispatcher, a single-producer/single-consumer ring is a possible design.
- If USB-MIDI, BLE-MIDI or hardware callbacks can publish independently, the system is not single-producer. Do not label it SPSC or reuse an SPSC implementation without a proven serialization layer.
- If any producer runs in an interrupt context, its publication primitive and permitted execution time must be established from that callback's actual contract before it writes the mailbox.
- A short `plat_lock()` protected copy/index update is a candidate only after confirming that every producer context may legally use it and that its interrupt nesting behaviour is safe.

No command queue is approved by this document. Capacity, memory footprint, producer count, consumer count and maximum service latency must be specified from the actual event-rate contract before implementation.

## 6. Event-specific correctness rules

### 6.1 27-key musical input

All 27 physical keys remain musical input in every operating mode; they are not menu shortcuts. Key-down and key-up are distinct semantic events. Each key event must retain key identity, edge type and source generation.

A polled 27-bit held-state snapshot can support state reconciliation, but by itself it cannot prove that a short press/release between polls is preserved. Use it only if the platform guarantees edge latching or the measured polling interval and minimum key pulse duration prove no transitions are missed. Otherwise a hardware event/latch path is required.

The adapter must maintain note ownership per source/key (and per MIDI source/channel/note where applicable). A release from one source must not silence a note still held by another source. On source loss, synthesize a source-scoped release/all-notes-off and invalidate stale events from that source generation.

### 6.2 MIDI Note On / Note Off

MIDI note edges are ordered events, not parameter snapshots:
- preserve port/peer, channel, note number, velocity and event order;
- treat Note On with velocity zero according to the MIDI contract as Note Off;
- preserve matching Note Off even if the transport disconnects or reconnects;
- prevent inbound-to-outbound echo unless explicit thru behavior is separately approved;
- do not collapse two independent sources holding the same note into one unowned boolean.

The current browser prototype's channel-1 CC map is not a firmware mapping approval. USB-MIDI and BLE-MIDI must be validated independently, including reconnect and source identity.

### 6.3 MIDI Control Change and absolute controls

Absolute CC values may update the latest-value parameter model. Deduplication must be per source/controller/parameter, not global, so one controller cannot suppress another source's update. Relative CC encodings, if ever supported, require an explicit encoding contract and delta accumulation.

### 6.4 Transport and lifecycle commands

Start, stop, reset, preset load and panic commands must retain deterministic order. Stop/panic must not be lost behind a full ordinary command queue. A future queue design should reserve a bounded emergency path or provide a separately proven stop/reconciliation flag with defined precedence.

Preset and sequence load commands must validate and stage data before the audio callback adopts them. The callback must not parse files, allocate memory, perform storage I/O or copy unbounded payloads. The cost of the final bounded state adoption still requires WCET measurement.

## 7. Block-boundary adoption and runtime API constraints

At the start of each `app_render()` block, the callback may:
1. copy the newest parameter snapshot;
2. drain at most a fixed, measured number of discrete commands;
3. apply commands in FIFO order;
4. apply validated state changes;
5. process the audio block.

The maximum command count per block must be fixed. “Drain until empty” is not a bounded real-time contract if producers can continue publishing while the callback runs. If backlog remains, it is carried forward and exposed through telemetry.

Current runtime APIs constrain this proposal:
- `fm1_fw_runtime_init()` clears the entire aggregate and is lifecycle-only.
- `fm1_fw_runtime_set_sequence()` copies/sanitizes sequence and resets sequence state.
- start/stop mutate sequence lifecycle.
- EQ/dynamics configure functions mutate live filter/envelope state and perform coefficient/configuration work.
- pitch-shifter processing may lazily initialize and clear its 4096-float buffer (16 KiB) on first use or sample-rate change.

Therefore the callback must not call whole-runtime init or trigger unmeasured lazy initialization. EQ/dynamics reconfiguration must either use a future separately prepared configuration object/API or be measured and explicitly accepted at the block boundary. This document does not authorize changing those APIs. Sequence adoption cost must also be measured with the maximum supported sequence size.

Invalid commands must be rejected before publication wherever possible. The callback's rejection path must be constant-time and must not log, allocate or format strings.

## 8. Overflow, stale data and recovery semantics

A bounded handoff needs explicit behaviour for every full or stale condition:
- **Absolute parameter snapshot:** newest complete snapshot replaces older unpublished state; count coalesced generations.
- **Discrete FIFO full:** do not silently drop Note Off, stop or panic. Enter a defined fail-safe/reconciliation path; expose overflow count and affected source.
- **Key-state mismatch:** reconcile from a trusted complete held-key state only if the hardware source provides one; otherwise release all notes owned by the affected source and report resynchronization.
- **MIDI disconnect:** increment source generation, release all notes owned by the old generation, discard its queued stale commands.
- **Reconnect:** establish a new source generation and fresh state snapshot; do not replay stale Note On or parameter commands.
- **Invalid/out-of-range command:** reject atomically; preserve last valid state and increment a bounded diagnostic counter.
- **Backlog:** process only the fixed per-block budget; never extend the render loop until empty.
- **Panic:** has precedence over ordinary note events and must deterministically clear source-owned note state.

Counters and source identifiers must be published to the UI through a separate telemetry snapshot. The UI must not inspect live queue indices or mutable runtime fields directly.

## 9. Reverse telemetry handoff

The DSP owner may publish a compact, fixed-size telemetry snapshot containing only display-safe values, for example:
- active root/scale and effective target note;
- pitch/confidence/voicing state;
- input/output levels and clipping;
- bypass/monitor state;
- sequence running/step state;
- MIDI source connection state and source generation;
- command backlog, coalesced parameter generations, rejected commands and overflow/resync counters.

The main loop copies a complete telemetry snapshot and renders from that copy. It must not read live EQ histories, pitch-shifter buffers, runtime sequence internals or detector workspace. The publication protocol must be proven in the reverse direction as well; do not assume the parameter-snapshot implementation automatically proves telemetry safety.

## 10. Timing and capacity evidence required

Before implementing any handoff, record:
1. Exact producer contexts for touch keys, buttons, each encoder, USB-MIDI and BLE-MIDI.
2. Whether each producer is polled, main-loop callback, USB service callback, timer callback or ISR.
3. Maximum event rates and minimum pulse/edge duration for physical keys and encoders.
4. Exact MIDI packet/event burst limits and disconnect/reconnect semantics.
5. Snapshot size, copy time and maximum interrupt-mask duration.
6. Queue record size, capacity, producer/consumer topology and worst-case full behaviour.
7. Maximum commands adopted per audio block and maximum backlog latency.
8. Callback WCET with worst-case command adoption plus full DSP path at the exact generated frame/rate configuration.
9. Stack and static RAM impact, including command slots, two parameter snapshots, telemetry snapshots and any staging buffers.
10. Tests for simultaneous physical/MIDI note ownership, note-off under saturation, reconnect generation invalidation, parameter coalescing, encoder accumulation, queue full, panic precedence and telemetry consistency.

Host tests can prove deterministic state-machine and overflow rules. They cannot prove target interrupt safety, actual hardware event capture, callback timing or RAM fit. Those require exact target build evidence and then physical FM-1 validation.

## 11. Decisions deliberately left open

The following require owner decision or additional source evidence:
- final producer serialization topology and exact callback contexts;
- whether physical key transitions are latched or must be queued;
- exact command schema, queue capacity and reserved emergency semantics;
- parameter registry IDs/ranges and MIDI CC map;
- encoder absolute/relative semantics and acceleration;
- sequence/preset staging representation and adoption cost;
- whether configuration coefficients are precomputed outside audio by a future API;
- telemetry fields and refresh cadence;
- exact supported audio block/rate and measured callback budget.

## 12. Change control

This document is a design proposal and source-inspected contract only. It does not approve product implementation, a queue or atomic primitive, MIDI mapping changes, target feature flags, platform API changes, CPU1 use, firmware packaging, installation or flashing.

No product source, product test, existing CI workflow, PR, branch topology, license, release artifact or stock firmware was changed. No target build, install, flash or hardware test was performed.
