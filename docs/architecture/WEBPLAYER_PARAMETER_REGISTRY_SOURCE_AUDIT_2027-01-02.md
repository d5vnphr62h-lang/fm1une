# FM1UNE — WebPlayer parameter and MIDI registry source audit

**Date:** 2027-01-02  
**Repository baseline:** `main` at `5234384030888fe8ec7c127a6da5972d382341a0`  
**Status:** source-derived candidate; not owner-approved or frozen  
**Purpose:** reconcile visible controls, WebPlayer state, AudioWorklet/WASM calls, portable C DSP, MIDI CCs and preset persistence before connecting the portable UI controller.

## 1. Executive findings

The existing `docs/MIDI_PROTOCOL.md` is materially stale relative to current main:

1. It describes CC 27/28 as metadata-only, although input gain is applied by the shared C dynamics core and output level is applied by the WebPlayer output path.
2. It describes CC 29 as outbound-only, although inbound CC 29 updates bypass through `setBypass()`.
3. It describes CC 30 as preset selection, but current `web-player/app.js` maps CC 30 to EQ high-pass. CC 31–33 map the remaining EQ controls and CC 34–37 map sequencer controls.
4. It describes only three scale choices and the app indeed limits MIDI to values 0–2, but the factory preset source defines a fourth local scale, MIN PENTA (index 3). The current UI paths are inconsistent: `adjustControl()` allows scale index 3, while knob drag and MIDI input cap it at 2; outbound MIDI deliberately suppresses index 3.
5. The documentation says there is no pitch shifter/completed vocal DSP. Current main has a first-pass shared C pitch shifter, input dynamics and four-band EQ called by the Worklet through WASM. This still does not establish studio-grade sound quality or FM-1 target parity.
6. Humanize and vibrato are accepted, stored, and transmitted as controls, but the active Worklet does not consume them in its DSP path. They currently have no audible processing effect.
7. Several important states are not ordinary DSP parameters: algorithm, feedback, monitor, bypass, target note, preset identity and sequence transport need separate state/command domains.

The existing CC map and parameter registry must not be treated as authoritative until these mismatches are reconciled and tested.

## 2. Source set

Reviewed on the exact main baseline:
- `web-player/app.js`: page-to-knob assignments, defaults, CC table, preset snapshot, WebWorklet messages, MIDI send/receive, UI control events.
- `web-player/worklet/fm1-media-processor.js`: parameter validation, pitch correction, dynamics/EQ/pitch-shifter calls, output/feedback/algorithm path and sequence handling.
- `web-player/fm1une-factory-presets.mjs`: scale masks/labels and factory preset values.
- `dsp-core/src/fm1_pitch.c`: pitch-slew conversion and quantization.
- `dsp-core/src/fm1_dynamics.c`: input gain, gate and compressor conversions.
- `dsp-core/src/fm1_eq.c`: EQ conversions.
- `dsp-core/src/fm1_sequence.c` and `dsp-core/include/fm1_sequence.h`: portable sequence bounds and timing.
- `dsp-core/src/fm1_wasm.c`: WASM wrappers for shared DSP.
- `docs/MIDI_PROTOCOL.md`: existing protocol proposal, compared against source.

This is source evidence only. No physical FM-1 event IDs or target control bindings were inferred.

## 3. Current WebPlayer MIDI CC mapping

The actual `CC` object in `web-player/app.js` is:

