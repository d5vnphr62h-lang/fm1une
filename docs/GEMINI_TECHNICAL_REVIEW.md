# Gemini ZIP v2 — technical review and adoption record

Review date: 2026-12-19  
Source: `fm1une_chat_export_v2.zip`  
Target repository: `d5vnphr62h-lang/fm1une`

## Decision

The ZIP is treated as a proposal and reference snapshot, not as a replacement for the current WebPlayer. The current repository already contains a more developed live-audio chain, pitch analysis/correction, monitor/record routing, EQ, dynamics, and an existing portable pitch core. Replacing those files with the ZIP snapshot would regress functionality.

## Adopted, with changes

### Portable sequence contract

The sequence concept is useful: 1–32 steps, MIDI notes with `-1` as rest, tie, per-step retune time, per-step FX marker, BPM, swing, and loop mode.

Adopted in this branch:
- `schemas/fm1une-sequence.schema.json`
- `schemas/fm1une-sequence-P01.json`
- `dsp-core/include/fm1_sequence.h`
- `dsp-core/src/fm1_sequence.c`
- `dsp-core/tests/test_fm1_sequence.c`

The C implementation was rewritten to meet this repository's strict C11 compiler flags. It uses `int16_t` for note values so the invalid upper-bound check is meaningful, sanitizes non-finite timing values, calculates swung 16th-note durations, and provides deterministic next-step handling.

The C FX enum values correspond to the schema strings in this order:
`none`, `delay_throw`, `oct_down`, `oct_up`, `telephone`, `robot`.

## Reviewed but not adopted

### Full WebPlayer HTML/CSS/JS snapshot

Not copied over the current app. It is a separate, simplified UI and audio implementation. The current branch already has a more capable FM-1 UI and DSP path. Importing the snapshot wholesale would overwrite working controls and signal processing.

### Snapshot AudioWorklet sequencer

Not treated as a functioning pitch sequencer yet. The code advances steps and posts `seq:state`, but the active sequence note is not connected to the pitch-correction target in the audio processing path. FX punch values are reported as state but do not trigger corresponding DSP effects. Therefore the sequencer transport is currently telemetry/state handling, not audible sequence playback.

### MIDI router

Syntax checks pass, but the app snapshot supplies no `onCc` callback when constructing the router, so the declared CC map is not connected to parameter updates in that app. Port routing and echo suppression also need hardware/device testing before adoption.

### Preset schema and factory bank

Not imported into the live preset system. Their parameter names and units differ from the current WebPlayer state model. The bank also marks `pitch_shift_implemented` false throughout, which is not an accurate description of the current WebPlayer's first-pass pitch-shifting implementation. A deliberate mapping/migration layer and capability semantics are required before these become authoritative presets.

### FM-1 visual dimensions and controls

The snapshot describes a 1200×675 chassis, 240×240 TFT and 27 keys. The HTML does create 16 white-key and 11 black-key slots, but these dimensions are design assumptions in the supplied material, not hardware measurements validated by this review. The visual shell is not copied over the existing interface.

## Independent checks

Performed against the ZIP contents:
- `node --check` passed for `app.js`, `midi-router.js`, `validators.js`, and the snapshot AudioWorklet.
- Both JSON example files parse.
- The supplied `dsp-core/fm1_core.c` fails this repository's strict `-Werror` compile because `note` is `int8_t` and `note > 127` is always false.
- The README lists a `dsp-core/Makefile`, but that file is absent from the ZIP.
- The supplied sequence example validates against the supplied sequence schema.

Performed for the adopted implementation:
- C11 compilation with `-Wall -Wextra -Wpedantic -Werror`.
- Unit tests for invalid values, non-finite BPM, swing clamping, note/rest sanitization, tie handling, FX marker sanitization, retune bounds, swing timing, loop wrap, and non-loop termination.
- JSON Schema validation of `P01` against the sequence schema.

## Remaining integration work

The sequence contract and portable timing helpers are now in the repository, but the browser AudioWorklet does not yet consume this C module. The next integration step must connect sequence note events to the existing pitch target without bypassing the current F0 confidence gate, flex/deadband, retune smoothing, or monitor/record bus parity. FX markers should remain metadata until their audible DSP actions are implemented and tested.

No firmware flashing or physical FM-1 hardware validation is claimed by this review.

## Subsequent shared-core implementation

The review above records the ZIP snapshot as supplied and is intentionally not rewritten to imply that Gemini's original AudioWorklet was correct. After that review, this branch independently implemented:
- the portable C11 absolute MIDI quantizer and absolute-note pitch-slew helper;
- the self-contained WebAssembly ABI built from the same C sources used by native tests;
- a native firmware adapter using those same pitch and sequence primitives;
- WebPlayer AudioWorklet sequence transport using the shared WASM step-timing and next-index functions;
- tie/rest semantics in both browser and native adapters.

The WebPlayer now fails closed if the shared WASM module or required exports are missing. FX punch markers remain metadata only. The WebPlayer's YIN detector and character effects remain browser-only and are listed as parity gaps in `docs/FEATURE_PARITY.md`. Output gain and the hard peak ceiling have since been ported into the shared C core. Input gain, high-pass, gate, compressor and four-band EQ have since been ported into the shared C core. The dual-head time-domain pitch shifter has since been ported into `dsp-core/src/fm1_pitch_shifter.c` and is now called by both the WASM WebPlayer adapter and native firmware adapter. This subsequent work does not retroactively validate the ZIP's original sequencer or MIDI-router implementation.
