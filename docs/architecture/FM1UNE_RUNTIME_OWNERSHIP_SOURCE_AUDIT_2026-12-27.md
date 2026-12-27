# FM1UNE Runtime Ownership — Source Audit Addendum
**Date:** 2026-12-27  
**Status:** Source-inspected review; no implementation change  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Review source:** `firmware/multi-source-live-audio-ingress-2026-12-21`  
**Reviewed files:** `firmware/portable/fm1_firmware_runtime.h/.c`, `firmware/portable/fm1_audio_input.h/.c`, `firmware/tests/test_fm1_firmware_runtime.c`

## 1. Scope and evidence boundary

This addendum records source-level ownership findings for the portable C runtime and audio-input session model. It does not claim that a particular FM-1 RTOS task topology exists. The reviewed APIs are caller-owned portable C functions; their thread-safety must not be inferred from host unit tests.

The source review was performed against the named branch. Relevant blob identities:
- `fm1_firmware_runtime.h`: `b160701e262931a0d96cc8bb98ad83db6b8c973f`
- `fm1_firmware_runtime.c`: `d72d04e8d975acb432e3ca1cbbb7195c4b8f8edc`
- `fm1_audio_input.h`: `b853931ef2873a81948632320ad73237e785affe`
- `fm1_audio_input.c`: `262d1539d277624c9abbf3becbcb7dfe3d1cf705`
- `test_fm1_firmware_runtime.c`: `97c87ef3f20ab336553c42057f8d3e9eb7341199`

## 2. Runtime aggregate ownership

`Fm1FirmwareRuntime` contains sequence state, scale context, pitch slew and guard state, pitch-shifter state, dynamics state, EQ state, and sequencer counters/current-note state. The public API exposes mutating operations across all these members.

| State / operation | Mutating API | Source-level owner today | Concurrency conclusion |
|---|---|---|---|
| Runtime initialization | `fm1_fw_runtime_init` | Caller | Whole-object `memset`; must not overlap any runtime use |
| Sequence state | `set_sequence`, `start`, `stop`, `tick` | Caller | Not safe to call concurrently on the same runtime |
| EQ state | `eq_configure`, `eq_process` | Caller | Configure/process require serialization |
| Dynamics state | `dynamics_configure`, `dynamics_process` | Caller | Configure/process require serialization |
| Pitch guard | `filter_pitch` | Caller | Stateful filter; concurrent calls race |
| Pitch shifter | `pitch_shift_sample` | Caller | Stateful delay line; concurrent calls race |
| Pitch slew | `pitch_ratio` | Caller | Stateful slew state; concurrent calls race |
| Scale context | initialized by `runtime_init`; read by quantize/pitch ratio | Caller | Treat as immutable after initialization unless access is serialized |

**Finding R1 — API is not concurrency-safe by itself.** No mutex, atomic, critical section, command queue, or snapshot protocol is present in this portable adapter. This is an API constraint, not proof of an active product race. A firmware integration must assign one owner and route cross-context changes through an explicit handoff.

**Finding R2 — initialization is a lifecycle operation.** `fm1_fw_runtime_init` clears the complete aggregate. It must complete before publication to any consumer, and must not run while processing or another runtime API can access the object.

**Finding R3 — pitch-shifter initialization can occur on the processing call path.** `fm1_fw_runtime_pitch_shift_sample` lazily initializes the embedded shifter when it is uninitialized or the sample rate changes. The underlying initializer clears the shifter state, including its 4096-float delay buffer (16,384 bytes when float is 32-bit). The exact call context is not established by this portable source. Firmware integration must either pre-initialize before real-time ownership or perform a controlled reset at a documented stopped/block boundary. Do not label this an observed callback-time cost until the callback integration is inspected and measured.

## 3. Pitch detection workspace

`Fm1PitchDetectWorkspace` is caller-owned and contains two arrays of 1024 floats:
- `difference[1024]`: 4096 bytes;
- `cmnd[1024]`: 4096 bytes;
- total: 8192 bytes (8 KiB), assuming 32-bit float.

The header explicitly says to place it in static/BSS or a dedicated audio arena, not on a small real-time callback stack. Runtime detection accepts up to 2048 samples.

**Finding R4 — workspace ownership is external to the runtime.** The workspace is passed by pointer and is not embedded in `Fm1FirmwareRuntime`. Its owner, lifetime, and permitted execution context are the caller's responsibility.

**Finding R5 — shared-workspace concurrent calls are unsafe.** `fm1_fw_runtime_detect_pitch` passes the two arrays to the detector as mutable scratch. Two concurrent calls using the same workspace can overwrite each other's scratch. A caller must serialize use or allocate independently owned workspaces. This is a source-derived constraint; the implementation contains no synchronization.

