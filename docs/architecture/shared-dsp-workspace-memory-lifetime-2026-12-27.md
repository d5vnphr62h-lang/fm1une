# FM Tune / FM1UNE — shared DSP workspace and memory-lifetime review

Date: 2026-12-27
Status: Documentation/design note only. No firmware or WebPlayer code changed.

## Evidence classification

- **PROVEN — source-inspected (Plaits reference only):** Plaits constructs a 16 KiB BufferAllocator and calls `allocator->Free()` before each registered engine's `Init`. Sources: https://github.com/pichenettes/eurorack/blob/f4cfa7697095a28d292bff758beb51deb49b5a86/plaits/plaits.cc and https://github.com/pichenettes/eurorack/blob/f4cfa7697095a28d292bff758beb51deb49b5a86/plaits/dsp/voice.cc.
- **DERIVED:** this reuses the same allocator address space across successive engine initializations.
- **HYPOTHESIS / PROPOSED (FM Tune):** sequential DSP phases may share temporary scratch if their lifetimes are proven non-overlapping.
- **NOT PROVEN:** that the current FM Tune pipeline has the required sequential phases, that its scratch allocations fit one arena, or that this reduces RAM.

## FM Tune memory-lifetime candidates — hypotheses

Potential buffers to inspect, not confirmed current allocations:
- transform/window scratch used during analysis;
- pitch candidate and correction scratch;
- resampling or format-conversion scratch.

Potentially long-lived resources that must remain distinct until source proves otherwise:
- input/history ring and analysis history spanning hops;
- overlap-add or output FIFO state spanning render blocks;
- input/output audio blocks and transport/monitor buffers;
- state referenced asynchronously by WebAudio or firmware consumers.

The C firmware runtime and browser AudioWorklet should only be required to share equivalent capacity/lifetime contracts after their actual implementations are inspected. Allocating typed arrays during processor initialization and reusing them in the hot path is a proposed JS practice, not evidence that current AudioWorklet code already satisfies it.

## Stereo and monitor paths — arithmetic and unknowns

Planar and interleaved stereo have the same sample payload for the same sample type and frame count. Count each simultaneously live input/output channel and conversion/resampling copy. This is arithmetic, not a measured FM Tune memory profile.

Whether FM Tune currently exposes stereo paths, how its buffers are laid out, and whether an in-place transform is safe remain **UNKNOWN** pending exact source inspection.

## Required evidence

1. Inspect the exact firmware/runtime and WebPlayer source revisions.
2. Draw the DSP stage graph; label each buffer's first write, last read, owner and lifetime.
3. Calculate peak live bytes across sample rates, quantum sizes, channel counts and correction modes.
4. Add exact-capacity/overflow tests for any future C allocator.
5. Verify typed-array capacities and hot-path allocation behaviour in JS where measurable.
6. Verify numerical parity and audio timing at the same candidate commit; target/hardware timing remains a separate gate.

Do not adopt Plaits' 16 KiB constant. No FM Tune arena size or RAM saving is currently established. This note does not authorize implementation, merge or firmware flashing.
## Cross-project audit applicability boundary

Cross-project audit governance (2026-12-27):
- Transferable principles to inspect: bounded receive/reassembly buffers, explicit memory and concurrency ownership, no unsafe heap use in ISR/audio callbacks, validation before processing/commit, ACK only after application commit, explicit error classes/counters, and canonical test-vector methods where a protocol has a stable contract.
- These are audit prompts for the firmware-first FM Tune architecture, not proof of existing defects and not an instruction to adopt Interspecs framing.
- Interspecs v0.3 constants and wire rules (manufacturer ID, frame format, message codes, cache/rejected-slot rules, payload limit and stop-and-wait) are conditional on explicit protocol adoption; FM Tune's own MIDI/transport contracts remain separate.
- Every candidate finding must be checked against the exact FM Tune branch/HEAD and classified as applicable, already satisfied, not applicable, unresolved or hardware-pending.
- No product implementation, merge, flash or licence change is authorized by this audit note.


## FM Tune source-level inventory — PR #24 HEAD

Reviewed against PR #24 HEAD `279e353bbfeecb730f8efb996279896418014e38` on 2026-12-27. This is a source inventory of the current portable runtime and browser AudioWorklet, not a target memory map or hardware profile.

### Portable C / firmware runtime

