# FM1U firmware engineering scaffold

**Status:** host-buildable portable firmware adapter scaffold exists; no vendor FM-1 target, hardware HAL or flashable firmware image exists.

## Shared implementation already present

- `firmware/portable/fm1_firmware_runtime.c` is a hardware-independent native adapter.
- It uses the same `dsp-core/` pitch quantization, absolute-note pitch slew, voiced-confidence hysteresis/octave-jump guard, dual-head pitch shifter, input gain/high-pass/gate/compressor dynamics, four-band EQ, output trim, -1 dBFS hard peak ceiling, robot/telephone character and feedback delay (using caller-owned 280 ms workspace), sequence sanitization, step timing, loop advancement and tie/rest resolution as the WebPlayer's WebAssembly build.
- `make test` compiles and tests the adapter with strict C11 warnings.
- The WebPlayer uses the shared WASM core for scale quantization, pitch-ratio retune, voiced-confidence hysteresis/octave-jump guarding, dual-head pitch shifting, input dynamics, four-band EQ, output trim, hard peak ceiling, robot/telephone character, feedback delay and sequence timing/advance. The F0 estimator itself remains browser-only. Both targets implement sequence tie/rest behavior; FX punch markers remain metadata. Hardware audio I/O and the vendor-specific build remain unverified; see [feature parity matrix](../docs/FEATURE_PARITY.md).

The pitch shifter uses a fixed 4096-float buffer (16 KiB) and currently supports 8–88 kHz and pitch ratios from 0.25 to 4.0. This is a declared portable-core memory/sample-rate budget, not evidence that the code fits or runs on the FM-1 MCU; the actual device RAM budget must be measured.

## Objective
Prepare a hardware-adapter layer for a future FM-1 build while keeping musical decisions and signal processing portable. The firmware must use the existing shared DSP core where it fits, and must not fork pitch/key/scale behavior into a second implementation.

## Non-negotiable device constraints
- FM-1 landscape control surface and compact TFT feedback.
- Exactly 27 physical keys in the project control model.
- Internal memory slots only; do not design around an SD-card slot.
- Preserve the recognizable FM-1 encoder/button geometry and physical control semantics.
- Do not copy stock M-VAVE firmware, proprietary presets, assets, or protected implementation.
- No experimental flash until hardware revision, SDK/ABI, bootloader, memory map, audio path, USB/BLE stack, and a tested recovery route are known.

## Proposed firmware layers
| Layer | Responsibility | Dependency rule |
|---|---|---|
| Device HAL | clocks, timers, GPIO, ADC/DAC or codec, DMA, display bus | vendor SDK only here |
| Audio I/O | input/output buffers, sample-rate and block-size negotiation, clipping/overload telemetry | no UI or filesystem work in callback |
| Shared DSP | pitch tracking/correction, dynamics and effects | portable C/C++; no device headers |
| Control model | normalized parameters, ranges, defaults, validation | shared parameter IDs; no display code |
| Input adapter | 27-key events, encoders, buttons, debouncing, long-press/repeat | maps hardware events to semantic actions |
| Display adapter | TFT pages, meters, note/cents/confidence and status | reads snapshots; never owns DSP state |
| MIDI adapter | USB-MIDI/BLE-MIDI where actually supported | protocol versioned; transport independent |
| Preset store | fixed-size user state in internal slots | bounded writes; power-loss-safe format |
| Update/recovery | verified image process if platform supports it, rollback procedure | only after bootloader and vendor process verified |

## Real-time audio contract
1. Audio callback performs bounded DSP only: no allocation, locks, logging, file I/O, network, or UI calls.
2. All parameter changes arrive through a bounded, preallocated event queue or double-buffered parameter snapshot.
3. Control and display tasks consume telemetry snapshots; they never block the audio task.
4. Every DSP block has explicit sample rate, frame count, channel count, and reset semantics.
5. Bypass must be click-safe and deterministic. Input/output protection and clipping telemetry must not depend on monitor being enabled.
6. If the measured device budget cannot support the complete processor, disable optional stages rather than silently increasing latency or starving the audio task.

## Memory and CPU policy
No RAM, flash, CPU, sample-rate, or block-size numbers are assumed. Measure them on the exact hardware revision before selecting algorithms.
- Prefer fixed-size buffers and static allocation.
- Keep preset records compact and versioned; use internal slots only.
- Profile worst-case execution time, not average CPU.
- Establish separate budgets for audio DSP, UI refresh, MIDI servicing, and storage writes.
- Avoid FFT-heavy or look-ahead effects in the first hardware profile until profiling proves they fit.
- Provide a reduced-latency voice-correction profile and a higher-quality profile only if hardware measurements justify both.