| CC | Current app key | Raw range | Current behavior | Firmware status |
|---:|---|---:|---|---|
| 20 | root | 0–11 | Inbound/outbound; root pitch class | Shared quantizer primitive; firmware parameter binding not proven |
| 21 | scale | 0–2 over MIDI | Inbound/outbound; Major, Minor, Chromatic | Shared quantizer primitive; MIN PENTA index 3 is local-only |
| 22 | retune | 0–127 | Inbound/outbound; pitch-slew response | Shared C pitch-slew primitive; firmware control binding not proven |
| 23 | flex | 0–127 | Inbound/outbound; up to 45-cent deadband | Worklet-side policy; no equivalent runtime parameter found |
| 24 | humanize | 0–127 | Inbound/outbound and stored, but no audible DSP use | Not implemented |
| 25 | vibrato | 0–127 | Inbound/outbound and stored, but no audible DSP use | Not implemented |
| 27 | inputGain | 0–127 | Inbound/outbound; shared C dynamics input trim | C dynamics primitive exists; firmware MIDI CC binding not proven |
| 28 | outputLevel | 0–127 | Inbound/outbound; WebPlayer output gain | WebPlayer-only |
| 29 | bypass | 0–1 | Inbound/outbound; toggles processing bypass | WebPlayer path; firmware binding not proven |
| 30 | eqHighpass | 0–127 | Inbound/outbound; high-pass frequency | Shared C EQ primitive |
| 31 | eqLowMid | 0–127 | Inbound/outbound; low-mid gain | Shared C EQ primitive |
| 32 | eqPresence | 0–127 | Inbound/outbound; presence gain | Shared C EQ primitive |
| 33 | eqAir | 0–127 | Inbound/outbound; high-shelf gain | Shared C EQ primitive |
| 34 | seqBpm | 0–127 | Inbound/outbound; maps to 40–240 BPM | Shared C sequence timing |
| 35 | seqSwing | 0–127 | Inbound/outbound; maps to 0–0.75 swing | Shared C sequence timing |
| 36 | seqLength | 0–127 | Inbound/outbound; maps to 1–16 visible steps | C core supports up to 32; WebPlayer UI is 1–16 |
| 37 | seqLoop | 0–127 | Inbound/outbound; values >=64 mean loop on | Shared C sequence loop flag |

CC 26 is not in the current app CC object. It remains a proposal only. The previous documentation's CC 30 preset assignment conflicts with the actual current app mapping and must be removed from the current-implementation table.

The WebPlayer accepts MIDI only on channel 1 (zero-based channel 0). The main-branch port-selection behavior remains first-output/all-input; the native iOS host and source-aware router are still in Draft PR candidates.

### 3.1 MIDI scale edge case

The factory preset module defines four scales:
- 0 Major, mask `0xAB5`;
- 1 Minor, mask `0x5AD`;
- 2 Chromatic, mask `0xFFF`;
- 3 Minor Pentatonic, mask `0x4A9`.

However:
- `sendCc('scale', value)` suppresses values above 2;
- inbound CC 21 clamps to 2;
- knob-drag handling caps scale at 2;
- `adjustControl()` currently allows scale up to 3.

Thus Minor Pentatonic is a local preset/UI capability, not a MIDI CC capability. The inconsistent UI paths need a single explicit policy.

## 4. Source-derived raw control semantics

These are the current code conversions, not proposed physical FM-1 knob calibrations.

| Parameter | Raw range/default | Conversion or effect | Current owner |
|---|---|---|---|
| root | 0–11 / 0 | MIDI pitch class | WebPlayer state + shared C quantizer |
| scale | 0–3 local / 0 | 12-bit scale mask; MIDI restricts to 0–2 | WebPlayer state + shared C quantizer |
| retune | 0–127 / 24 | `tau = 0.002 + (raw/127)^2 × 0.248` seconds in C pitch slew (2–250 ms) | Shared C pitch-slew |
| flex | 0–127 / 48 | Worklet deadband = raw × 45/127 cents | Worklet JS policy |
| humanize | 0–127 / 12 | Stored/transmitted; no active DSP use found | Not implemented |
| vibrato | 0–127 / 0 | Stored/transmitted; no active DSP use found | Not implemented |
| inputGain | 0–127 / 96 | Linear multiplier raw/127 | Shared C dynamics |
| outputLevel | 0–127 / 100 | WebPlayer output multiplier raw/127 | WebPlayer only |
| gateThreshold | 0–127 / 24 | `-60 + raw × 42/127` dB, then dB-to-linear threshold | Shared C dynamics |
| compThreshold | 0–127 / 76 | `-36 + raw × 30/127` dB | Shared C dynamics |
| compRatio | 0–127 / 24 | `1 + raw × 7/127` (1:1 to 8:1) | Shared C dynamics |
| compMakeup | 0–127 / 0 | `raw × 12/127` dB | Shared C dynamics |
| eqHighpass | 0–127 / 24 | `55 + raw × 125/127` Hz | Shared C EQ |
| eqLowMid | 0–127 / 64 | `(raw − 64) × 6/63` dB | Shared C EQ |
| eqPresence | 0–127 / 64 | `(raw − 64) × 6/63` dB | Shared C EQ |
| eqAir | 0–127 / 0 | `raw × 8/127` dB | Shared C EQ |
| seqBpm | 0–127 / 50 | `40 + raw × 200/127` BPM | Shared C sequence timing |
| seqSwing | 0–127 / 14 | `raw × 0.75/127` | Shared C sequence timing |
| seqLength | 0–127 / 127 | `1 + round(raw × 15/127)` steps (1–16) | WebPlayer UI limit |
| seqLoop | 0–127 / 127 | Boolean: raw >=64 | Shared C sequence loop flag |

