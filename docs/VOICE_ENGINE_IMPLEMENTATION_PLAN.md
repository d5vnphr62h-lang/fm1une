# FM1UNE Voice Engine — implementation and firmware expansion plan

**Status:** engineering plan based on `main` plus the current PR #13 implementation branch, reviewed 2026-12-19. This document distinguishes implemented shared DSP from browser-only behavior, planned work, and hardware-blocked work. It does not claim that planned modules are already audible or firmware-ready.

## Current branch progress (2026-12-19)

- **Split-band de-esser:** portable C module added in `dsp-core/src/fm1_deesser.c`; connected to the WASM ABI, AudioWorklet, and native firmware runtime adapter. The WebPlayer exposes threshold, split frequency, amount and enable controls on the FX page, and includes these values in preset snapshots. The effect defaults OFF. Native response tests and native/WASM parity vectors are added; the first native/WASM CI suite passed, but no listening test on iPhone or FM-1 hardware has been performed.
- **YIN F0 estimator:** the former JavaScript difference/CMND loop has been ported to `dsp-core/src/fm1_pitch_detector.c`. The AudioWorklet now feeds the shared WASM detector sample-by-sample; the firmware adapter calls the same C implementation. Native tests and a native/WASM reference vector pass CI; recorded voice/noise fixture validation and target CPU profiling remain pending.
- **Character modes:** the first-pass 42 Hz robot ring modulator and telephone band-pass filter are now in `dsp-core/src/fm1_character.c`, called by WASM/AudioWorklet and the native firmware adapter. Native behavior and native/WASM parity tests passed CI run #140; feedback and saturation remain browser-only.
- **Preset allocation:** WebPlayer now treats slots 1–12 as the current factory set, slot 13 as a protected reserved placeholder (patch content still needs confirmation), and slots 14–16 as the three user slots. The placeholder is deliberately non-writable; no existing factory patch is overwritten.
- **Validation:** CI run #345 passed native C and WASM builds, ASan/UBSan, native/WASM parity, the 110/220/440/880 Hz F0 tests, robot/telephone character tests, target-key and monitor/record-bus safety tests, diagnostic-console tests, feature-parity checks, browser/AudioWorklet syntax and preset-bank schema validation. CodeQL for the current head is still running. No iPhone or FM-1 listening test has been performed.

## 1. Product boundary

FM1UNE has three related but separate deliverables:

1. **Live WebPlayer:** browser microphone/file capture, real-time processing, monitor, recording/export, 27-key performance surface.
2. **MIDI / DAW integration:** USB-MIDI and BLE-MIDI control adapters. MIDI is control data; it is not a microphone/audio bridge.
3. **Native firmware / AUv3 targets:** platform adapters around the portable C DSP and shared parameter contract. Neither target inherits browser audio lifecycle code.

Moog55 / M55 Pocket is a separate project and is not part of this plan.

## 2. Source-of-truth status

The following modules are present in `main` or are added by this PR #13 branch, and are consumed by the WebPlayer through WASM and by the host-buildable firmware adapter through native C:

| Module | Current shared implementation | Important limitation |
|---|---|---|
| Scale quantization and target-note slew | `fm1_pitch.c` | F0 estimator is a separate shared module |
| YIN F0 estimator | `fm1_pitch_detector.c` | Shared first-pass port on this branch; 16 KiB static state plus per-frame difference/CMND work; hardware voice/noise listening validation and MCU CPU profiling pending |
| Voiced-confidence / octave-jump guard | `fm1_pitch.c` | Guards the shared detector output; it remains a separate stage from F0 estimation |
| Dual-head pitch shifter | `fm1_pitch_shifter.c` | Time-domain first pass; formant preservation and vocal quality are not established |
| Input gain, 70 Hz HPF, gate and compressor | `fm1_dynamics.c` | Current parameter set is intentionally compact |
| Four-band EQ | `fm1_eq.c` | Four fixed musical bands, not a fully parametric EQ |
| Split-band de-esser | `fm1_deesser.c` | Shared C/WASM/native adapter implementation on this branch; CI and hardware listening validation pending |
| Sequence timing, advance, tie/rest | `fm1_sequence.c` | FX punch markers remain metadata, not audible effect triggers |

