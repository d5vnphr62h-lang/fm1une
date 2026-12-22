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
| YIN F0 estimation / candidate selection | JavaScript AudioWorklet | Not implemented | Web-only legacy implementation | Not at parity; shared guard only validates its output |
| Dual-head time-domain pitch shifter | AudioWorklet calls WASM export | Native firmware runtime adapter | `dsp-core/src/fm1_pitch_shifter.c` | Shared and tested; fixed 4096-float buffer (16 KiB), 8–88 kHz sample-rate and 0.25–4.0 pitch-ratio support |
| Input gain, 70 Hz high-pass, gate/expander and compressor | AudioWorklet calls WASM dynamics API | Native firmware runtime adapter | `dsp-core/src/fm1_dynamics.c` | Shared and tested; raw 0–127 parameter mapping is canonical |
| Output trim and hard peak ceiling | AudioWorklet calls WASM output ABI | Native firmware runtime adapter | `dsp-core/src/fm1_output.c` | Shared and tested; 0–127 linear trim followed by -1 dBFS hard clamp, not a true-peak limiter |
| Four-band EQ | AudioWorklet calls WASM EQ API | Native firmware runtime adapter | `dsp-core/src/fm1_eq.c` | Shared and tested: high-pass, low-mid, presence and air shelf; four biquad sections with canonical 0–127 mapping |
| Robot / telephone / feedback effects | AudioWorklet calls WASM effects API | Native firmware runtime adapter with caller-owned delay memory | `dsp-core/src/fm1_effects.c` | Shared and tested; 42 Hz ring modulation, 280 Hz high-pass / 3.4 kHz low-pass telephone shaping, 280 ms feedback delay and matching saturation |
| Microphone/file capture, monitor and recording | Browser adapter | Hardware audio path unverified | Platform adapters | Platform-specific; firmware blocked on hardware facts |
| 27-key visual control surface | Browser UI | Physical 27-key map not verified | UI/HAL adapters | Visual constraint retained; physical map unverified |
| Firmware build / flashing | Not applicable | No verified vendor target | Hardware SDK required | Not buildable/flashable |

## Verified in this branch

- Strict native C11 build with `-Wall -Wextra -Wpedantic -Werror`.
- Native unit tests for pitch quantization, absolute-note pitch slew, voiced-confidence hysteresis/octave-jump rejection, fixed-memory pitch shifting, input dynamics (HPF/gate/compressor), four-band EQ response, sequence sanitization/timing/advance/tie/rest resolution, WASM ABI wrappers and firmware runtime adapter.
- Emscripten build of a self-contained WebAssembly module from the same C sources.
- Node WebAssembly parity tests compare quantization, pitch ratio, pitch guard transitions, pitch-shifter, dynamics and EQ output samples, sequence timing/advance and tie/rest resolution directly against a native C reference-vector executable.
- AudioWorklet startup fails closed if the shared WASM module or required exports are missing.
- WebPlayer uses the shared WASM functions for scale quantization, pitch-ratio retune, voiced-confidence hysteresis/octave-jump guard, dual-head pitch shifting, input dynamics, four-band EQ, output trim, robot/telephone character and feedback effects, and sequence timing/advance.
- Output trim and the existing -1 dBFS hard ceiling use the same portable C functions in WebAssembly and the native firmware adapter. Robot, telephone and feedback processing now use the same C implementation in both adapters; the native firmware caller supplies the 280 ms delay workspace.
- Robot/telephone/feedback native unit tests cover deterministic ring modulation, telephone filter response, the exact 280 ms feedback delay, bypass semantics and non-finite input; native C reference vectors are compared against WebAssembly.
- `web-player/tests/feature-parity.test.mjs` verifies that every row labelled shared has canonical C, WASM and firmware-adapter call sites.

## Required migration order

1. Profile the shared robot/telephone/feedback effects against the actual FM-1 CPU, RAM and audio budget; the firmware adapter requires caller-owned delay memory (at 48 kHz: 13,440 floats / 53,760 bytes).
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
