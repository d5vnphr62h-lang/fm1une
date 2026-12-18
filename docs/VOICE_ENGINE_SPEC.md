# FM1UNE Voice Engine — Functional Specification

Status: implementation contract and preset design. This document does not claim that the listed DSP modules are already implemented.

## Product objective

FM1UNE is a live vocal processor and recorder controlled from the M-VAVE FM-1 surface. Every physical control must produce an observable, deterministic action. The WebPlayer and future FM-1 firmware must use the same parameter IDs, ranges, defaults, preset definitions and musical decisions wherever possible.

The 27-key keybed is a musical input/target keyboard, not a substitute for the hardware buttons. Key-down and key-up must be handled independently; held notes select a target pitch or harmony voice, depending on the active page/mode.

## Professional vocal chain

Recommended default signal flow:

1. Input conditioning: input trim, DC/high-pass cleanup, peak/RMS meter and overload protection.
2. Optional noise gate/expander and noise reduction (noise reduction is a later, CPU-intensive module).
3. Pitch analysis and correction: voiced/unvoiced confidence, key/scale mask, retune speed, flex threshold, humanize, vibrato preservation.
4. Corrective EQ: high-pass, low-mid mud reduction and harshness control.
5. Dynamics: compressor with threshold, ratio, attack, release, makeup gain and optional limiter.
6. De-esser: sibilance detector and frequency-selective attenuation.
7. Character: saturation/exciter, formant shift and voice character filters.
8. Creative voice: doubling, unison, harmony, octave layers and vocoder/robot mode.
9. Time/spatial FX: tempo/manual delay, filtered delay, reverb, stereo width.
10. Output trim, peak protection, monitor bus and independent record bus.

The order is configurable where musically appropriate. The default live chain should favour low latency; look-ahead, high-quality noise reduction and FFT-heavy effects are optional modes only after CPU/latency measurement.

## Factory preset bank (12)

All values are normalized through the shared parameter schema; exact numeric tuning values are to be calibrated by listening tests on real vocal recordings.

| Slot | Name | Intended character | Core modules |
|---:|---|---|---|
| 01 | Studio Clean | Natural, controlled studio vocal | cleanup, gentle pitch, EQ, compressor, de-esser |
| 02 | Natural Tune | Transparent correction, expressive vibrato retained | pitch, flex, humanize, light dynamics |
| 03 | Hard Tune | Fast, obvious stepped pitch correction | fast pitch, scale lock, optional formant-neutral shift |
| 04 | Modern Rap | Tight rhythmic vocal with controlled low end and short delay | fast pitch, EQ, compression, de-esser, slap delay |
| 05 | Pop Lead | Forward, polished lead vocal | pitch, presence EQ, compression, de-esser, plate reverb |
| 06 | Ballad | Smooth expressive vocal with longer space | slow/medium pitch, gentle compression, warm EQ, hall/plate |
| 07 | Radio Voice | Dense, intelligible spoken/sung voice | high-pass, presence EQ, compression, de-esser, limiter |
| 08 | Vocal Double | Thickened lead with subtle detuned/time-offset layer | double/unison, micro-delay, stereo placement |
| 09 | Octave Stack | Lead plus octave-up/down layers | pitch shift voices, level and pan controls |
| 10 | Choir / Harmony | Chordal backing voices constrained to selected key/scale | harmony voices, voice-leading, formant and pan |
| 11 | Robot / Vocoder | Deliberately synthetic, hard-quantized voice | hard tune, quantizer, carrier/modulator vocoder path |
| 12 | Telephone / Character | Narrow-band, coloured voice | band-pass EQ, saturation, optional modulation |

Do not label any preset as an artist or song imitation. These are original generic production starting points.

## Four user slots

Slots U1–U4 store the complete versioned parameter snapshot, preset name (bounded length), active module mask, key/scale, routing and effect settings. Save must be explicit. Writes must be atomic/power-loss-safe on hardware. The browser may persist user presets locally only after a clear storage policy is implemented and tested.

## FM-1 control assignment contract

The control map is semantic and shared between web and firmware. A page button must switch the active parameter page, not merely change a status label.