The following remain gaps or platform-specific work:

- Output gain and final peak ceiling: WebPlayer only on `main`; an open PR proposes a shared implementation and must be reviewed before reuse.
- Feedback and saturation remain browser-only. The first-pass robot ring modulation and telephone filter are now shared on this branch; see current branch progress.
- Formant-preserving pitch processing, harmony voices, doubling, delay and reverb: not yet shared and verified.
- Browser capture, microphone permissions, monitor and recording: browser adapter; not a firmware capability.
- FM-1 hardware audio input/output, codec path, SDK/ABI, MCU budget and recovery process: unverified.

Do not create a second pitch chain or duplicate an existing shared C module. Extend the canonical core and its adapters.

## 3. Product signal flow

### Live vocal chain

Recommended low-latency default:

1. Input source adapter and channel normalization.
2. Input trim, DC cleanup / high-pass and input meter.
3. Optional gate / expander.
4. F0 analysis and voiced/unvoiced confidence.
5. Target policy: scale/key or held 27-key target.
6. Retune slew, flex and expressive modulation.
7. Pitch shifter.
8. Corrective / tonal EQ.
9. De-esser.
10. Compressor / leveler.
11. Optional character stage: saturation / exciter / formant colour.
12. Optional creative voices: doubling, harmony, octave layers or vocoder.
13. Optional time/spatial FX: delay, reverb, stereo width.
14. Output gain and final peak protection.
15. Independent monitor and record buses.

The current first-pass chain applies input dynamics before pitch analysis, then pitch shift, EQ and de-esser. The exact order of EQ, de-esser and compression may be user-selectable in a later advanced routing page. The default must remain deterministic and low-latency. A look-ahead limiter, FFT denoiser or high-quality phase-vocoder is an optional quality mode, not a default hardware assumption.

### Safety invariants

- Monitor remains OFF until explicitly enabled.
- Bypass is click-safe and does not accidentally enable monitoring.
- The record bus receives the processed signal independently of monitor state.
- Output protection remains active when optional effects are bypassed.
- Feedback and delay feedback are bounded and validated; non-finite parameters are rejected.
- Audio callbacks allocate no memory, perform no file/network I/O, acquire no blocking locks and do not call UI code.
- A missing WASM export or invalid DSP configuration fails closed; it must not silently switch to a competing JavaScript pitch chain.

## 4. Prioritized implementation sequence

### P0 — finish the shared baseline

1. Review the existing shared output-gain / peak-ceiling proposal. Reconcile it with the current `main` API before adding another implementation.
2. Add parity tests for the final output stage, including finite-value handling, ceiling behavior, bypass and reset.
3. Validate the new portable C F0 estimator against recorded voice/noise fixtures and compare its output with the former WebPlayer estimator. Keep the 2048-sample window, supported frequency range, confidence, unvoiced result and deterministic reset contract explicit.
4. Compare native C and WASM on identical synthetic and recorded-voice fixtures. Do not equate F0 parity with pitch-shift audio quality.

### P1 — professional vocal cleanup

**De-esser (first new effect module; implemented on this branch, validation pending):**

- Parameter IDs: `deesser.enabled`, `deesser.threshold`, `deesser.frequency`, `deesser.amount` (all controls use the validated 0–127 range except the boolean enable flag).
- Initial design: split-band high-frequency detector and controlled high-band attenuation, not a broadband volume dip.
- Frequency range must be clamped below Nyquist with a safe margin.
- Detector envelope uses fixed v1 attack/release smoothing (1.5 ms / 75 ms); gain reduction uses 3 ms / 90 ms smoothing. These are internal constants in v1, not exposed controls. Maximum attenuation is bounded at 12 dB.
- Tests: steady sibilant-band tone, non-sibilant low-frequency tone, mixed voice-like signal, silence, transient consonant, parameter extremes, sample-rate changes and NaN/Inf input.
- Acceptance: sibilance reduction is measurable while low-band level remains substantially unchanged; no pumping or clicks on enable/bypass.
- Firmware: same C state/configure/process functions; no heap allocation. Add only after CPU and RAM profiling on the actual target.

