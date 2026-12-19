# FM1UNE feature parity matrix

Last reviewed: 2026-12-19  
Rule: a feature is not called shared/complete until the same portable implementation is used by the WebPlayer and the firmware adapter, with native and WebAssembly tests.

| Feature | WebPlayer | Firmware adapter | Canonical implementation | Status |
|---|---|---|---|---|
| Scale/key MIDI quantization | WebAssembly export | Native C adapter | `dsp-core/src/fm1_pitch.c` | Shared and tested |
| Absolute target-note pitch slew / retune | WebAssembly export | Native C adapter | `dsp-core/src/fm1_pitch.c` | Shared and tested |
| Voiced-confidence hysteresis and octave-jump guard | WebAssembly export in AudioWorklet | Native firmware runtime adapter | `dsp-core/src/fm1_pitch.c` | Shared and tested; enter/exit hysteresis plus three-frame jump confirmation |
| Sequence BPM/swing step timing | AudioWorklet calls WASM export | Native C runtime | `dsp-core/src/fm1_sequence.c` | Shared and tested |
| Sequence advance / loop handling | AudioWorklet calls WASM export | Native C runtime | `dsp-core/src/fm1_sequence.c` | Shared and tested |
| Sequence tie/rest semantics | AudioWorklet calls WASM resolver | Native firmware adapter calls C resolver | `dsp-core/src/fm1_sequence.c` | Shared and tested; FX markers remain metadata |
| YIN F0 estimation / candidate selection | AudioWorklet feeds and reads WASM detector | Native firmware runtime adapter | `dsp-core/src/fm1_pitch_detector.c` | Shared first-pass YIN-style estimator; 2048-sample frame, 65–1000 Hz range, stride-4 difference function; native/WASM tests passed in CI run #124, recorded-voice validation pending |
| Dual-head time-domain pitch shifter | AudioWorklet calls WASM export | Native firmware runtime adapter | `dsp-core/src/fm1_pitch_shifter.c` | Shared and tested; fixed 4096-float buffer (16 KiB), 8–88 kHz sample-rate and 0.25–4.0 pitch-ratio support |
| Input gain, 70 Hz high-pass, gate/expander and compressor | AudioWorklet calls WASM dynamics API | Native firmware runtime adapter | `dsp-core/src/fm1_dynamics.c` | Shared and tested; raw 0–127 parameter mapping is canonical |
| Output gain and hard peak ceiling | JavaScript AudioWorklet | Not implemented | Web-only legacy implementation | Not at parity; current ceiling is a hard clamp |
| Four-band EQ | AudioWorklet calls WASM EQ API | Native firmware runtime adapter | `dsp-core/src/fm1_eq.c` | Shared and tested: high-pass, low-mid, presence and air shelf; four biquad sections with canonical 0–127 mapping |
| Split-band de-esser | AudioWorklet calls WASM de-esser API | Native firmware runtime adapter | `dsp-core/src/fm1_deesser.c` | Shared implementation and native/WASM parity tests passed in CI runs #124 and #345. Independent high-band detector, 2.5–6 kHz split (Nyquist-clamped), 0–12 dB bounded attenuation; default OFF pending listening tests |
| Robot ring modulation / telephone filter | AudioWorklet calls WASM character API | Native firmware runtime adapter | `dsp-core/src/fm1_character.c` | Shared first-pass character modes; native/WASM parity tests passed in CI runs #140 and #345; listening validation pending |
| Feedback / saturation effects | JavaScript AudioWorklet | Not implemented | Web-only legacy implementation | Not at parity |
| Microphone/file capture, monitor and recording | Browser adapter | Hardware audio path unverified | Platform adapters | Platform-specific; firmware blocked on hardware facts |
| 27-key visual control surface | Browser UI | Physical 27-key map not verified | UI/HAL adapters | Visual constraint retained; physical map unverified |
| Firmware build / flashing | Not applicable | No verified vendor target | Hardware SDK required | Not buildable/flashable |

## Verified in this branch

- Strict native C11 build with `-Wall -Wextra -Wpedantic -Werror`.
- Native unit tests for YIN F0 estimation, pitch quantization, absolute-note pitch slew, voiced-confidence hysteresis/octave-jump rejection, fixed-memory pitch shifting, input dynamics (HPF/gate/compressor), four-band EQ response, split-band de-esser response, robot/telephone character behavior, sequence sanitization/timing/advance/tie/rest resolution, WASM ABI wrappers and firmware runtime adapter.
- Emscripten build of a self-contained WebAssembly module from the same C sources.
- Node WebAssembly parity tests compare quantization, pitch ratio, pitch guard transitions, pitch-shifter, dynamics and EQ output samples, sequence timing/advance and tie/rest resolution directly against a native C reference-vector executable.
- AudioWorklet startup fails closed if the shared WASM module or required exports are missing.
- WebPlayer uses the shared WASM functions for scale quantization, pitch-ratio retune, voiced-confidence hysteresis/octave-jump guard, dual-head pitch shifting, input dynamics, four-band EQ, split-band de-esser, YIN F0 estimator, robot/telephone character modes and sequence timing/advance.
- `web-player/tests/feature-parity.test.mjs` verifies that every row labelled shared has canonical C, WASM and firmware-adapter call sites.

## Required migration order

1. Port output trim, peak ceiling and the existing robot/telephone/feedback effects where they are appropriate for the device budget.
2. Add recorded-voice/noise/transient fixtures and compare native C, WASM and hardware output.
3. Only then assess whether the exact FM-1 hardware can run the complete profile; measure CPU, RAM, latency and thermal behavior.

## Acceptance rule for future work

Every new feature must include:
- one portable implementation in `dsp-core/`;
- a WebAssembly adapter used by the WebPlayer;
- a native adapter used by firmware;
- deterministic native and WASM tests using the same vectors;
- explicit hardware validation status where hardware behavior is involved.

A feature may be labelled "Web-only" during migration, but it must never be described as firmware-equivalent until the matrix and tests prove it.
