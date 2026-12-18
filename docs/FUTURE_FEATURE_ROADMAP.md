# FM1U future feature roadmap

**Purpose:** one product backlog for features that may be shared by the Live Media Player and a future FM-1 firmware build. GarageBand/AUv3 remains a separate host adapter track. A feature is not considered implemented merely because its control is visible.

## Product rules
- Build the Live Media Player first; validate audible behavior before proposing hardware parity.
- Keep DSP and parameter semantics portable. Browser UI, MIDI, AUv3 host lifecycle and FM-1 hardware controls are adapters.
- Preserve the FM-1 landscape layout, TFT mini-display and exact 27-key model.
- Internal memory slots only; no SD-card assumptions.
- Monitoring remains OFF by default and requires explicit user activation.
- No proprietary firmware, preset, logo, or protected DSP implementation is copied.
- Each feature needs a measurable acceptance test, CPU/memory/latency cost, and a fallback/bypass behavior.

## Priority 0 — vocal correction foundation
| Feature | WebPlayer | Shared DSP | Future FM-1 firmware | Acceptance gate |
|---|---|---|---|---|
| Robust voiced/unvoiced F0 tracking | provisional prototype | improve portable estimator | reuse if budget permits | singing, consonants, breathy voice, vibrato, noise and silence fixtures |
| Key / scale correction | UI and prototype target selection | quantizer primitive exists | same scale model | deterministic note-selection tests and hysteresis |
| Absolute target-note mode | 27-key UI and MIDI concept | target policy required | 27-key input adapter | note hold/release, overlapping keys and MIDI Note Off tests |
| Audible pitch shifter | not implemented | required new DSP module | port after profiling | blind listening, cents accuracy, transient quality and latency |
| Retune / glide | control exists; no audible effect | slew primitive exists | shared parameter | measured step response and stable note transitions |
| Flex / correction amount | control exists; no audible effect | parameter semantics to define | shared parameter | slow correction preserves intentional pitch movement |
| Formant preservation | not implemented | algorithm evaluation | only if budget allows | vowel/formant stability across correction range |
| Bypass / safety | UI prototype | click-safe DSP bypass required | hardware switch/state | no clicks, no unexpected monitor activation |

## Priority 1 — core vocal production
| Feature | Why it matters | WebPlayer path | Firmware consideration |
|---|---|---|---|
| Input conditioning: DC removal, high-pass, input trim | stable detector and headroom | AudioWorklet + DSP | codec/ADC path and fixed-point headroom |
| Noise gate / expander | reduce room noise between phrases | DSP stage with adjustable threshold/hold/release | keep controls simple; measure pumping |
| De-esser | control sibilance | detector + split-band or wide-band reduction | CPU cost; optional stage |
| Compressor / leveler | consistent vocal level | envelope detector, ratio/knee/attack/release | high value, profile carefully |
| Parametric EQ | tonal shaping | biquad bands and presets | low-cost biquads suit constrained targets |
| Limiter / output protection | prevent overload | true-peak-aware design where feasible | essential output safety; oversampling only if measured |
| Pitch confidence / correction activity meter | make processing explainable | TFT and web telemetry | high-value low-cost display data |

## Priority 2 — musical and creative tools
| Feature | User value | Constraints / dependencies |
|---|---|---|
| Scale library: major, natural/harmonic/melodic minor, modes, pentatonic, blues, chromatic, custom | broader musical use | versioned scale definitions and clear root-relative masks |
| User-defined scale editor | unusual tunings and songs | compact UI; preset serialization |
| Alternate tunings / reference pitch | ensembles and non-standard tuning | define A4 reference and cents semantics |
| MIDI CC learn and remapping | integrate controllers and DAWs | port/channel arbitration; avoid collisions with existing CC 20–30 proposal |
| Preset manager: 12 factory + 4 user slots | quick recall within device constraints | 12 fixed + 4 user; internal slots only |
| Preset morph / parameter snapshots | smooth transitions | interpolation rules and parameter safety |
| Harmony / interval voice generation | creative vocal production | requires polyphonic pitch shifter and careful CPU budget |
| Doubler / micro-shift | width and thickness | stereo path and phase-correlation tests |
| Vibrato / humanize | expressive correction | controls exist as metadata only; implement after pitch shifter |
| Delay / echo / reverb | production effects | memory, feedback stability and latency; optional on hardware |
| Chorus / modulation | creative width | stereo and CPU budget |
| Tuner / calibration page | quick setup | derive from robust F0 and reference tuning |

## Priority 3 — workflow and performance tools
| Feature | WebPlayer | Firmware | Notes |
|---|---|---|---|
| Preset save/load/export/import | IndexedDB or downloadable preset file | internal slots | portable versioned JSON/binary schema |
| Recording and WAV export | browser file workflow | only if storage/throughput verified | do not imply GarageBand audio bridge |
| A/B compare and undo | browser UI | compact state recall | avoid blocking audio thread |
| Loop / phrase capture | browser first | hardware only if RAM/storage budget permits | preallocate bounded buffers |
| Step sequencer / phrase trigger | web sequencer | map ARP/SEQ/PLAY-STOP controls | MIDI clock and timing jitter tests |
| MIDI clock / transport | browser/host support varies | USB/BLE support varies | feature-detect and test; no GarageBand assumptions |
| MIDI mapping editor | web configuration | small TFT profile pages | bidirectional state reconciliation |
| Device diagnostics | browser capability report | firmware diagnostic page | show actual supported interfaces only |
| Firmware update / rollback | not a WebPlayer feature | later dedicated workflow | blocked by verified bootloader/recovery details |

## Shared parameter contract — proposed, not frozen
Use stable symbolic IDs, explicit units, ranges, defaults, and versioning. UI labels and encoder positions must never be treated as the API.

Initial parameter groups:
- input.gain_db, input.highpass_hz, input.gate.threshold_db
- pitch.mode, pitch.root_pc, pitch.scale_id, pitch.scale_mask, pitch.target_midi
- pitch.retune_ms, pitch.flex_cents, pitch.humanize_cents, pitch.vibrato_depth_cents, pitch.formant_mode
- dynamics.compressor.threshold_db, dynamics.compressor.ratio, dynamics.deesser.amount
- tone.eq.low_*, tone.eq.mid_*, tone.eq.high_*
- fx.delay.*, fx.reverb.*, fx.doubler.*
- output.level_db, output.limiter.enabled, system.bypass, system.monitor_enabled

This list is a design proposal. Existing MIDI CC 20–30 mappings remain as currently documented until a versioned migration is deliberately approved. Do not silently repurpose CC numbers.

## Validation matrix for every DSP feature
1. Unit tests: finite values, boundary values, reset behavior and deterministic output.
2. Audio fixtures: clean sine, sung vowels, consonants, breathy voice, vibrato, glissando, noise, silence, clipping and transients.
3. Listening: artifacts, latency, sibilance, formant stability and bypass transparency.
4. Real-time: worst-case CPU, memory, allocation count, block deadline and sample-rate changes.
5. Cross-target: same reference vectors through native C, WebAssembly and hardware build.
6. UX: understandable state on web TFT and the FM-1 mini-display; no false indication that analysis equals correction.

## Explicit non-goals until validated
- Do not claim real-time audible pitch correction before a shifter is implemented and listened to.
- Do not claim GarageBand audio routing from MIDI.
- Do not claim iOS Web MIDI/BLE support without device tests.
- Do not promise all effects on FM-1 before CPU/RAM measurements.
- Do not build around an SD card or undocumented firmware hooks.