**Output stage:**

- Canonical IDs: `output.level`, `output.ceiling_db`, `output.limiter_enabled`.
- Keep the final peak ceiling after all effects. A hard clamp is a safety fallback, not a substitute for a properly smoothed limiter where the platform budget allows.
- Test impulses, full-scale sine, inter-sample-like peaks in oversampled reference tests, gain automation and bypass transitions.

### P2 — expressive pitch and voice character

- Formant-preserving pitch shift: evaluate a phase-vocoder or another independently designed method against the current dual-head shifter. Do not replace the current path until latency, transient, vowel and CPU comparisons pass.
- Humanize / vibrato preservation: define deterministic pitch-modulation semantics in cents and seconds, then share them across C/WASM/native adapters.
- Saturation / exciter: bounded transfer curves, DC and peak tests, controllable mix, no uncontrolled gain.
- Feedback: remains browser-only; port only after buffer memory, delay and feedback bounds are measured for the target.
- Vocoder: separate carrier and modulator interfaces. A true vocoder requires a carrier source; do not label ring modulation as a vocoder.

### P3 — multi-voice and spatial effects

- Doubling: one or more bounded delay/pitch-offset voices with independent level, detune and pan.
- Harmony: interval set constrained by key/scale; voice-leading and Note On/Off ownership must be deterministic.
- Octave stack: independent voice levels and pan, with an explicit CPU cap.
- Delay: tempo-synced or millisecond time, bounded feedback, damping/filter and wet/dry mix.
- Reverb: bounded memory footprint and stable decay; choose a low-cost algorithm for constrained firmware and a higher-quality browser/AUv3 option only when measured.
- Stereo width: mono-compatibility and phase-correlation tests; never widen by silently inverting one channel.

Each multi-voice effect must declare its maximum voice count, delay memory, per-sample cost, bypass/reset behavior and latency contribution.

### P4 — workflow and performance

- Preset import/export with schema version and validation.
- A/B snapshot and undo.
- Recording/export in the WebPlayer, independently from monitor.
- Sequence FX markers only become active when the corresponding effect trigger is implemented and tested.
- MIDI learn and bidirectional parameter feedback must use the shared parameter IDs and must not echo received MIDI back to its source.

## 5. FM-1 control and display contract

### Physical invariants

- Exactly 27 keys; every key remains musical input.
- Landscape FM-1 chassis and compact TFT feedback.
- Anthracite/dark housing, high-contrast white labels, dark controls; no mint-green accent scheme.
- Internal memory only; no SD-card dependency.
- Maximum 16 preset slots.
- Slots 1–13 are protected/reserved for the existing patch bank (including Pop Corn and Lucky Man). Slots 14–16 are the only user expansion slots. Do not silently convert the current repository's older 12+4 draft layout into the hardware contract; reconcile the preset bank and tests to this 13+3 rule before implementing writes.

### Semantic control map

| Physical control | Required semantic behavior |
|---|---|
| MASTER | Final output level; must not change input trim |
| SELECT | Move focus; press confirms the selected item |
| PRESETS | Browse the 16-slot bank; press loads only a valid slot |
| ALGORITHM | Select a real processing algorithm; unavailable algorithms are visibly disabled |
| KNOB1–KNOB4 | Context-sensitive parameters with name, value and unit on TFT |
| OCT− / OCT+ | Shift the 27-key target range in bounded octave steps |
| FX | Open effects page; controls must correspond to implemented effects |
| SEL | Selection / assignment page |
| ENV | Gate and compressor controls |
| LFO | Vibrato / modulation controls |
| EDIT | Detailed controls for the selected module |
| GLO | Input, output, key/scale, MIDI and routing |
| HOME | Return to live performance page |
| SAVE | Explicit save to slots 14–16 only; never overwrite slots 1–13 |
| ARP | Arpeggiator/harmony page; disabled until functional |
| SEQ | Sequence page; FX punches remain inactive until implemented |
| PLAY/STOP | Start/stop the engine and sequence transport |
| 27-key bed | Musical target-note / harmony input with independent Note On and Note Off |

