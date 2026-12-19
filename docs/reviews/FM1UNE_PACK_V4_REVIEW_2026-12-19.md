# FM1UNE pack v4 — technical import review

**Source:** user-provided `fm1une_0031_pack_v4.zip`  
**SHA-256:** `72e9633ef566ce9cd8a2c8d697390e8b4bc9567aecc1e993aedb31610ab93859`  
**Target repository:** `d5vnphr62h-lang/fm1une`  
**Review date:** 2026-12-19  
**Disposition:** selective integration recommended; do not copy the bundle wholesale.

## 1. Archive structure and validation

The outer archive contains:
- A complete nested `fm1une_0031_pack_v3.zip`.
- An unpacked `fm1une_0031_pack_v3/` directory.
- A partial `fm1une_0031_pack/` directory.
- A `latest/` directory containing only the two JSON banks and a verifier copy.

The two `latest/` JSON files are byte-identical to the copies inside the nested v3 package:
- Extended bank X01–X08: SHA-256 `a00c32df0adbbca5e9d2e321de93f5d37fc15a94836a04eb71dfe31c91fd0e39`.
- Historical bank H01–H06: SHA-256 `19ac76f50b9ef51040d05495772e530be38799cac2e7b683d7bae45c19c13d11`.

Validation performed against the nested package:
- `python3 scripts/verify_fm1une_pack.py` → `JSON_BANKS_OK (2 bestanden)`, `C11_ALL_OK`.
- The verifier compiles the supplied C files with C11, `-Wall -Wextra -Werror`, and runs its small guard/helper test.

Packaging defect:
- Running `latest/verify_fm1une_pack.py` from the outer archive fails with `AssertionError: Geen preset-JSON gevonden`. Its `ROOT = parent.parent` assumes `schemas/` and `dsp-core/` are at the archive root, but the outer archive puts them under `fm1une_0031_pack_v3/`. Keep the working verifier in the nested package or relocate it with corrected paths; do not ship the current `latest/` copy as a standalone verifier.

The partial `fm1une_0031_pack/` directory omits the live-voice controller, instrument-field sanitizer and AudioWorklet that are present in the nested v3 package. Treat the nested archive as the authoritative source set, not the partial directory.

## 2. What the package adds

### Preset banks
- `fm1une-presets-extended-X01-X08.json`: eight read-only extended starter presets.
- `fm1une-presets-historical-H01-H06.json`: six read-only historical voice-profile presets.
- Both use `schema_version: 1.0.0`, `contract_version: 1`, stable slot IDs and dotted parameter IDs.

These are useful as inert preset data, but they are not yet wired to the existing WebPlayer. The current app uses its own compact state fields and a 12-factory/4-user preset arrangement. Do not silently add 14 presets to the active selector without a bank-selection and parameter-adapter design.

### Portable C additions
- `fm1_core.c/.h`: sequence sanitization, pitch-class quantization and ratio slew helpers.
- `fm1_pitch_engine.c/.h`: F0/confidence-to-target-note and correction-ratio controller with retune/flex/humanize/vibrato parameters.
- `fm1_pitch_ext.c/.h`: voiced-state guard, pitch-class mask helper and Hz-to-cents helper.
- `test_pitch_engine.c`: a small C test for one upward quantization case, confidence gating and non-finite inputs.

The existing repository already has `dsp-core/src/fm1_pitch.c` and `dsp-core/include/fm1_pitch.h`. The package therefore introduces overlapping pitch primitives rather than a clean, directly additive core.

### Live voice processing
- `live-voice-controller.js` creates and owns a separate AudioContext, microphone stream and worklet node.
- `fm1-live-voice-processor.js` is a mono-input/stereo-output processor with high-pass filtering, gate/envelope behavior, delay/echo ducking, ADT stereo spread, robot/telephone character and bounded monitor output.
- `finetune-controls.js` supplies page-specific KNOB1–4 mappings.
- `instrument-fields.js` sanitizes a small set of new dotted parameter fields.

