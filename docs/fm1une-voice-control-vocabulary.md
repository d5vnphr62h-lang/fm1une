# FM1UNE Voice Controls — naming and scope

This vocabulary is project-owned. It describes DSP behavior and FM-1 control semantics without reproducing another vendor's branded labels, proprietary abbreviations, screen layout, or marketing copy.

## Control vocabulary

| FM-1 surface | FM1UNE label | Parameter |
|---|---|---|
| ALGORITHM | Smooth / Edge | `pitch.profile` |
| GLO · KNOB1 | Source Range | `pitch.source_range` |
| GLO · KNOB2 | Pitch Tracking | `pitch.tracking` |
| GLO · KNOB3 | Detune | `pitch.detune_cents` |
| GLO · KNOB4 | Octave Link | `pitch.octave_link` |
| OCT− / OCT+ | Transpose | `voice.transpose_st` |
| FORM · KNOB1 | Transpose | `voice.transpose_st` |
| FORM · KNOB2 | Formant Shift | `voice.formant_shift_st` |
| FORM · KNOB3 | Vocal Tract | `voice.tract_length_pct` |
| FORM · KNOB4 | Tone Link | `voice.tone_link` |
| VIBE · KNOB1 | Vibrato Depth | `vibrato.depth_st` |
| VIBE · KNOB2 | Vibrato Delay | `vibrato.onset_delay_ms` |
| VIBE · KNOB3 | Vibrato Attack | `vibrato.onset_rate_ms` |
| VIBE · KNOB4 | Keep Natural | `vibrato.keep_natural` |
| NOTES · KNOB1 | Bypass Mask | `pitch.bypass_mask` |
| NOTES · KNOB2 | MIDI Target | `pitch.midi_target` |
| HARM · KNOB1 | Harmony Voices | `harmony.active_voices` |
| HARM · KNOB2–4 | Voice Interval / Level / Pan | `harmony.voices[0..3]` |

## Engineering semantics

- **Smooth** leaves the user-set correction speed and pitch window in control.
- **Edge** selects the fast, narrow correction profile: zero pitch window and immediate retune. It is an FM1UNE profile, not an emulation claim.
- **Source Range** bounds the F0 search window; **Pitch Tracking** controls the confidence threshold.
- **Detune** is a reference-pitch offset and remains active in either profile.
- **Octave Link** applies the 12 pitch-class bypass mask across octaves. The C11 configuration also supports a separate 128-note mask when octave linking is disabled.
- **MIDI Target** allows incoming MIDI notes to become pitch targets. MIDI IN and MIDI OUT are selected independently; port changes trigger note-release/resynchronization behavior.
- **Formant Shift**, **Vocal Tract**, vibrato shaping, and the four-bus harmony graph currently have host-side parameter/planning contracts. They are not represented as audible DSP until their processing paths are implemented and tested.
- **Live / Low / Quality** are latency profile labels. Their target frame sizes are planning hints, not measured latency guarantees.

## Naming guardrails

1. Prefer established DSP terms when they are genuinely descriptive: detune, transpose, formant, latency, tracking, MIDI, bypass, interval, level, pan.
2. Use FM1UNE-owned compound labels for controls and pages: Smooth/Edge, Source Range, Octave Link, Tone Link, Vocal Tract, Harmony Stack.
3. Do not copy vendor-specific acronyms, feature labels, distinctive interface composition, or product-specific explanatory text.
4. A descriptive technical term is not automatically free of all trademark or other rights. This document is an engineering naming policy, not legal clearance; conduct a trademark review before commercial branding or distribution.

## Current implementation boundary

C11 and the browser worklet implement source-range bounds, tracking thresholds, detune, transpose, octave-linked pitch-class bypass, and Smooth/Edge correction behavior. The browser MIDI layer supports explicit IN/OUT port selection, note target input, control changes, echo filtering, and all-notes-off resynchronization. Formant, vocal-tract, vibrato-onset, and harmony-bus planning are not yet audible DSP.