- `Fm1PitchShifter` embeds `float buffer[4096]`: exactly 16,384 bytes of sample storage when `float` is 32-bit. The remaining indices, phase and flags are additional state. The buffer is persistent delay-line history, not scratch.
- `Fm1FirmwareRuntime` embeds one pitch shifter, one dynamics state, one four-band EQ state, pitch guard/slew state, scale context and a full `Fm1Sequence` (up to 32 steps). `Fm1Sequence` contains a fixed 32-element step array. Runtime memory is caller-owned; this source does not establish whether the eventual target places it in static RAM, a dedicated pool or another region.
- `fm1_fw_runtime_init()` clears the complete runtime object with `memset`. The runtime has no allocator or arena abstraction.
- `fm1_fw_runtime_set_sequence()` copies the complete sequence into runtime-owned storage. Sequence storage therefore remains live alongside the pitch-shifter, dynamics and EQ state.
- `fm1_fw_runtime_pitch_shift_sample()` lazily initializes/reinitializes the embedded shifter when it is uninitialized or the sample rate changes. The initializer clears the shifter structure, including its 16 KiB buffer. If a future target calls this function from its audio callback on first use or during a sample-rate transition, that reset is a bounded but comparatively large callback-time memory clear. The current repository does not yet contain a verified FM-1 audio callback, so callback placement is not established.
- The DSP processing functions shown use fixed state and do not call malloc/free. This is source-level evidence for the inspected C functions only; it does not establish the allocation behaviour of a future HAL, SDK, codec or complete firmware image.

### WebAssembly state

- `dsp-core/src/fm1_wasm.c` owns static instances of pitch slew, pitch shifter, pitch guard, dynamics and EQ state. The pitch-shifter static instance includes the same 16 KiB delay-line array.
- The Makefile builds a standalone WASM module but does not declare a project-specific initial/maximum memory budget or report the compiled data/stack/linear-memory footprint. The 16 KiB buffer is therefore a known embedded state cost, not the complete WASM memory requirement.
- The AudioWorklet creates a new `WebAssembly.Instance` for each processor instance. Its static DSP state is consequently per instance, not a single process-wide shared buffer in the JavaScript page.

### AudioWorklet JavaScript typed-array inventory

The worklet allocates these fixed arrays in its constructor:
- `analysisBuffer`: 4096 Float32 values = 16,384 bytes.
- `analysisFrame`: 2048 Float32 values = 8,192 bytes.
- `difference`: 1024 Float64 values = 8,192 bytes.
- `cmnd`: 1024 Float64 values = 8,192 bytes.
- `feedbackBuffer`: `floor(sampleRate * 0.28)` Float32 values. At 48 kHz this is 13,440 values = 53,760 bytes.

The listed arrays total 94,720 bytes (92.5 KiB) at 48 kHz, excluding the WASM instance/memory, object/engine overhead, Web Audio internal buffers and browser-managed allocations. The feedback buffer scales with sample rate: it is not a fixed-size 16 KiB scratch region. All five arrays are independently live for the processor lifetime and are not candidates for mutual overlay without changing the algorithms and proving their lifetimes.

The worklet also constructs small EQ coefficient/state arrays and ordinary JavaScript objects. It posts newly-created message objects for pitch, meter and sequence telemetry from the processing path; therefore, the C DSP's allocation-free property must not be generalized to the complete JS worklet hot path.

### Lifetime and ownership conclusions

1. The 16 KiB pitch-shifter delay line is persistent state in both the portable firmware runtime and WASM adapter. Do not overlay it with analysis, feedback, EQ or other live DSP state.
2. The worklet's analysis history, analysis scratch arrays and feedback delay are simultaneously retained. Their combined known typed-array capacity is already 92.5 KiB at 48 kHz before WASM state and platform overhead.
3. The current C runtime owns a complete sequence copy and persistent processor states in one caller-owned aggregate. No source evidence yet defines a safe shared workspace region or non-overlapping scratch phases.
4. The firmware runtime and WASM adapter are separate state instances. Do not add their memory together as though they coexist in one FM-1 firmware image; use the relevant target build when budgeting firmware.
5. The worklet's JS typed arrays are browser-side memory and must not be charged to the FM-1 MCU budget. Conversely, browser memory figures cannot validate firmware feasibility.

### Still unproven / next evidence required

- Exact `sizeof(Fm1FirmwareRuntime)` and nested state sizes under the verified FM-1 compiler/ABI.
- Target linker map: .data/.bss, stack high-water, DMA/audio pools, SDK/RTOS reservations and free SRAM.
- Exact WASM linear-memory initial/maximum sizes and compiled artifact size.
- Peak browser memory under the target iPhone Safari and Android Chrome versions, including decoder/audio internals and multiple processor lifecycle/restart cases.
- Audio callback WCET and memory-clear timing at supported sample rates and block sizes.
- Whether the future firmware can keep one runtime instance exclusively owned by the audio task while UI/control changes arrive through a bounded queue or snapshot.
- Any proposed scratch sharing must name each buffer's owner, first write, last read, concurrency domain and peak-live interval, then be verified with capacity/overlap tests.

No arena size, RAM saving, target fit or real-time performance claim is established by this source inspection. No product code, firmware, WebPlayer implementation or hardware state was changed.

### Browser recording lifetime (outside the DSP core)

- `web-player/app.js` retains each non-empty `MediaRecorder` `dataavailable` Blob in `recordChunks` until the recorder stops; it then copies the array with `slice()`, constructs a combined Blob and clears the retained chunks.
- No maximum recording duration, byte budget or chunk-retention cap is enforced in this source. The browser recording path therefore has duration-dependent memory use and may temporarily retain both the chunk array and the combined Blob during finalization. This is a browser/WebPlayer lifecycle concern, not memory allocated in the FM-1 firmware DSP runtime.

