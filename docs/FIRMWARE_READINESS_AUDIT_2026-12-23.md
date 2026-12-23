# FM1UNE portable C core — firmware-readiness audit (2026-12-23)

## Scope and evidence

This is a source-level readiness audit of the portable C11 DSP modules and `firmware/portable/fm1_firmware_runtime.{c,h}`, using the candidate based on PR #14 head `b597d0eb214a0111af0ecf504e9fddd6b98f6339`.

It is not a vendor-target build, MCU benchmark, hardware test, or flashability assessment. The repository still has no verified FM-1 vendor SDK, target HAL, linker/memory map, audio callback contract, or recovery procedure. No hardware compatibility is inferred.

## Executive verdict

**HOST-TESTABLE PORTABLE CORE; NOT YET FIRMWARE-READY.**

The portable DSP sources are separated from vendor headers, use fixed-size state, and are built with strict C11 warnings in the host Makefile. The existing firmware adapter is a collection of state/configuration and scalar processing wrappers, not a complete real-time audio block pipeline.

The first concrete real-time defect is lazy pitch-shifter initialization from the per-sample processing entry point. This performs a 16 KiB state clear and setup in the call path that a target could invoke from its audio callback.

## Findings

### F-01 — HIGH: pitch-shifter initialization can occur in the sample-processing path

Evidence: `fm1_fw_runtime_pitch_shift_sample()` checks `initialized` / `sample_rate` and calls `fm1_pitch_shifter_init()` before processing. The initializer clears the complete `Fm1PitchShifter` state with `memset`; its fixed buffer is 4096 floats (16 KiB).

Impact: first use or a sample-rate change can cause a large, data-dependent setup operation in the audio processing path. This violates the intended rule that configuration and state reset happen outside the real-time callback.

Required repair: add an explicit `fm1_fw_runtime_pitch_shifter_configure()` control/setup API. Make the per-sample function strictly process-only and return a defined bypass sample if the shifter is not configured for the current rate. Never initialize or clear the buffer from that function. Add tests proving unconfigured and mismatched-rate calls do not initialize or reset state.

### F-02 — HIGH: no bounded audio-block API or end-to-end DSP chain exists in the firmware adapter

Evidence: the runtime exposes separate scalar functions for pitch shifting, dynamics, EQ, de-essing and character processing, plus detector push/estimate and sequence tick. There is no single block API declaring input/output pointers, frame count, channel count, sample rate, processing order, bypass behavior, or maximum block size.

Impact: callback ownership, per-block work, channel semantics, stage order, and worst-case execution cannot yet be validated as one unit. Individual scalar modules passing host tests does not establish a safe firmware audio pipeline.

Required repair: define a bounded block contract after the actual target audio format and block limits are known. Keep allocation, configuration, locks, logging, storage and UI out of the callback. Add block-level deterministic tests before connecting a vendor HAL.

### F-03 — HIGH: static DSP state has a material, not-yet-budgeted RAM footprint

Evidence: `Fm1PitchShifter.buffer[4096]` occupies 16 KiB. `Fm1PitchDetectorState` contains 2048 + 1024 + 1024 floats, another 16 KiB. These two members alone account for approximately 32 KiB per `Fm1FirmwareRuntime`, excluding sequence/state, stack, audio DMA buffers, UI, MIDI and platform memory.

Impact: the code cannot be declared to fit the FM-1 until the exact MCU RAM map and remaining runtime budget are known. The fixed arrays also mean every runtime instance reserves the full capacity whether a feature is active or not.

Required repair: obtain the board/MCU memory map; record `sizeof(Fm1FirmwareRuntime)` using the target ABI; define static and stack budgets; decide whether detector/shifter workspaces can be mutually exclusive or separately owned without violating lifetime and concurrency rules.

### F-04 — HIGH: YIN estimation cost is not bounded by the current public runtime contract

Evidence: `fm1_pitch_detector_estimate()` scans the 2048-sample frame and computes difference/CMND values over a lag range, with a stride of four. It is substantially more expensive than one scalar DSP sample and currently has no scheduling/decimation contract in the firmware adapter.