The shared C dynamics function applies input trim even when its gate/compressor processing is disabled. Consequently the WebPlayer's bypass is not a mathematically transparent unity bypass: input trim and output gain remain in the path, while pitch correction, gate/compression, EQ, feedback and character saturation are bypassed. The final output ceiling remains active.

## 5. Separate state and command domains

Do not model these as ordinary continuous DSP parameters:

| State/command | Meaning | Persistence / ownership |
|---|---|---|
| algorithm | 0 Clean Voice, 1 Robot Ring Mod, 2 Telephone | WebPlayer JS character processing; included in browser user preset |
| feedbackEnabled | WebPlayer feedback delay path toggle | Browser user preset; not firmware DSP parity |
| monitorEnabled | speaker/monitor output gate | Browser runtime state; not persisted in user preset |
| bypass | processing bypass state | WebPlayer runtime state; not included in user preset snapshot |
| activeTargetMidi | active absolute MIDI target note, from 27-key UI or MIDI Note On/Off | Runtime note ownership, not preset metadata |
| octaveShift | UI keyboard octave offset | UI state; no current CC map |
| preset identity | factory/user slot selection and name | Factory data in source; user slots in browser localStorage |
| sequence transport | start/stop and current step | Runtime command/state, not a continuous parameter |
| sequence step content | note, tie, retune_ms, fx_punch | Current WebPlayer default step array; FX punch markers are metadata, not implemented effects |

## 6. Persistence boundary

- Factory presets are compiled into `web-player/fm1une-factory-presets.mjs`.
- Browser user presets are stored under `fm1une.userPresets.v1` in localStorage.
- The user preset snapshot includes root, scale, retune, flex, humanize, vibrato, input/output gain, gate/compressor, EQ, feedbackEnabled and algorithm.
- Sequence BPM, swing, length, loop, sequence step content, bypass, monitor state, target note and octave shift are not in the current user preset snapshot.
- No FM-1 internal-memory persistence implementation is established by these browser mechanisms.

## 7. Recommended registry shape

Keep one machine-readable registry with explicit ownership and provenance, but separate:
1. DSP parameters;
2. UI-local/host-only parameters;
3. MIDI mappings;
4. preset metadata;
5. transport commands;
6. telemetry and capability flags.

Each parameter should carry a stable symbolic ID, schema version, raw type/range/default, physical unit or explicit normalized unit, exact conversion, owning implementation layer, WebPlayer availability, firmware-runtime availability, MIDI mapping (if any), persistence scope, safe update boundary, source references and test references.

Do not assign physical FM-1 event IDs, MIDI source/port identities, firmware storage addresses or target persistence behavior from browser source.

## 8. Required next validation

1. Correct `docs/MIDI_PROTOCOL.md` to match the current app's CC 20–25 and 27–37 mappings and clearly separate proposal-only CC 26.
2. Add a source-consistency test that parses the app's CC object and verifies that the registry's CC values, parameter IDs and uniqueness agree.
3. Add conversion tests for the raw-to-physical-unit formulas, including boundary values.
4. Resolve the scale-index-3 UI inconsistency: local-only or add an explicitly approved MIDI mapping; do not silently send an undocumented value.
5. Mark humanize and vibrato as not implemented in the UI/roadmap or implement/test their audible DSP before claiming them.
6. Connect the portable UI controller only after the registry is owner-reviewed.
7. Add a firmware registry adapter only when the target's actual UI and MIDI event identities are known.

No product DSP, MIDI mapping, preset, firmware or physical control behavior was changed by this audit.
