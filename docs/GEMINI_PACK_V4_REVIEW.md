# Gemini input pack v4 — independent review

Reviewed: 2026-12-19  
Source: `fm1une_0031_pack_v4(1).zip` (including its nested v3 archive)

## Summary

The archive is useful as a design-input bundle, but it is not a drop-in update for the current FM1UNE codebase. It contains a second pitch/sequence implementation, a separate live-voice AudioWorklet/controller, two preset banks, and a lightweight validation script. The current repository already has a more developed shared C11 DSP/WASM/native-adapter architecture. The proposed duplicate modules were therefore not copied wholesale.

## Independently validated

- The in-pack `scripts/verify_fm1une_pack.py` completed successfully against the v3 folder: `JSON_BANKS_OK (2 bestanden)` and `C11_ALL_OK`.
- The supplied pitch-engine C sources compiled under `-std=c11 -O2 -Wall -Wextra -Wpedantic -Werror`; `test_pitch_engine.c` printed `ALL_TESTS_OK`.
- The separate `latest/verify_fm1une_pack.py` copy assumes a different directory layout and does not run from the ZIP's `latest/` location without adjusting its root. The copy under `fm1une_0031_pack_v3/scripts/` is the runnable verifier.
- The verifier's JSON check is shallow: it checks contract_version, non-empty preset arrays, read_only=true and presence of input.gain. It does not validate numeric ranges, units, duplicate IDs, required fields, or whether the application can consume the parameter names.

## Adopted and improved

### Voiced-confidence hysteresis and pitch-jump rejection

The useful concept from `fm1_pitch_ext.c` was the separation between voiced-entry and voiced-exit confidence thresholds, plus rejection of suspicious octave-sized F0 jumps. A canonical implementation was added to `dsp-core/src/fm1_pitch.c` and is now consumed by:
- WebPlayer AudioWorklet through the shared WASM ABI;
- the native firmware runtime adapter through the same C function.

The implementation uses 0.72 entry confidence, 0.55 exit confidence and requires three consistent high-confidence frames before accepting a jump greater than the configured 1.85 ratio. This avoids treating a single octave-tracking glitch as a new note while still permitting a stable register change. Native tests, firmware-adapter tests and native-versus-WASM reference-vector tests cover the behavior.

This is algorithm-level parity only. It does not claim that an actual FM-1 firmware image or hardware audio path has been built or tested.

## Not adopted as production code

### Duplicate pitch engine and sequence core

- `fm1_core.c/.h` duplicates the current sequence and pitch primitives, with different types and semantics. The existing sequence contract uses wider note storage and has a single canonical implementation.
- `fm1_pitch_engine.c/.h` duplicates quantization and pitch slew rather than calling the current canonical C API.
- The proposed retune slew is not behaving as its configuration suggests. With a 40 ms retune, 5 ms processing interval and a one-semitone correction, its first update returns the full target ratio (approximately 1.05947), i.e. it snaps rather than retuning over 40 ms. The current shared pitch-slew implementation remains authoritative.
- The helper that converts Hz to cents and the scale-mask bit-toggle helper may be useful later, but there is no current shared UI/API requirement for them.

### Separate live-voice controller and AudioWorklet

Not copied into the main audio path because it is a second, incompatible signal chain:
- it provides HPF, simple gate, ring-mod/telephone coloration, delay and ADT, but not the existing pitch shifter, compressor, four-band EQ or independent recording bus;
- the controller parameter shape and units differ from the current WebPlayer contract;
- the controller does not connect to the existing FM-1 pages/knob event model;
- the audio graph always connects to the destination and has no independent record path;
- it does not use the shared WASM DSP or a native firmware adapter.

The effects are useful candidates for future shared-core ports, but should be implemented once in C and then called by both targets—not added as a second Web-only engine.

### Fine-tune knob maps and instrument fields

The page-dependent KNOB1–KNOB4 idea is useful, but the supplied map is not safe to wire directly:
- HOME maps `input.gain` in dB, while the controller stores a linear gain scalar;
- preset `output.gain` values are dB, while the controller's outputGain is linear;
- several mapped fields (de-esser, character drive, MIDI channel, tuning reference, etc.) are not implemented in the supplied worklet;
- the field names do not match the current versioned WebPlayer parameter messages.

These controls should be regenerated from the canonical parameter contract when the next UI parameter pass is made.

### Preset banks X01–X08 and H01–H06

The 14 names and voicing directions are retained as design references, not installed as executable presets. The banks mix linear gain and dB values without an explicit unit schema and reference controls that the current engine does not expose. Installing them as live presets now would imply unsupported behavior and could set incorrect levels. They need a versioned schema, explicit units, range validation and a migration map before activation.

The names are preserved here as creative references only:

- Extended X01–X08: Broadcast Anchor; Intercom / Carbon; Whisper / Air; Vocal Doubler; Spectral Vocoder-Lite; Sub/Octave Bed; Phrase Looper / Echo; Microtonal Study.
- Historical H01–H06: Ribbon 1950s; LPB Formant Bank; Shortwave Beacon; Tape Cassette; Choir Pad Guard; Trap Grid Lock.

The archive does not establish that the names correspond to validated, audible implementations of those effects.

## Current repository result

- Shared pitch guard added to the canonical C11 core.
- WebPlayer calls it through the self-contained WASM module; firmware runtime adapter calls the same C function.
- The first-pass dual-head pitch shifter, input gain/high-pass/gate/compressor dynamics, four-band EQ and output gain/peak ceiling have also since been ported into the canonical C11 core and are consumed through WASM and the native firmware adapter.
- Native C, WASM and adapter tests cover guard transitions, pitch-shifter output and native-to-WASM sample parity.
- Feature-parity checks and the parity matrix now include the guard.
- YIN F0 estimation and character effects remain explicitly marked as parity gaps; this review does not relabel them firmware-equivalent.

## Next gate

Do not mark any of the archive's presets or standalone effects as supported until they have been mapped to the canonical parameter contract and implemented/tested in both WebAssembly and native C adapters. Hardware firmware remains blocked on verified FM-1 SDK/ABI, audio I/O, memory map and recovery details.