No control may display a success state when the underlying function is not implemented. Each physical and virtual control must be tested for action, state update, TFT feedback, MIDI mapping and persistence where applicable.

## 6. Preset and parameter contract

- One versioned parameter schema is authoritative for WebPlayer, MIDI, firmware and future AUv3.
- Every parameter has a stable ID, type, unit, min/max, default, quantization, smoothing rule and serialization representation.
- Reject unknown versions, non-finite floats, out-of-range values and unknown module IDs.
- Preset load is transactional: validate a complete snapshot before replacing the active state.
- Save is explicit and atomic. Browser storage and firmware internal storage are separate adapters over the same logical snapshot.
- Firmware user writes are restricted to slots 14–16. Slots 1–13 are immutable through the user save path.
- Never store pointers, native struct padding or compiler-dependent binary layouts as the portable preset format.

## 7. Firmware architecture and target gates

The firmware adapter is not the vendor firmware. The actual FM-1 target is blocked until the exact board revision, MCU/SoC, SDK/ABI, memory map, audio I/O, sample-rate/block constraints, USB/BLE stack, display protocol, internal storage layout, bootloader and recovery route are verified.

Required layers:

1. **HAL:** clocks, GPIO, display, timers, audio codec/ADC/DAC and DMA; vendor SDK confined here.
2. **Audio engine:** fixed buffers, explicit frame/channel/sample-rate contract, bounded callback.
3. **Shared DSP:** portable C; no platform headers, heap allocation or logging in the sample loop.
4. **Parameter/control model:** validated parameter snapshots and bounded event queue.
5. **FM-1 input adapter:** 27-key Note On/Off, encoders, buttons and debouncing.
6. **TFT adapter:** render snapshots; never own DSP state.
7. **USB/BLE MIDI adapters:** separate transports, explicit capability checks, no silent failover or MIDI echo.
8. **Preset storage:** internal slots only, 13 protected + 3 user, versioned and power-loss-safe.
9. **Update/recovery:** not implemented until bootloader, signing and rollback are proven.

Important hardware boundary: the FM-1's MIDI connection does not carry microphone audio. The project must not assume that USB-MIDI or BLE-MIDI supplies a live vocal signal. A usable firmware voice processor requires a verified audio input path (on-device or a separately specified host audio bridge) and an output path. If the device has no suitable audio input, the firmware can still provide MIDI/control/display functions, but cannot truthfully claim standalone live microphone processing.

### Firmware milestones

- **F0 — fact sheet:** identify exact hardware, SDK, memory, audio I/O, key map, USB/BLE, display and recovery.
- **F1 — read-only bring-up:** controls/display diagnostics, MIDI loopback, storage read/write tests, audio loopback only if supported.
- **F2 — DSP integration:** compile shared C; run identical native/target vectors; profile worst-case CPU, RAM, latency and thermal behavior.
- **F3 — controlled voice prototype:** analysis-only first; monitor OFF by default; correction behind an explicit experimental mode; verified bypass and recovery.
- **F4 — feature expansion:** add optional effects one at a time, only within measured resource budgets.

No firmware image is flashable by virtue of the host adapter compiling. No flash, merge, license change or main-branch modification is authorized by this plan.

## 8. Required CI and acceptance gates

For every shared DSP module:

1. Strict native C11 build with warnings as errors.
2. Unit tests for configuration bounds, finite-value safety, reset, bypass and sample-rate changes.
3. ASan/UBSan where supported.
4. WASM build with a self-contained export surface.
5. Native-vs-WASM sample-vector parity.
6. Firmware-adapter tests calling the same canonical C implementation.
7. Feature-parity test and an updated parity matrix.
8. Audio fixtures for silence, speech, singing, breath, sibilants, plosives, transients, noise and clipping.
9. Measured CPU, memory and latency; hardware values remain “not measured” until target tests exist.

A feature is **specified** when its contract exists, **implemented** when code and tests exist, **shared** when WebPlayer and native adapter call the same C core, and **hardware-validated** only after testing on the exact FM-1 revision. These labels must not be conflated.