Impact: calling estimate on every small audio block could dominate callback time. Passing host unit tests does not provide a worst-case execution-time guarantee.

Required repair: run estimation on a defined analysis cadence outside the audio callback where possible; publish the latest estimate through a bounded snapshot. Measure worst-case cycles at the actual sample rate, pitch range and target clock. Preserve the 65–1000 Hz detector contract and its explicit 8–66,495 Hz input-rate ceiling.

### F-05 — MEDIUM: per-sample floating-point/libm cost needs target profiling

Evidence: pitch shifting uses `floorf()` and `sinf()` in the processing function; robot character processing uses `sinf()`. Configuration paths use `expf()` / `powf()`.

Impact: host x86 timing does not predict target MCU performance or whether the target toolchain supplies efficient hardware-FPU/libm implementations.

Required repair: profile each enabled stage and the complete chain on the verified target. If optimization is needed, use measured alternatives (e.g. bounded lookup/interpolation) and retain native/WASM parity fixtures.

### F-06 — MEDIUM: 64-bit and double-precision operations require ABI/toolchain validation

Evidence: sequence tick uses `uint64_t` sample accounting; sequence duration calculation uses `double`. These are valid portable C11 operations, but their cost and atomicity are target-dependent.

Impact: a small MCU may implement these operations in software. Shared access to 64-bit values may also need explicit ownership if control/UI tasks read them concurrently.

Required repair: compile with the actual vendor compiler/ABI, inspect generated code and measure. Keep audio-owned counters private to the audio task or transfer snapshots through a documented synchronization primitive.

### F-07 — MEDIUM: runtime state ownership and cross-task parameter transfer are not implemented here

Evidence: public runtime methods mutate DSP state directly. The scaffold does not define a bounded parameter-event queue, double-buffered parameter snapshot, or concurrency ownership contract between UI/MIDI/control and audio execution.

Impact: direct calls from a UI or MIDI callback concurrent with audio processing could race on filter histories, pitch state, or sequence state.

Required repair: define one owner for each mutable DSP state. Apply parameter updates at block boundaries using a bounded queue or double-buffered snapshot; no mutex or blocking operation in the audio callback.

## Positive findings

- The inspected portable C modules include no dynamic allocation calls in their DSP processing paths.
- The core uses fixed-size state and explicit configure/reset/process APIs at module level.
- The host Makefile uses `-std=c11 -Wall -Wextra -Wpedantic -Werror`.
- PR #14 adds the 65 Hz endpoint, correct YIN cumulative normalization, boundary-safe interpolation, and an explicit detector sample-rate ceiling.
- Existing native firmware-runtime tests exercise detector, pitch guard, quantizer, sequence, pitch shifter, dynamics, EQ, de-esser and character behavior.

These are useful foundations, not proof of target suitability.

## Ordered implementation gates

1. **RT-safe setup/process split:** remove lazy initialization from pitch-shifter sample processing (F-01); add regression tests.
2. **State and ownership contract:** document audio-task ownership, parameter handoff, reset/sample-rate transitions, and detector scheduling (F-04, F-07).
3. **Bounded block API:** specify maximum frames/channels and deterministic stage order once the target audio contract is verified (F-02).
4. **Target resource report:** measure `sizeof` state, static RAM, stack, flash, per-stage WCET and complete-chain WCET on the exact MCU/toolchain (F-03, F-05, F-06).
5. **Hardware fact sheet:** confirm board revision, SDK/ABI, clocks, audio I/O, DMA, USB/BLE, memory map, internal preset slots, bootloader and recovery before any device build.

## Explicit non-claims and project boundaries

- No vendor-target firmware build or flashable image is claimed.
- No FM-1 hardware, USB-C/BLE, GarageBand, or physical audio performance test is claimed by this audit.
- No firmware flash, deployment, merge to `main`, preset replacement, or license change is included.
- This audit concerns FM1UNE only; it does not change or import Moog55 or Roland S-760 implementation details.