These files are a second audio/controller path. The current repository already has `web-player/app.js`, `web-player/worklet/fm1-media-processor.js`, a YIN-style F0 estimator, a gated monitor bus, a separate record bus, MIDI handling and the existing FM-1 UI. The package controller is not a drop-in replacement and does not connect its pitch-ratio engine to its voice worklet.

## 3. Correctness and contract issues to resolve before importing

1. **Quantization only searches upward.** `fm1_core.c:fm1_quantize_pc` checks `midi_note + offset` for offsets 0–11. It never searches downward for the nearest enabled scale note. A detected note just above a scale tone can therefore be pushed upward by much more than the nearest-note correction. The existing `fm1_pitch.c:fm1_quantize_pitch_class` searches down and up by distance and prefers the lower note on an exact tie. The new engine should reuse or match that behavior, with regression cases above and below scale tones.
2. **Empty-scale semantics conflict.** The current repository's `fm1_quantize_pitch_class` passes the input through for a zero mask. The package's `fm1_quantize_pc` treats zero as chromatic, while `fm1_mask_set_pc` forces the mask to C major's single root bit when the last note is removed. Choose one documented contract before merging.
3. **Ratio control is not pitch shifting.** `fm1_pitch_step_ratio` calculates a target/source ratio. No sample-rate conversion, phase-vocoder, PSOLA, granular or other pitch-shifting stage applies that ratio to audio. The existing AudioWorklet explicitly reports F0 and target pitch but does not pitch-shift. The package voice worklet also does not consume `Fm1PitchState`. Do not describe this pack as a completed pitch-correcting audio engine.
4. **Preset scope labels overstate current implementation.** Several `shared_c11` presets contain input gain, gate, EQ, compressor, de-esser, character drive and FX fields, but the supplied C core only implements sequence sanitization and pitch helper logic. Those parameter fields are data, not implemented C DSP. `web_host` is also not a guarantee that the current browser app understands those IDs.
5. **Preset names imply unavailable modules.** Examples include Vocal Doubler, Spectral Vocoder-Lite, Sub/Octave Bed, Phrase Looper and Formant Bank. The supplied live processor does not implement a pitch shifter, formant shifter, vocoder, phrase looper or doubled voice engine. Keep these as concepts/metadata until the corresponding signal path exists.
6. **Parallel audio lifecycle.** Importing `live-voice-controller.js` as-is would create a second AudioContext/microphone/worklet lifecycle alongside the current app. Merge individual DSP stages into the existing worklet incrementally; preserve F0 analysis, record-bus routing, explicit monitor gating, MIDI and current UI state.
7. **Verifier coverage is shallow.** It checks JSON presence, `contract_version`, `read_only`, `input.gain`, and a small C helper test. It does not validate every parameter ID/range, duplicate slot IDs, `profile_scope`, or that preset features map to implemented DSP.

## 4. Recommended integration order

1. Import X01–X08 and H01–H06 as read-only schema data only after adding repository-native schema tests for unique IDs, required metadata, parameter allowlists/ranges and unsupported-feature flags.
2. Port the F0-to-ratio controller as a separately tested C module only after fixing nearest-note and empty-mask semantics and adding upward/downward/tie/low-confidence/octave-jump tests. Reuse the repository's existing quantizer contract rather than maintaining two competing definitions.
3. Merge the useful live-voice DSP stages into the existing `fm1-media-processor.js` one stage at a time: high-pass, gate, envelope follower, ducked delay, stereo/ADT. Add deterministic AudioWorklet fixtures for every stage and preserve the separate monitor and record buses.
4. Add page/knob mappings only after the new dotted parameter IDs are normalized against `docs/VOICE_ENGINE_SPEC.md` and the current `app.js` state model.
5. Keep pitch correction marked **in development** until a real pitch shifter is present in both monitor and record paths and passes audio-frequency, latency, transient, vibrato and unvoiced-consonant tests.

## 5. Import decision