## Runtime concurrency and ownership inventory — PR #24 source

Reviewed against the portable runtime and AudioWorklet at PR #24 HEAD `9a8058269606d17f59fb195f2f1b2e8db066d250`. This section distinguishes the present host implementation from a future multi-task firmware integration.

### C firmware adapter: one mutable aggregate

`Fm1FirmwareRuntime` is one caller-allocated aggregate containing sequence state, scale context, pitch slew/guard, pitch-shifter delay line, dynamics state, EQ state and sequencer counters/current-note state.

The following APIs mutate that aggregate:
- sequence lifecycle: `fm1_fw_runtime_set_sequence`, `start`, `stop`, `tick`;
- EQ: `fm1_fw_runtime_eq_configure` and `eq_process`;
- dynamics: `fm1_fw_runtime_dynamics_configure` and `dynamics_process`;
- pitch guard: `fm1_fw_runtime_filter_pitch`;
- pitch shifter: `fm1_fw_runtime_pitch_shift_sample` (including lazy init/reset);
- pitch slew: `fm1_fw_runtime_pitch_ratio`.

The read-only quantizer accesses `scale_context`. There are no mutexes, atomics, critical sections, queues or snapshot-publication mechanisms in this portable adapter. The API therefore does not make concurrent calls safe. For example, a control task calling `set_sequence` while an audio task calls `tick` can race over the sequence and step fields; a control task configuring EQ/dynamics while audio processes samples can race over filter coefficients and state. Concurrent calls to pitch-shifter init/process can race over the delay line and indices.

This is a concurrency constraint, not a confirmed current runtime bug: the repository has no verified FM-1 RTOS/HAL integration or actual task schedule yet.

### AudioWorklet: single-agent ownership in current browser implementation

The inspected worklet creates and owns its WASM instance, DSP state, typed arrays, sequence state and parameters inside one `AudioWorkletProcessor`. Its `port.onmessage` handler and `process()` method execute within the same AudioWorklet global execution context. The source does not expose the mutable DSP state to the page thread; page-to-worklet messages transfer parameter/sequence data, and the worklet updates its own state.

This provides a materially different concurrency model from a future multi-task MCU firmware. Do not infer that the WebWorklet's message handling proves the C firmware adapter is safe for concurrent UI/MIDI/audio task access. Nor should a firmware queue be added to the browser solely for architectural symmetry.

### Recommended firmware ownership contract — proposed, not implemented

1. **Audio task owns all live DSP state exclusively.** Only the audio task calls state-mutating DSP/runtime functions after initialization.
2. **Control/UI/MIDI tasks publish commands, not direct writes.** Use a bounded preallocated SPSC command queue if there is one producer, or one queue per producer / a proven multi-producer design if there are several. Do not assume SPSC if UI and MIDI can both publish concurrently.
3. **Queue overflow is explicit.** Count and expose overflow; define coalescing for continuous parameters; preserve critical transitions such as Note Off, panic/bypass and stop through reserved capacity or a priority path. Define deterministic resynchronization.
4. **Large sequence/preset payloads use ownership transfer.** Prefer fixed slots with explicit FREE → READY → AUDIO_OWNED → FREE lifecycle, or a validated double-buffer/snapshot scheme. Do not copy or mutate a multi-field sequence concurrently with audio reads.
5. **DSP configuration is applied at block boundaries.** Validate and normalize a complete parameter snapshot before publication; audio task adopts it atomically at a defined boundary. Avoid partially updated EQ/dynamics coefficient sets.
6. **Display/telemetry is read-only.** Publish a compact snapshot from audio to UI using a bounded single-writer/single-reader mechanism or a versioned snapshot with a verified consistency protocol. UI must not inspect mutable filter, voice or sequence internals directly.
7. **Initialization and reset are lifecycle operations.** Initialize runtime and clear the 16 KiB pitch-shifter buffer before audio ownership begins, or perform a controlled audio-task reset at a known stopped/block boundary. Do not let a control task reinitialize live DSP state.
8. **Document producer count, memory ownership and worst-case copy time.** Queue and snapshot capacities must be fixed from measured control rates and maximum payloads; no unbounded allocation or blocking wait in the audio callback.

### Current evidence and limitations

- **Source-inspected:** the C runtime has one aggregate mutable state and no synchronization.
- **Source-inspected:** the current worklet encapsulates its WASM state and receives messages in its own AudioWorklet context.
- **Proposed:** audio-task-exclusive DSP ownership and bounded command/snapshot handoff for future firmware.
- **Not implemented / not proven:** FM-1 RTOS task topology, interrupt priorities, producer counts, queue sizes, atomic width/lock-free guarantees, DMA ownership, memory barriers, and target worst-case execution time.
- The proposed ownership model must be adapted to the verified SDK and MCU; it is not permission to introduce an arbitrary queue implementation or to assume a specific RTOS.
