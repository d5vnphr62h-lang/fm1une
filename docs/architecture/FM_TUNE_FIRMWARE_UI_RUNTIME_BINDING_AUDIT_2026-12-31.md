# FM Tune — Firmware UI to Portable Runtime Binding Audit

Date: 2026-12-31  
Repository: `d5vnphr62h-lang/fm1une`  
Workstream: PR #61 documentation branch  
Status: **SOURCE-INSPECTED INTERFACE AUDIT — NO UI BINDINGS IMPLEMENTED**

## 1. Scope and evidence

This audit compares the owner-approved UI registry and telemetry contract with the current portable runtime header/source and DSP public headers on the PR #61 branch.

Inspected source identities:

| File | Blob SHA |
|---|---|
| `firmware/portable/fm1_firmware_runtime.h` | `384cf622d31af10157c482d89d8d4995e20773a6` |
| `firmware/portable/fm1_firmware_runtime.c` | `7b047b943a68ea749d368d789261d64b692b6670` |
| `dsp-core/include/fm1_pitch.h` | `7c4939d06b7b093835270a0c7925e106cc730720` |
| `dsp-core/include/fm1_sequence.h` | `dfd3e0f040ce172374bf33ac109cc108b1d4a278` |
| `dsp-core/include/fm1_dynamics.h` | `49c0c85ab578fcec01ae9bf5dbbfa79e98863bc3` |
| `dsp-core/include/fm1_eq.h` | `86eae732b667996ebd8c95eadeaa298e080df4d9` |
| `dsp-core/include/fm1_pitch_shifter.h` | `a0a4825c2bbb5a555eba04bb6915b6db68da7e52` |

This is a source-interface audit only. Header/API presence does not prove complete target integration, runtime scheduling, audio quality, resource fit or physical FM-1 behavior.

## 2. Existing portable owners

| UI feature / telemetry | Existing API or state | Source finding | UI binding disposition |
|---|---|---|---|
| Root and scale | `Fm1ScaleContext`; `fm1_fw_runtime_init()`; `fm1_fw_runtime_quantize_midi()` | Runtime owns a scale context; root and mask are stored. No explicit runtime setter/getter API is exposed. | CORE API PRESENT; needs validated command wrapper and confirmed snapshot publication. |
| Retune | `fm1_fw_runtime_pitch_ratio()`; `fm1_pitch_slew_note_ratio()` | Retune is an input to pitch-ratio calculation. | CORE API PRESENT; command semantics and actual runtime integration still required. |
| Flex | No corresponding field or function in inspected runtime/header | Not represented in the inspected portable runtime API. | NO BINDING; do not expose as firmware-editable yet. |
| Humanize | No corresponding field or function | Not represented. | NO BINDING. |
| Vibrato | `modulation_cents` input to pitch-ratio calculation, but no LFO/vibrato state or generator | Modulation input exists; no vibrato subsystem/API is established by inspected source. | NOT AN IMPLEMENTED VIBRATO BINDING. |
| Input gain | `fm1_fw_runtime_dynamics_configure()` and `Fm1DynamicsState.input_gain` | Configured as part of the dynamics chain. | CORE API PRESENT; parameter command can map to dynamics configure, subject to complete config ownership. |
| Gate threshold | `fm1_fw_runtime_dynamics_configure()` | Configured by the dynamics API. | CORE API PRESENT. |
| Compressor threshold | Same dynamics API | Configured by the dynamics API. | CORE API PRESENT. |
| Compressor ratio | Same dynamics API | Configured by the dynamics API. | CORE API PRESENT. |
| Compressor makeup | Same dynamics API | Configured by the dynamics API. | CORE API PRESENT. |
| EQ high-pass / low-mid / presence / air | `fm1_fw_runtime_eq_configure()` and `Fm1EqState` | Four parameters are configured together. Public EQ header documents physical units/ranges. | CORE API PRESENT; parameter service should stage/validate a full config and avoid reconfiguration per audio sample. |
| Output level | No output trim field/function in inspected runtime | Feature parity matrix marks output gain/ceiling not implemented in portable firmware. | NO BINDING. MASTER/HOME/INPUT output-level assignments cannot be treated as operational firmware controls. |
| Pitch guard | `fm1_fw_runtime_filter_pitch()`; `Fm1PitchGuard` | Validates/filter an externally supplied F0/confidence pair. | GUARD API PRESENT; it is not an F0 estimator. |
| F0 estimation | No YIN/F0 estimator in inspected runtime/header | Existing parity matrix says YIN remains JavaScript AudioWorklet-only. | NO FIRMWARE PROVIDER. F0/voicing/confidence telemetry unavailable until detector is ported and validated. |
| Pitch shifter | `fm1_fw_runtime_pitch_shift_sample()`; `Fm1PitchShifter` | Fixed-memory sample processor exists. | CORE API PRESENT; no complete top-level audio pipeline or target performance proof established here. |
| Sequence | `Fm1Sequence`; set/start/stop/tick APIs | Runtime owns sequence data and timing/advance. BPM/swing/length/loop/steps are in the structure. | CORE API PRESENT; needs command facade, current-step telemetry and a defined step editor/persistence model. |
| Sequence FX markers | `Fm1SequenceStep.fx_punch` | Enum values include delay throw, octave and character markers, but runtime tick only outputs marker metadata. | METADATA ONLY; no effect execution binding. |
| Bypass | No explicit runtime bypass state/API in inspected header | No owner or confirmed state contract found. | NO BINDING. |
| Monitor / audio source / output route | No audio HAL or route API in inspected portable runtime | Platform-specific path remains unverified. | HOST/HARDWARE GATED; no firmware ACTIVE state. |
| MIDI IN/OUT | No transport, endpoint or reconnect API in inspected runtime header | MIDI transport belongs to a missing platform/control layer. | NO BINDING. |
| Presets / dirty state | No preset store, factory/user identity or dirty tracking in inspected runtime | WebPlayer localStorage is not firmware persistence. | NO BINDING; separate preset service required. |
| Algorithm / robot / telephone / feedback | No portable effect algorithm state in inspected runtime | Feature parity matrix marks these Web-only. | NO BINDING. |
| REC | No target recording API | Browser MediaRecorder is host-side. | HOST REQUIRED unless a target recorder is separately implemented. |

