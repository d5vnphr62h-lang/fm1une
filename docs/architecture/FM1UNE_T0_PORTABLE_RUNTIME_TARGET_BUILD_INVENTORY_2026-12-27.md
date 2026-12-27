# FM1UNE T0 — Portable Runtime Target Build Inventory
**Date:** 2026-12-27  
**Status:** Source inventory complete; target compile not yet run  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Candidate source baseline:** PR #25 branch `firmware/multi-source-live-audio-ingress-2026-12-21`  
**Purpose:** Define the exact source closure for a separate compile-only PI32v2 integration candidate.

## 1. Decision

T0 must compile and link the existing portable FM Tune runtime and its direct DSP dependencies with the pinned PI32v2 toolchain, in a separate CI-only app directory. It must not replace or extend the existing isolated silence/tone probe. It must not run on hardware, be installed, flashed, or be treated as an audio-performance test.

The source inventory is complete enough to define the candidate source set. The actual target compile remains **NOT RUN** in this document.

## 2. Source closure

The current native firmware-runtime test target in the repository Makefile compiles this exact portable DSP/runtime source set:

| Source | Responsibility | T0 inclusion |
|---|---|---|
| `dsp-core/src/fm1_pitch.c` | Pitch quantization, pitch guard, pitch-ratio slew | Required |
| `dsp-core/src/fm1_sequence.c` | Sequence timing, note/tie resolution and step advance | Required |
| `dsp-core/src/fm1_pitch_shifter.c` | Fixed-memory pitch-shifter processing | Required |
| `dsp-core/src/fm1_dynamics.c` | Input gain, high-pass, gate and compressor | Required |
| `dsp-core/src/fm1_eq.c` | Four-band EQ | Required |
| `dsp-core/src/fm1_pitch_detect.c` | Portable YIN-style pitch detector | Required |
| `firmware/portable/fm1_firmware_runtime.c` | Caller-owned aggregate runtime adapter | Required |
| `firmware/portable/fm1_audio_input.c` | Portable audio-session state and snapshot model | Required as a separately compiled object |

Required headers:
- `dsp-core/include/fm1_pitch.h`
- `dsp-core/include/fm1_sequence.h`
- `dsp-core/include/fm1_pitch_shifter.h`
- `dsp-core/include/fm1_dynamics.h`
- `dsp-core/include/fm1_eq.h`
- `dsp-core/include/fm1_pitch_detect.h`
- `firmware/portable/fm1_firmware_runtime.h`
- `firmware/portable/fm1_audio_input.h`

Exclude `fm1_wasm.c` and WebAssembly ABI sources from T0. They are browser bindings, not firmware runtime dependencies. Do not copy host test files into the target app.

## 3. Known compile and link risks

### C1 — `double` arithmetic in portable target sources

Two required modules use explicit `double` arithmetic:
- `fm1_sequence_step_samples()` uses double for base step duration, swing factor, multiplication and rounding.
- `fm1_pitch_detect_yin()` uses double for RMS energy accumulation, difference-function sums, cumulative mean normalized difference and cycle-count validation.

The pinned fm1-base application build policy documented in the platform audit rejects `double` in application code. These are therefore **known target-policy incompatibilities to test**, not yet a recorded T0 compiler failure. T0 must not silently skip either module. If the build rejects them, stop and record the exact diagnostic; propose a separate numerical-parity-preserving remediation rather than weakening the platform check.

### C2 — math-library dependencies

The source closure references single-precision math functions including `expf`, `exp2f`, `powf`, `sinf`, `cosf`, `sqrtf`, `floorf`, `fabsf`, `fminf`, `fmaxf`, and `isfinite`. The target link must resolve the required compiler/runtime math implementation. A host `-lm` success does not prove PI32v2 link compatibility or runtime cost.

### C3 — 64-bit state and arithmetic

`Fm1FirmwareRuntime` contains a `uint64_t step_elapsed_samples` member. The sequence/runtime code also uses 64-bit intermediate values. The target ELF must be inspected for helper calls such as `__divdi3` / `__udivdi3` and other unexpected compiler-runtime dependencies. Do not infer their presence or absence from the C source alone.

### C4 — fixed RAM objects