- **Safe to retain as source material:** both JSON banks, C guard/controller experiments, controller and worklet prototypes, and their test script.
- **Not safe to merge wholesale:** duplicate `fm1_core` pitch semantics, separate audio lifecycle, unverified parameter contract and preset labels that imply unavailable DSP.
- **No firmware flashing or AUv3/GarageBand capability is established by this package.** Its README correctly keeps those boundaries separate.

This branch contains this review only. No production files or preset banks have been copied into the default branch.


## 6. Additional source-level defects and independent checks

The nested package was also checked directly, beyond its own verifier:

- `node --check` passed for all four supplied JavaScript files.
- `test_pitch_engine.c` was compiled separately with C11, `-O2 -Wall -Wextra -Werror`, and executed; it printed `ALL_TESTS_OK`.
- This direct test is still narrow and does not catch the following state/contract defects.

### Pitch controller state defects

1. **Slew results are not retained on two return paths.** In `dsp-core/fm1_pitch_engine.c:28-31`, the low-confidence path returns `fm1_slew_ratio(st->current_ratio, 1.0f, ...)` without assigning it back to `st->current_ratio`. The flex/deadband path at lines 39–40 does the same. The returned block value may move toward unity, but the next block starts from the old state; the intended slew is therefore not accumulated and can jump or remain stuck.
2. **Humanize hold time crosses note changes.** `hold_frames` is reset on low confidence but not when `last_target_note` changes. A new note can inherit the previous note's accumulated hold time and receive an unexpectedly slower retune.
3. **Quantization policy is not nearest-note.** `fm1_core.c:25-34` only searches `midi_note + offset`, never the lower direction. It can select a more distant higher scale note even when a lower allowed note is closer.
4. **Empty-scale behavior is inconsistent.** `fm1_core.c:27` treats a zero mask as chromatic; `fm1_pitch_ext.c:14-20` prevents an empty mask by silently restoring C; the current FM1UNE `fm1_pitch.c` contract treats an empty mask as passthrough. These are three incompatible semantics.

### Live voice controller and knob-map defects

1. **No AudioContext resume.** `web-player/live-voice-controller.js:29-40` creates the context and loads the worklet but never calls `audioCtx.resume()`. This is not a complete iOS gesture-unlock path.
2. **Permission failure leaks resources.** `getUserMedia()` at lines 50–57 has no catch/cleanup path. If permission is denied or the requested device is unavailable, the already-created AudioContext and worklet node are left open until a later explicit stop.
3. **Knob IDs do not match controller state.** `finetune-controls.js:6-35` writes dotted keys, while `live-voice-controller.js:105-124` sends camelCase fields. Examples:
   - `input.gain` is written, but `sync()` reads `inputGain` (and the knob is in dB while the worklet expects a linear gain).
   - `input.gate.threshold_db` is written, but `sync()` reads `gateDb`.
   - `lfo.vibrato_depth/rate_hz` are written, but `sync()` reads `vibratoDepth/vibratoRateHz`.
   - `output.gain` is written, but `sync()` reads `outputGain` (again dB vs linear gain).
4. **Mapped controls are not consumed.** Pitch retune/flex/humanize, compressor ratio, de-esser, root/scale/tuning reference/MIDI channel and sequencer BPM/swing/length are written to state by the maps but are not included in the live controller's worklet message. The pitch-ratio C engine is not imported or connected to this worklet.
5. **Robot mode is not pitch correction.** The supplied worklet's robot mode is ring modulation. It does not apply the C engine's returned correction ratio to the audio samples.

These defects mean the supplied controller, maps and pitch engine should remain a prototype until their contracts are unified and behavioral tests are added. Syntax success and the small C test do not validate their end-to-end behavior.


### Source naming / project boundary

The package README title is `FM1UNE / M55 Pocket Media WebPlayer — Pack v3`. The user has explicitly assigned this archive to FM1UNE. Keep the import in the FM1UNE repository and normalize the title/metadata to FM1UNE on the next package revision; the M55 wording in the source README is not evidence that these files belong in the separate M55 Pocket synthesizer repository.