**Finding R6 — runtime parameter is not used as DSP state.** In the inspected implementation, `runtime` is checked for NULL but is not otherwise read or mutated by `fm1_fw_runtime_detect_pitch`; the detector operates on the input samples, caller workspace, and output estimate. Do not assume that detection is serialized merely because a runtime pointer is supplied. The actual serialization boundary is the workspace and caller contract.

The existing test uses a static workspace, which correctly avoids a small stack allocation in that test. It verifies a 2048-sample frame and rejection of 4096 samples, but does not test concurrent workspace access, ownership transfer, or target stack/RAM placement.

## 4. Audio input session object and snapshot

`Fm1AudioInput` is explicitly documented as **not thread-safe**. Its owner must serialize init/configure/start/stop and telemetry mutations. The header instructs the platform adapter to publish an immutable per-session snapshot to the audio thread at a block boundary rather than allowing the callback to read the mutable control object.

The source implements `fm1_audio_input_make_snapshot` as a direct field-by-field copy. It does not use atomics, a lock, a sequence counter, or a critical section.

**Finding R7 — snapshot copy requires external serialization.** The copy is stable only under the documented condition that the caller serializes mutations while the snapshot is made. It is not, by itself, a lock-free cross-thread publication primitive. The integration must define how the completed snapshot is transferred and observed atomically/consistently by the audio consumer.

**Finding R8 — generation is a stale-data discriminator, not synchronization.** Configure/source-format changes and streaming stop advance a 32-bit generation. The comment requires the platform adapter to discard old queued blocks when it observes a new generation. The generation field does not itself prevent concurrent reads/writes or guarantee that the consumer observes the snapshot and generation consistently.

**Finding R9 — session state has one control-plane owner.** The session object and its cumulative discontinuity/drop counters must be mutated by the serialized control-plane owner. The audio callback must consume a published immutable snapshot and separately owned audio blocks, not read or update this control object directly.

## 5. Verified versus unresolved

### Source-inspected
- Runtime and audio-input structs are caller-owned.
- Runtime mutators share one aggregate and contain no synchronization.
- Runtime initialization clears the aggregate.
- Pitch shifter is lazily initialized from the sample-processing API.
- Pitch-detection scratch is caller-owned, 8 KiB, and mutable.
- Audio input session is explicitly non-thread-safe.
- Snapshot creation is a plain copy whose safety depends on caller serialization.

### Not established by this source review
- Actual FM-1 task/ISR topology and which context currently calls each API.
- Whether one runtime instance is used by one audio owner in the target integration.
- Queue implementation, producer count, queue capacity, overflow policy, and memory barriers.
- Snapshot publication mechanism and target atomic-width guarantees.
- DMA/audio block ownership, cache coherency, and buffer lifetime.
- Target stack high-water, linked RAM placement, and worst-case execution time.
- Whether sample-rate changes can occur while audio is active, and the measured cost of shifter reinitialization in that situation.

## 6. Required integration evidence

Before treating the ownership design as implemented, inspect the actual firmware entry point and callback/task wiring and provide:

1. A call graph from UI, physical controls, MIDI, audio callback/ISR, and supervisor to every runtime mutator.
2. An owner table for each mutable runtime member and each workspace, including lifecycle and destruction/reset rules.
3. The actual command/snapshot handoff, including producer count and whether SPSC assumptions hold.
4. Defined queue-full, coalescing, Note Off/panic/stop priority, disconnect, and generation-resynchronization behaviour.
5. A consistent snapshot-publication proof for `Fm1AudioInputSnapshot` and any parameter/sequence snapshots.
6. Tests for concurrent producer/consumer boundaries, workspace reuse, reset during lifecycle transitions, and stale-generation block rejection.
7. Target measurements for stack, RAM placement, and real-time cost. Host tests alone are insufficient.

## 7. Disposition

| ID | Disposition | Reason |
|---|---|---|
| R1 | Applicable — integration contract required | Portable runtime exposes unsynchronized mutable state |
| R2 | Applicable — lifecycle contract required | Whole-object initialization |
| R3 | Applicable — verify target call placement | Lazy state clear on first use/sample-rate change |
| R4 | Applicable — owner must be named | Caller-owned scratch |
| R5 | Applicable — serialize or isolate | Shared mutable scratch |
| R6 | Applicable — clarify API contract | Runtime pointer is only a validity gate in this function |
| R7 | Applicable — publication mechanism unresolved | Plain copy depends on external serialization |
| R8 | Applicable — not a synchronization mechanism | Generation only tags sessions/data |
| R9 | Applicable — enforce single control-plane owner | Mutable session/counters |

No finding in this document authorizes an arbitrary RTOS, queue, locking primitive, or wire protocol. Select synchronization only after the actual pinned FM-1 SDK and task topology are inspected.

## 8. Change control

This is a documentation-only source audit. No firmware or WebPlayer code was changed. No PR was created, merged, or retargeted. No firmware was packaged for release, installed, or flashed. No license was changed.