- `Fm1PitchShifter.buffer`: 4096 floats = 16,384 bytes (16 KiB) in each runtime instance.
- `Fm1PitchDetectWorkspace`: two 1024-float arrays = 8,192 bytes (8 KiB) per workspace.
- These are distinct from platform USB audio rings, DMA buffers, stacks, RTOS/platform reservations and application state.
- The total linked RAM footprint is not established by adding these source-level sizes. Obtain actual target `sizeof`, ELF sections, linker map, stack analysis and platform memory report.

### C5 — runtime initialization and processing behaviour

- `fm1_fw_runtime_init()` clears the entire runtime aggregate with `memset`.
- `fm1_fw_runtime_pitch_shift_sample()` lazily initializes/reinitializes the pitch shifter when uninitialized or when sample rate changes; initialization clears its 16 KiB delay buffer.
- `fm1_fw_runtime_eq_configure()` and `fm1_fw_runtime_dynamics_configure()` calculate coefficients using transcendental math.
- `fm1_fw_runtime_detect_pitch()` is a bounded API at 2048 input samples, but its YIN implementation has nested lag/sample loops. T0 is compile/link only and does not establish that it fits any audio deadline.

These operations must not be interpreted as safe to execute in a hard audio callback merely because they compile.

## 4. T0 target candidate requirements

A separate CI-only application should:
1. Stage the exact source closure and headers above from the pinned FM1UNE commit.
2. Use the same pinned `fm1-base`, BSP, AC79 SDK and PI32v2 toolchain as the isolated probe workflow.
3. Compile every required source unit; do not omit YIN or sequence code to obtain a green build.
4. Link references to runtime and audio-input APIs so the linker cannot silently discard the integration surface.
5. Produce retained non-installable evidence: exact FM1UNE source commit, platform/BSP/toolchain identities, ELF, linker sections, symbols, disassembly, size report, stack-check output and SHA-256 manifest.
6. Fail on unresolved symbols, target-policy violations and unexpected forbidden helper references.
7. Keep package/install/flash actions out of the workflow. Any transient package emitted by the platform build must not be retained or distributed as a release candidate.

The candidate app may contain minimal deterministic call sites to retain/link the APIs, but those call sites are not a product audio implementation and must be clearly labelled compile-probe code.

## 5. T0 pass criteria

T0 passes only if:
- every source in Section 2 compiles with the pinned PI32v2 compiler;
- the complete portable runtime and audio-input objects link into the separate target candidate;
- all required math/compiler-runtime symbols resolve;
- no forbidden target-policy diagnostics are suppressed;
- the target ELF and memory/stack evidence are retained and tied to exact source/toolchain identities.

T0 does **not** prove:
- DSP numerical parity on target;
- target execution or real-time performance;
- USB Audio ingress/egress;
- analysis-worker scheduling;
- safe runtime concurrency;
- physical controls, MIDI, UI or preset behaviour;
- RAM headroom under the full platform/product configuration;
- physical FM-1 compatibility.

## 6. Source identity and evidence

Source files were inspected on PR #25 branch `firmware/multi-source-live-audio-ingress-2026-12-21`. Blob identities:
- `fm1_pitch.c`: `798ed1ad02eb21075a0ea4d67212ff779e149a98`
- `fm1_sequence.c`: `edb6cf05f8fcb7608b704b33de16ff325ef3d64a`
- `fm1_pitch_shifter.c`: `0ae223312ede7f1fc7baaa24331a9e6a413560a8`
- `fm1_dynamics.c`: `08f440d1a9baf3c2e9f7901c7028775c3bca5e99`
- `fm1_eq.c`: `50ddf88ff285317bf9992f1655196af748f844d3`
- `fm1_pitch_detect.c`: `17d25aac13637988e44134c918ef631a8c35337c`
- `fm1_firmware_runtime.c`: `d72d04e8d975acb432e3ca1cbbb7195c4b8f8edc`
- `fm1_audio_input.c`: `262d1539d277624c9abbf3becbcb7dfe3d1cf705`

The Makefile's native runtime test target confirms the seven-source DSP/runtime closure above; the audio-input session is built as a separate native test target. The target candidate must include both.

## 7. Change control

This is a source inventory and target-build specification only. No product source, target probe source, workflow or firmware image was changed by this document. T0 remains NOT RUN. No firmware package was installed or flashed, no PR was created or merged, and no licence or stock firmware was changed.
