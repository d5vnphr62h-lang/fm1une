# FM1UNE — Interspecs Architecture Alignment
**Date:** 2026-12-27  
**Status:** Architecture review draft — not an implementation specification  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Base:** `architecture/firmware-first-feature-parity-2026-12-20` at `27dd964ed5cc4afd0aa187b93b1c06c2e12ebbec`

## 1. Purpose and boundary

This document transfers only the generally applicable architecture and interoperability findings from the separate FM1 Interspecs work into the FM Tune firmware-first review. It does not import Interspecs protocol-version details, wire-format constants, implementation defects, or assumptions about other products.

The purpose is to make ownership, concurrency, command delivery, recovery, and evidence requirements explicit before firmware implementation expands. This is a review baseline, not authorization to change product code, merge branches, flash hardware, or alter licenses.

## 2. Architectural invariants

1. **Single-writer DSP ownership.** The real-time audio execution context is the sole mutator of live DSP state, including processing state and mutable workspaces. Other contexts must not directly call state-mutating DSP operations.
2. **Commands cross context boundaries.** UI, MIDI, USB, BLE, preset, and control inputs are validated and normalized before entering the audio domain. They submit bounded commands through explicitly owned queues or mailboxes.
3. **Bounded resource use.** Queue capacity, command size, pending work, transport buffers, and timeout/recovery behaviour must have explicit limits. No unbounded allocation, wait, retry, or reassembly is permitted in real-time paths.
4. **Deterministic application points.** Parameter and mode changes are applied at defined audio block boundaries or another documented safe point. Multi-field changes that must be coherent are committed atomically from the audio task's perspective.
5. **Explicit lifecycle ownership.** Initialization, reconfiguration, reset, stop, bypass, and teardown have one owner and a documented transition protocol. A caller must not reinitialize or reset live DSP state concurrently with processing.
6. **Read-only observation.** UI meters, diagnostics, and telemetry consume immutable or safely published snapshots. They must not inspect or mutate live DSP structures concurrently.
7. **Recoverable overload and disconnect.** Queue overflow, malformed input, transport loss, and producer restart have defined counters, state recovery, and resynchronization behaviour. Recovery must not depend on an unbounded drain or an unsafe cross-context mutation.

## 3. Runtime ownership model

### 3.1 Audio execution context

The audio task/ISR owns:
- live DSP engine state and all mutable per-stage workspaces;
- the authoritative applied parameter state;
- processing order and block-boundary application of pending changes;
- audio-domain voice/note state where applicable;
- publication of read-only meter/diagnostic snapshots.

The audio context must not perform blocking I/O, filesystem work, dynamic allocation, unbounded logging, or wait for UI/transport acknowledgements.

### 3.2 Producers and control plane

UI, physical controls, MIDI, USB, BLE, preset management, and supervisory code are producers, not owners of live DSP state. Each producer:
- validates ranges, enums, lengths, and state-dependent preconditions;
- normalizes input into a defined command representation;
- submits through a bounded queue/mailbox with documented ownership;
- handles rejection/overflow without writing DSP state directly.

Where multiple producers share a queue, the synchronization model must be explicit and proven for the actual producer count. A single-producer/single-consumer queue must not be treated as multi-producer safe.

### 3.3 Command priority and loss policy

Commands must be classified by semantics, not just by source:
- **Safety/lifecycle:** stop, panic/all-notes-off, bypass, and equivalent recovery actions must not be silently lost behind ordinary parameter traffic.
- **Note lifecycle:** Note Off and note termination must remain deliverable even under load; note ownership must be tracked sufficiently to avoid stuck notes after disconnect or source reset.
- **Continuous controls:** high-rate knob/CC changes may be coalesced by control identity when that preserves intended semantics.
- **Discrete configuration:** preset selection and multi-parameter changes require coherent commit semantics.
- **Telemetry/UI feedback:** observational updates may be sampled or dropped; they must never block audio processing.

The design must specify queue-full behaviour for each class, including reserved capacity or a separate priority path where justified. “Drop newest” or “drop oldest” is not a universal policy.

## 4. MIDI and external transport boundary

The current WebPlayer's ordinary MIDI event path must not be described as implementing the Interspecs SysEx transport. Any future SysEx/BLE or other framed transport integration requires a separate adapter and an independently reviewed protocol contract.

For a future framed-transport adapter, review requirements include:
- bounded frame and reassembly lengths;
- explicit ownership of receive buffers and reassembly state;
- sequence, length, and integrity validation before dispatch;
- handling of duplicate, missing, reordered, truncated, and malformed fragments;
- finite timeout and explicit abort/reset on disconnect or producer restart;
- no partial application of a multi-part command;
- application-level acknowledgement only after the complete message has passed validation and its state change has been committed;
- transport/notification acknowledgement must not be represented as application success.

These are generic reliability requirements. They do not select a wire format, manufacturer identifier, packet size, checksum, timeout value, or transport profile for FM1UNE. Those values require a separately approved FM1UNE-specific contract and evidence.

### 4.1 MIDI note ownership and cleanup