## 3. Critical interface conclusions

### 3.1 Existing runtime is a DSP/sequence adapter, not a UI runtime

The inspected `Fm1FirmwareRuntime` owns:
- scale context;
- pitch slew and confidence guard;
- pitch shifter;
- input dynamics;
- EQ;
- sequence data and timing state.

It does not own:
- page/overlay/focus/edit state;
- physical input normalization or event routing;
- output trim;
- audio source, monitor or bypass state;
- F0 estimation;
- MIDI transports;
- preset persistence/dirty state;
- UI telemetry publication or display HAL.

Do not add display, storage, MIDI transport or navigation logic directly to the audio processing runtime. The UI controller and platform services should remain separate modules.

### 3.2 Multi-parameter configuration needs a control/service boundary

Dynamics and EQ configure calls accept complete parameter groups. A UI edit to one member must not rebuild configuration using guessed defaults or stale values.

Required pattern:
1. Parameter service owns a validated configuration snapshot.
2. A knob edit updates one field in that configuration.
3. The service validates the full candidate configuration.
4. It submits a bounded command/config update to the DSP owner at a safe boundary.
5. The DSP owner acknowledges the applied configuration.
6. Telemetry publishes the confirmed value and status.

No UI thread or renderer should mutate `Fm1DynamicsState` or `Fm1EqState` directly.

### 3.3 Pitch telemetry has a missing producer

`fm1_fw_runtime_filter_pitch()` is a guard, not a detector. It can filter a frequency and confidence supplied by another component; it cannot produce F0, note or confidence by itself.

Therefore HOME's pitch fields cannot yet be populated from the inspected firmware runtime. A firmware F0 estimator, its buffer/window contract, confidence/voicing semantics and target CPU budget remain separate required work.

### 3.4 Output level is a genuine missing core owner

The owner-approved HOME and INPUT mappings include output level, and MASTER is defined as final output trim. The portable runtime header has no output trim/ceiling owner. Do not bind outputLevel to input gain, EQ makeup or another control as a substitute.

An output-stage owner and command/telemetry contract are required before these assignments become active.

## 4. Recommended module boundaries

These are proposed module responsibilities, not existing source files:

| Proposed module | Responsibility |
|---|---|
| `fm1_ui_controller` | Page/overlay/focus/edit/cursor/confirmation state machine |
| `fm1_ui_registry` | Static page and parameter descriptors; generated or checked against the JSON registry |
| `fm1_control_service` | Validated parameter commands, staged dynamics/EQ configs, acknowledgements |
| `fm1_telemetry` | Immutable versioned snapshot and bounded publication/consumption |
| `fm1_preset_service` | 12 factory + 4 user slot policy, dirty tracking, confirmation and internal storage adapter |
| `fm1_midi_service` | Independent MIDI IN/OUT endpoint, channel, lifecycle and error state |
| `fm1_audio_platform` | Source, monitor, bypass, output trim and hardware audio ownership |
| `fm1_display_hal` | Panel init, orientation, draw transfer and fault reporting |

The DSP runtime remains a service called by the control/audio owners; it should not absorb these UI/platform responsibilities.

## 5. Binding readiness summary

| Category | Status |
|---|---|
| Scale/root | CORE API PRESENT; setter/snapshot facade missing |
| Retune | CORE API PRESENT; command/snapshot facade missing |
| Dynamics group | CORE API PRESENT; staged config owner needed |
| EQ group | CORE API PRESENT; staged config owner needed |
| Pitch guard | CORE API PRESENT; detector absent |
| Pitch shifter | CORE API PRESENT; full pipeline/target proof absent |
| Sequence | CORE API PRESENT; UI command facade and editor contract incomplete |
| Flex/humanize/vibrato | NO COMPLETE PORTABLE BINDING |
| Output trim/ceiling | NO PORTABLE BINDING |
| F0 estimator and pitch telemetry | NO FIRMWARE PRODUCER |
| MIDI/audio platform | NO VERIFIED TARGET SERVICE |
| Presets/storage/dirty state | NO FIRMWARE SERVICE |
| Display and physical controls | NO UI/HAL implementation; HARDWARE-PENDING |

## 6. Required next work before implementation

1. Define the UI controller's pure transition API and test vectors independently of hardware.
2. Define a typed parameter command facade for the existing scale, retune, dynamics, EQ and sequence owners.
3. Define an output-stage owner before activating outputLevel or MASTER.
4. Define the F0 estimator provider and telemetry validity contract before populating HOME pitch values.
5. Define platform service interfaces for audio, MIDI, preset storage and display, leaving implementations hardware-gated.
6. Add registry consistency checks that reject any knob assignment without a matching owner and command contract.
7. Only then implement the portable UI controller and telemetry snapshot types in source, in a separately authorized implementation step.

## 7. Evidence boundary

This audit is based on the exact source blobs listed in section 1 and the existing feature-parity matrix. It establishes API presence/absence in those inspected files, not complete repository-wide absence unless corroborated by the matrix. Any later source additions require a new inspection and updated blob identities.

No source code, DSP behavior, WebPlayer, firmware build, hardware, license, default branch or PR merge state is changed by this audit.
