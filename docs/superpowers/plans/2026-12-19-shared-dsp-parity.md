# Shared DSP WebPlayer and Firmware Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Route shared musical pitch and sequence behavior through one portable C11 core consumed by both the WebPlayer via WebAssembly and the firmware adapter via native C.

**Architecture:** Keep `dsp-core/` as the single source of truth. Build a no-JS-glue WASM module for the browser and compile the same source files natively for firmware. Platform-specific code remains in thin adapters; parity is tested with identical deterministic vectors.

**Tech Stack:** C11, Emscripten/WebAssembly, AudioWorklet, JavaScript/Node tests, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-19-shared-dsp-parity-design.md`

## Global Constraints

- Portable C11; no browser, Swift/UIKit, MIDI transport or vendor hardware headers in `dsp-core/`.
- No dynamic allocation, locks, logging, filesystem or unbounded work in real-time callbacks.
- Monitor OFF by default; monitor and record buses remain aligned.
- Exactly 27 logical FM-1 keys; internal memory slots only; no SD-card assumptions.
- Firmware is not called flashable or vendor-buildable without verified hardware/toolchain evidence.
- Every new feature must have one shared-core implementation and both platform adapters/tests before it is called complete.

## Review Focus

- Non-finite BPM, swing, pitch modulation or sample-rate inputs must fail safe and not poison later audio blocks.
- Invalid sequence lengths, note values, loop flags and step indices must not read outside fixed arrays.
- A missing or failed WASM module must fail closed with monitor disabled rather than silently switch to a different JS algorithm.
- WASM/native floating-point results may differ slightly; tests must use bounded tolerances and exact comparisons only for integer/state behavior.
- Worklet construction, module transfer and browser startup failures must surface a useful error and leave microphone monitoring off.

---

### Task 1: Stable WASM ABI for shared pitch and sequence functions

**Files:**
- Create: `dsp-core/include/fm1_wasm.h`
- Create: `dsp-core/src/fm1_wasm.c`
- Test: `dsp-core/tests/test_fm1_wasm.c`
- Modify: `Makefile`

**Interfaces:**
- Produces `int fm1_wasm_quantize_midi(int midi_note, unsigned root_pc, unsigned scale_mask)`.
- Produces `void fm1_wasm_pitch_ratio_reset(void)`.
- Produces `float fm1_wasm_pitch_ratio_update(unsigned source_midi_note, int target_midi_note, unsigned root_pc, unsigned scale_mask, unsigned retune, float dt_s, float modulation_cents)`.
- Produces `uint32_t fm1_wasm_sequence_step_samples(float bpm, float swing, unsigned length, unsigned step_index, uint32_t sample_rate)`.
- Produces `int fm1_wasm_sequence_next_index(unsigned length, unsigned loop, unsigned current_index)`; returns -1 when sequence ends or inputs are invalid.
- Uses the shared `fm1_quantize_midi_note`, `fm1_pitch_slew_note_ratio`, `fm1_sequence_step_samples` and `fm1_sequence_next_index` functions; no duplicate musical algorithm.

- [x] **Step 1: Write failing native wrapper tests** for scale quantization (including lower-note tie), explicit target octave, retune convergence/reset, swing step lengths, loop wrap and non-loop termination.
- [x] **Step 2: Run** `make clean test`; expected: compile/test fails because wrapper symbols do not exist.
- [x] **Step 3: Implement** the wrapper ABI and use static pitch-slew state (no heap allocation).
- [x] **Step 4: Run** `make clean test`; expected: all existing and wrapper tests pass under `-Wall -Wextra -Wpedantic -Werror`.
- [x] **Step 5: Commit** the wrapper and tests.

### Task 2: Firmware-native adapter using the shared core

**Files:**
- Create: `firmware/portable/fm1_firmware_runtime.h`
- Create: `firmware/portable/fm1_firmware_runtime.c`
- Test: `firmware/tests/test_fm1_firmware_runtime.c`
- Modify: `Makefile`, `firmware/README.md`

**Interfaces:**
- `Fm1FirmwareRuntime` owns only adapter state: current `Fm1Sequence`, step index/sample counter, `Fm1PitchSlew`, and `Fm1ScaleContext`.
- `fm1_fw_runtime_init`, `fm1_fw_runtime_set_sequence`, `fm1_fw_runtime_tick`, and `fm1_fw_runtime_pitch_ratio` call the shared core; they must not reproduce its algorithms.
- Adapter contains no vendor headers and is host-buildable until the verified FM-1 SDK is known.

- [x] **Step 1: Write failing tests** for adapter initialization, sequence event emission at exact sample boundaries, loop wrap, stop-at-end, scale target and pitch ratio.
- [x] **Step 2: Run** `make clean test`; expected: firmware adapter symbols missing.
- [x] **Step 3: Implement** the thin native adapter using the shared C APIs.
- [x] **Step 4: Run** `make clean test`; expected: all tests pass with strict warnings.
- [x] **Step 5: Commit** adapter and tests.

### Task 3: WebAssembly build and native/WASM parity tests

**Files:**
- Create: `web-player/tests/wasm-parity.test.mjs`
- Modify: `.github/workflows/ci.yml`, `Makefile`
- Build output: `web-player/fm1-dsp.wasm` (generated, not committed)

**Interfaces:**
- Build command: `make wasm`.
- Exports exactly the stable ABI from Task 1.
- Node tests instantiate the generated WASM and compare its exports with native golden vectors emitted by the C test executable or a shared vector file.
- Tolerance for float ratio: absolute error <= 1e-5; integer quantization and sequence indices exact; step sample counts differ by no more than one sample.

- [x] **Step 1: Write failing WASM parity tests** that require the module and compare the ABI outputs against checked-in deterministic vectors.
- [x] **Step 2: Run** `node --test web-player/tests/wasm-parity.test.mjs`; expected: fail because the module/build target is absent.
- [x] **Step 3: Add** Emscripten build target and export list; compile the same C source files.
- [x] **Step 4: Run** WASM tests; expected: parity tests pass within tolerances.
- [x] **Step 5: Add** Emscripten setup/build to GitHub Actions and run the complete workflow.

### Task 4: WebPlayer AudioWorklet consumes shared WASM core

**Files:**
- Modify: `web-player/app.js`
- Modify: `web-player/worklet/fm1-media-processor.js`
- Modify: `web-player/tests/f0-detector.test.mjs`
- Modify: `web-player/index.html` only if a module path/config hook is needed.

**Interfaces:**
- App fetches and compiles `./fm1-dsp.wasm` before constructing the AudioWorkletNode.
- The compiled `WebAssembly.Module` is passed through `processorOptions`; the worklet instantiates it synchronously and verifies required exports.
- The worklet calls WASM for MIDI quantization, pitch-ratio smoothing and sequence timing/advance.
- No JS fallback algorithm is permitted for these shared functions. Missing WASM fails closed and leaves monitor OFF.

- [x] **Step 1: Add failing worklet tests** for shared-module requirement, WASM quantization, explicit target octave, retune state reset and sequence step advancement.
- [x] **Step 2: Run** targeted Node tests; expected: tests fail because no WASM ABI is loaded/used.
- [x] **Step 3: Load** the compiled module in app startup and pass it to the worklet; wire the worklet to the shared exports.
- [x] **Step 4: Remove** or make unreachable the old JS quantizer and JS-only sequence timing/slew path.
- [x] **Step 5: Run** all WebPlayer tests and verify monitor remains off when module initialization fails.

### Task 5: Feature parity inventory and CI quality gates

**Files:**
- Create: `docs/FEATURE_PARITY.md`
- Modify: `.github/workflows/ci.yml`, `.github/workflows/pages.yml`, `firmware/README.md`, `docs/PRODUCT_ARCHITECTURE.md`, `README.md`

- [x] **Step 1: Write parity inventory tests/checks** that fail if a feature marked shared lacks a native and WASM build/test path.
- [x] **Step 2: Add** CI checks for strict native C, firmware adapter host build, Emscripten/WASM build, JS syntax, WebPlayer tests and parity tests.
- [x] **Step 3: Update** Pages workflow to build the WASM file before publishing `web-player/`.
- [x] **Step 4: Document** web-only legacy stages (YIN, time-domain shifter, gate, compressor, EQ and character FX) as not yet firmware-equivalent.
- [ ] **Step 5: Run** the complete CI workflow and inspect GitHub job logs; request an independent review before marking the branch ready.

## Completion definition

This plan completes the first shared-function parity milestone only. It does not mean all current WebPlayer DSP features have been ported. Remaining stages must be migrated one by one into the shared C core, with the same tests run against native and WebAssembly builds before each stage is marked shared.