- MASTER encoder: final output level.
- SELECT encoder: focus/selection; press selects the highlighted item where supported.
- PRESETS encoder: browse 12 factory + 4 user slots; press loads the highlighted slot.
- ALGORITHM encoder: select processing mode/algorithm for the current page; press confirms.
- KNOB1–KNOB4: four context-sensitive parameters shown on the TFT with parameter name, value and unit.
- OCT− / OCT+: shift keybed target range in bounded octave steps.
- FX: effects page (delay, reverb, width and mix).
- SEL: selection/assignment page.
- ENV: dynamics page (gate/expander and compressor).
- LFO: modulation page (vibrato, modulation depth/rate).
- EDIT: detailed parameter page for the current module.
- GLO: global settings (input, output, key/scale, MIDI and routing status).
- HOME: return to live performance page.
- SAVE: save current state to selected user slot; never silently overwrite a factory preset.
- ARP: arpeggiator/harmony pattern page; if the feature is not built, show disabled state and do not imply it is active.
- SEQ: phrase/sequence page; if not built, show disabled state.
- PLAY/STOP: start/stop live audio engine.
- REC: toggle recording of the independent processed record bus.
- Keybed: Note On selects/holds a target note; Note Off releases it. MIDI and on-screen key events use the same event model.

A control that is not implemented must be visibly disabled or explicitly marked unavailable. It must not pretend to execute a function.

## Shared parameter identifiers (initial contract)

Use stable IDs and version the schema before changing meanings:

- input.gain, input.highpass_hz, input.gate.threshold_db, input.gate.release_ms
- pitch.enabled, pitch.mode, pitch.root_pc, pitch.scale_mask, pitch.retune_ms, pitch.flex, pitch.humanize, pitch.vibrato_depth_cents, pitch.vibrato_rate_hz, pitch.formant
- eq.hp_hz, eq.low_gain_db, eq.lowmid_gain_db, eq.presence_gain_db, eq.air_gain_db
- dynamics.comp.threshold_db, dynamics.comp.ratio, dynamics.comp.attack_ms, dynamics.comp.release_ms, dynamics.comp.makeup_db, dynamics.limiter.ceiling_db
- deesser.threshold_db, deesser.frequency_hz, deesser.amount
- character.saturation, character.formant_shift
- voice.double.mix, voice.double.detune_cents, voice.double.delay_ms
- harmony.enabled, harmony.intervals, harmony.levels, harmony.pan
- fx.delay.time_ms, fx.delay.feedback, fx.delay.mix, fx.reverb.decay_s, fx.reverb.pre_delay_ms, fx.reverb.mix, fx.stereo_width
- output.level, output.monitor_enabled, output.record_enabled

All values require documented units, bounds, defaults and finite-value validation. UI percentages must be converted to physical units at the parameter boundary, not scattered across DSP modules.

## Implementation and verification gates

1. **Control integrity:** automated tests for every button, encoder, key down/up, page selection, preset load/save and MIDI mapping.
2. **DSP modules:** each module has deterministic native tests and generated audio fixtures before UI exposure.
3. **Pitch correction:** a real pitch shifter must be in both monitor and record paths. F0 display alone is analysis, not correction. Validate frequency accuracy, latency, transients, vibrato, unvoiced consonants and formant behaviour.
4. **Effects:** measure CPU and latency; avoid unbounded feedback and clipping. Monitor remains opt-in and independent from recording.
5. **Presets:** preset snapshots must produce the expected parameter state and all referenced modules must be implemented.
6. **Firmware:** compile shared portable DSP/parameter logic only against a verified FM-1 hardware revision, SDK, audio path, memory map and recovery method. No flashable firmware claim before hardware bring-up.
7. **Parity:** replay identical parameter/event fixtures through WebPlayer and firmware adapters and compare resulting control state and DSP outputs within defined tolerances.

## Current known implementation boundary

The current repository has microphone/file capture, analysis metering, provisional YIN-style F0 estimation, key/scale target calculation, MIDI Note On/Off and CC handling, a gated monitor bus and an independent record bus. The browser AudioWorklet now applies input gain, a 70 Hz high-pass, adjustable gate/expander, feed-forward compressor, output peak ceiling, a first-pass dual-head delay-line pitch shifter and a four-band biquad EQ. The ENV page exposes gate/compressor controls; EDIT exposes high-pass, low-mid, presence and air controls. Both monitor and record buses receive the same corrected/effected signal. The C core still contains pitch-class quantization and pitch-ratio slew primitives; the browser shifter/EQ are not yet shared through WASM.

Formant correction, de-essing, humanize, vibrato processing, doubling, harmony, vocoder, conventional reverb and a complete tempo-synchronised delay are not implemented. The pitch shifter is a first-pass time-domain design and requires real-vocal evaluation for transient quality, formants, artifacts and latency. Preset save/load exists in local browser storage, but the schema and persistence policy still need validation. The firmware folder remains an engineering scaffold, not flashable firmware.

These limitations must remain visible until implementation and audio-fixture tests pass.