## First firmware milestone after hardware access
**F0 — Hardware fact sheet (blocking gate):**
- exact FM-1 revision / board identifier and MCU or SoC;
- supported firmware SDK, compiler, linker and ABI;
- memory map, RAM/flash budgets and internal preset-slot format;
- audio input/output hardware, channels, ADC/DAC or codec, supported sample rates;
- audio callback/block constraints and DMA behavior;
- exact 27-key note/event mapping;
- encoder/button IDs, display resolution/protocol and refresh budget;
- USB descriptors, USB-MIDI support and power/host behavior;
- BLE chipset, stack/profile and BLE-MIDI support;
- bootloader, signing requirements, recovery/rollback and stock firmware restoration.

**F1 — Bring-up without audio modification:**
- read-only control/display diagnostic;
- key/encoder/button event map;
- MIDI loopback and reconnect test;
- internal preset-slot read/write test with power-loss safeguards;
- audio loopback and latency/overload measurement, if a supported audio path exists.

**F2 — DSP integration:**
- compile shared C core for the verified target;
- run the same deterministic test vectors on host and target;
- add fixed-point conversion only if the target requires it and verify numerical error;
- add pitch shifter only after the standalone algorithm passes audio-fixture tests.

**F3 — Controlled prototype:**
- analysis-only mode first;
- explicit monitor enable, default OFF;
- correction path behind a clearly labelled experimental switch;
- thermal/CPU/memory/latency soak tests and documented recovery.

## Firmware UI allocation
- TFT home: detected note, target note, Hz, cents, confidence, input level, clipping, active key/scale, preset, monitor/bypass and error state.
- 27 keys: note target / scale audition only where the hardware event map supports it; note mapping remains unverified until F0.
- Encoders: MASTER, SELECT, PRESETS, ALGORITHM and four assignable controls. Assignments are semantic parameter IDs, not hard-coded DSP memory addresses.
- Buttons: octave, FX, SEL, ENV, LFO, EDIT, GLO, HOME, SAVE, ARP, SEQ and PLAY/STOP. Functions are assigned per project mode and must be visible on the TFT.
- Never put a critical safety state only on a transient LED or hidden long-press.

## Exit criteria
Firmware may be called buildable only when it compiles against the verified vendor toolchain. It may be called testable only when the hardware test matrix is documented and executed. It may be called flashable only when the image format, bootloader procedure, signing requirements and recovery route are verified on the exact device revision.


## Effects-specific target integration budget

The shared character-effects implementation is portable C, but the firmware adapter is not yet a vendor-target integration. The delay line is caller-owned and must be allocated for each independent signal channel:

| Sample rate | Delay samples (floor(rate × 0.28)) | One mono delay buffer |
|---:|---:|---:|
| 44,118 Hz | 12,353 floats | 49,412 bytes |
| 48,000 Hz | 13,440 floats | 53,760 bytes |

A true stereo implementation requires two independent `Fm1EffectsState` instances and two delay buffers: 98,824 bytes at 44,118 Hz or 107,520 bytes at 48 kHz, before pitch-shifter memory, other DSP state, DMA buffers, stacks, RTOS objects, and vendor runtime overhead. Do not share one state/buffer between interleaved left/right samples: filter history, phase, and delay position would be coupled.

Integration rules:
- Place the delay buffer in a statically reserved BSS region or a verified audio-memory arena. Do not put it on an audio callback stack.
- Call `fm1_fw_runtime_effects_configure()` only during initialization or a controlled reconfiguration phase: it validates capacity, clears the delay memory and calculates filter coefficients.
- Call `fm1_fw_runtime_effects_reset()` only outside the real-time callback: reset clears the full delay buffer.
- Keep the configured buffer alive for the entire lifetime of its effects state. Do not resize, free, or relocate it while processing is active.
- The current effects process path performs per-sample `sinf()` for robot modulation and `tanhf()` for saturation. Their worst-case cost must be measured on the exact MCU/compiler/libm build; host timings are not target evidence.
- At a 128-frame audio block, the nominal block interval is about 2.90 ms at 44,118 Hz and 2.67 ms at 48 kHz. This is a deadline to measure against, not a measured FM-1 capability or confirmed FM-1 DMA block size.
- Until a target memory map and stereo routing contract exist, treat the firmware adapter's effects integration as mono-only and do not claim stereo-safe operation.

The repository currently has no vendor FM-1 target project, hardware HAL, linker script, target compiler configuration, or flashable image. The figures above are deterministic workspace sizing only. They do not establish that the workspace fits in device RAM or that the processing meets a real-time deadline.
