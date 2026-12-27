# FM1UNE firmware runtime command ownership contract

Date: 2026-12-27  
Status: Proposed architecture contract. Not implemented and not target-validated.

## 1. Problem statement

The portable Fm1FirmwareRuntime is one caller-owned mutable aggregate. Its sequence, EQ, dynamics, pitch guard/slew and pitch-shifter APIs mutate that aggregate. The inspected adapter contains no mutexes, atomics, critical sections, command queue or snapshot-publication mechanism.

This is a concurrency constraint, not proof of a current runtime defect: the repository does not yet establish the final FM-1 RTOS/HAL task topology or task schedule. Concurrent control/audio calls must not be assumed safe.

## 2. Proposed ownership rule

**One execution context exclusively owns all live mutable DSP/runtime state after initialization.** For a firmware target, the preferred candidate is the audio task, subject to verification against the actual SDK, DMA and interrupt model.

Other contexts publish commands or read published snapshots. They do not call mutating runtime functions directly.

## 3. Command ingress pipeline

Proposed sequence:

1. USB/BLE/MIDI/UI producer receives or creates an event.
2. Producer validates its own transport/message framing and creates a bounded command.
3. Command enters a preallocated queue or fixed payload slot with explicit ownership transfer.
4. Runtime owner drains commands at a defined safe boundary, normally before/after an audio block according to command semantics.
5. Owner validates the complete command and applies the mutation atomically from the DSP consumer's perspective.
6. Owner publishes a compact result/status snapshot.
7. If a protocol ACK exists, it is emitted only after successful application commit.

Transport callbacks, SysEx parsers and UI handlers must not directly call EQ/dynamics configuration, sequence lifecycle or pitch-shifter reset/process APIs.

## 4. Queue design constraints

Queue topology must follow measured/verified producer count:
- one producer/one consumer may use a bounded SPSC queue;
- multiple independent producers require one queue per producer or a proven MPSC design;
- do not label a queue SPSC if UI, MIDI and transport tasks can concurrently publish.

Required properties:
- fixed capacity and preallocated storage;
- no heap allocation, blocking wait or unbounded retry in the audio callback;
- explicit full/overflow counter and deterministic recovery;
- defined ordering for note events, stop/panic/bypass and parameter updates;
- coalescing policy for high-rate continuous controls;
- critical-event capacity or priority mechanism so Note Off/stop cannot be silently starved;
- verified memory ordering and atomic support for the target compiler/MCU.

Queue capacity and overflow policy must be derived from measured peak producer rate, maximum service delay and command size. Do not invent a capacity in this design note.

## 5. Large payload and preset ownership

Sequences and presets must not be modified while the runtime owner reads them. Use a fixed-slot ownership lifecycle (for example FREE → READY → RUNTIME_OWNED → FREE) or a verified double-buffer/snapshot scheme. Define who may write each slot, when ownership transfers, and when reuse is safe. Validate a complete payload before publication; never expose a partially copied sequence.

## 6. DSP configuration and display snapshots

- Apply complete EQ/dynamics parameter sets at a defined block boundary; do not expose partially updated coefficients.
- Keep audio-owned filter/history state private.
- Publish compact read-only telemetry/display snapshots using a proven SPSC or versioned-snapshot protocol.
- UI reads snapshots only; it does not inspect mutable runtime internals.
- Sequence and note state exposed to UI must be coherent and have explicit stale/sequence semantics.

## 7. Initialization and reset

Initialize the runtime before audio ownership begins. The pitch-shifter embeds a 4096-float (16 KiB) delay-line buffer; initialization/reset clears that state. Do not trigger lazy initialization or large state clearing from an arbitrary control callback. Define stopped-state or block-boundary reset semantics and measure worst-case cost on target.

## 8. Required target-specific proof

Before implementation approval:
- identify actual RTOS/task/ISR topology and all command producers;
- identify DMA buffer ownership and cache/barrier requirements;
- prove target atomic widths and lock-free operations, if used;
- measure queue service latency, overflow and command-to-audio application latency;
- measure audio callback/task worst-case execution time and reset cost;
- prove queue/snapshot/payload memory against the target linker map and stack high-water;
- test concurrent producer pressure and state coherence on host, then repeat applicable tests on target hardware.

The Web Audio worklet's encapsulated WASM ownership is a separate execution model and does not prove firmware concurrency safety.

## 9. Status

- **SOURCE-INSPECTED:** portable C runtime is a mutable caller-owned aggregate without synchronization.
- **PROPOSED:** exclusive runtime ownership with bounded command/snapshot handoff.
- **UNVERIFIED / HARDWARE-PENDING:** actual FM-1 task topology, producer count, queue capacity, lock-free atomics, DMA ownership, memory barriers and WCET.
- No code, queue implementation, firmware integration, flash or merge is authorized by this document.