MIDI note state must be attributable to its source and relevant channel/port identity. Disconnect, port removal, source reset, and panic handling must clear only the ownership domain they are defined to affect. Channel-mode commands such as All Sound Off and All Notes Off must have documented scope; they must not accidentally clear unrelated ports or channels.

## 5. DSP state, configuration, and workspace lifetime

The firmware runtime must make ownership explicit for every mutable DSP object and workspace. In particular:
- processing and configuration calls must not race on the same state;
- initialization/reinitialization must occur at a controlled lifecycle point;
- input/output buffers and scratch workspaces must have documented lifetime and non-aliasing rules;
- parameter updates must not expose partially updated configuration to the audio loop;
- reset/stop must establish a deterministic state before resources are released or reused.

The 27-Dec runtime audit noted that `Fm1FirmwareRuntime` is represented as one caller-owned mutable aggregate, with sequence lifecycle, EQ configure/process, dynamics configure/process, pitch guard, pitch-shifter initialization/processing, and related state in the same runtime surface. This is an audit observation, not proof of a race. The implementation review must map each member and operation to an owner, permitted caller, lifecycle phase, and synchronization rule. If one audio context owns the aggregate, that ownership must be enforced at the API boundary rather than left as a convention.

## 6. Presets, sequencer, and coherent state transitions

Preset loading and sequencer/control state need explicit owners and commit rules:
- parse and validate preset data outside the real-time path;
- submit a bounded, validated configuration transaction;
- apply the transaction at a safe processing boundary;
- publish the resulting applied state as a read-only snapshot;
- define what happens if a transaction is rejected, superseded, or cannot fit in the command channel.

Preset storage ownership and live DSP parameter ownership are distinct. A storage task must not mutate active DSP state directly. Existing protected preset-slot policy and product acceptance constraints remain unchanged.

## 7. Observability and diagnostics

Diagnostics must distinguish:
- command submitted, accepted, rejected, coalesced, and applied;
- queue high-water mark and overflow count by queue/class;
- source disconnect and cleanup events;
- transport framing/validation/timeout failures, if a transport adapter exists;
- input, monitor, and output/record-bus measurements as distinct signal points.

Counters and snapshots must be safely published. Diagnostic formatting and transmission belong outside the real-time path. A counter showing that bytes were received or a BLE notification was acknowledged is not evidence that an application command was committed.

## 8. Required verification layers

Keep these test domains separate and report evidence independently:

1. **DSP/algorithm tests:** numerical correctness, deterministic fixtures, and C/JS parity where applicable.
2. **Runtime ownership tests:** single-writer enforcement, lifecycle sequencing, workspace lifetime, and controlled configuration commits.
3. **Queue/concurrency tests:** capacity boundaries, overflow policies, priority behaviour, producer-count assumptions, ordering, and resynchronization.
4. **MIDI tests:** source/channel/note ownership, Note Off under load, disconnect cleanup, and scoped channel-mode commands.
5. **Transport adapter tests (only if implemented):** malformed and truncated frames, duplicate/missing/reordered fragments, timeout, abort, reconnect, bounded memory, and application-commit acknowledgement.
6. **Audio integration tests:** block-boundary application, real-time budget, stop/bypass/panic behaviour, and meter semantics.
7. **Target/emulator/hardware evidence:** label each result by exact binary, commit, target, and execution environment. Host or WASM simulation must not be reported as physical FM-1 proof.

A transport test passing does not prove DSP correctness; DSP parity does not prove queue safety; host tests do not prove physical timing or hardware behaviour.

## 9. Review checklist before implementation

- [ ] Every mutable runtime field has one documented owner.
- [ ] Every mutating function has a documented allowed execution context.
- [ ] All cross-context commands use bounded channels with explicit producer/consumer assumptions.
- [ ] Queue capacity, overflow, priority, and recovery policies are measurable and tested.
- [ ] Note Off, panic, stop, and bypass cannot be silently starved by continuous controls.
- [ ] Parameter and preset changes are committed coherently at a safe point.
- [ ] Initialization, reset, reconfiguration, and teardown cannot race with processing.
- [ ] Snapshots are read-only and safely published.
- [ ] MIDI cleanup is scoped to the correct source/port/channel ownership.
- [ ] Any future framed transport has a separate adapter contract and tests; no transport-level ACK is mistaken for application commit.
- [ ] Evidence distinguishes host, WASM simulation, target build/package audit, emulator execution, and physical hardware.

## 10. Non-goals and change control

This document does not:
- select or implement an Interspecs wire protocol for FM1UNE;
- import Interspecs v0.3 measurement-sender details;
- claim that current FM1UNE code already satisfies these invariants;
- authorize changes to product code, existing branches, PR #24, or `main`;
- authorize merge, firmware packaging for release, installation, flashing, or hardware state changes.

Any implementation proposal must first identify the exact FM1UNE source locations, demonstrate applicability, state the expected behaviour change, and add tests at the appropriate verification layer. Project-specific implementation findings must be independently verified in FM1UNE before becoming requirements.
