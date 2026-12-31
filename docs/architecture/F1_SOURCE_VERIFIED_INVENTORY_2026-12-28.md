# FM Tune — source-verified F1 inventory and candidate reconciliation

Date: 2026-12-28
Repository: d5vnphr62h-lang/fm1une
Inspected candidate: PR #61 branch `docs/fm1-verification-method-f0-f1-2026-12-27`
Exact HEAD: `1f56d2be730931fbf9705902afa5e2cde8feecd7`
Status: SOURCE-INSPECTED / DOCUMENTATION-ONLY / F1 PREPARATION — NOT AN F1 PASS

## 1. Scope and evidence rule

This is the source-verified snapshot pinned to inspection commit `1f56d2be730931fbf9705902afa5e2cde8feecd7`, recorded separately from the moving documentation-only PR #61 HEAD. It records what the WebPlayer and portable firmware adapter source at that commit actually expose. Later PR commits update inventory, tests and documentation; they do not change this source snapshot unless the source-inspection commit is explicitly advanced. It does not infer physical FM-1 behavior from browser controls, UI labels, design specifications, or simulated builds.

Inspected source files and blob identities:

- `web-player/index.html` — `59e756ce7d608f3932aef5a2e54056fb1476e1f6`
- `web-player/app.js` — `3506e33b70c00accc909001e3d4287ade687f1fd`
- `web-player/worklet/fm1-media-processor.js` — `fece0d978fa5491310ff2965d2cb8e9caafc2ef3`
- `docs/FEATURE_PARITY.md` — `774a84f3d210063da85de3bb569bf234bbf41a03`
- `docs/MIDI_PROTOCOL.md` — `240ec77f4adf3e0034d6cda1dab8ccdd19523035`
- `docs/VOICE_ENGINE_SPEC.md` — `d3ec0600cbd9c6cf54c8d300dc4401ac6da62bea`
- `firmware/portable/fm1_firmware_runtime.c` — `7b047b943a68ea749d368d789261d64b692b6670`

The pre-existing `F1_FEATURE_ACCESS_AND_CONTROL_DISCOVERABILITY_AUDIT.md` is dated 2026-12-21 and describes an earlier source state. It is not safe to treat its implementation statements as current without this reconciliation.

## 2. Current WebPlayer feature surface

### Audio and signal path

- Input source selector: microphone/lavalier or audio file.
- Microphone device selector: browser audio-input enumeration, default device fallback.
- Web Audio graph: source → AudioWorklet; monitor output and a separate recording/capture output.
- Monitor and bypass are separately controlled. Feedback is a separate toggle and is implemented as a bounded delay-feedback path in the Worklet.
- Recording uses MediaRecorder on the Worklet's second output bus and downloads a WebM recording.
- Output-route selector currently changes only status text. It does not call an output-device routing API or change the AudioContext sink. Mark this UI as NOT IMPLEMENTED / HOST-ROUTED, not as actual speaker/Bluetooth selection.
- Worklet processing currently includes shared WASM dynamics (input gain, high-pass/gate/compressor), shared WASM EQ, shared WASM pitch ratio/slew and dual-head pitch shifter, plus JavaScript robot/telephone character processing, feedback delay, nonlinear drive and output ceiling.
- Pitch estimation remains JavaScript in the AudioWorklet. The estimator is not a portable C firmware detector in this candidate.

### Pitch correction and musical controls

- Root/key and scale selectors feed target quantization.
- Retune, flex, humanize and vibrato controls exist in UI/state. Retune and flex participate in the current correction calculation; humanize and vibrato are passed in parameters but this source inspection does not establish a complete audible implementation for both.
- With no held target key, the Worklet quantizes the detected pitch to the selected scale. With a held target key, it uses that target note. Confidence gating controls when pitch ratio is updated.
- The Worklet applies the shared pitch-shifter to the processed signal. Therefore older documentation statements that the current Worklet has no pitch shifter or that pitch correction is wholly pending are stale for this exact HEAD.
- The current pitch detector is browser-side YIN-style analysis, not a firmware-proven detector. Option B and the separate PR #54 decimated-YIN candidate remain distinct detector evidence; this inventory does not promote or replace either baseline.

### Pages and controls

The HTML declares page buttons HOME, FX, SEL (mapped to PITCH), ENV, LFO (mapped to ECHO), EDIT (mapped to EQ), GLO (mapped to MIDI), ARP and SEQ. The page model also includes INPUT and SCALE, but the HTML does not provide dedicated page buttons for them; their selectors/controls are in the media strip.

- HOME: input gain, output level, retune, flex.
- PITCH: retune, flex, humanize, vibrato.
- INPUT: input gain/output level repeated; source and device selection remain in the media strip.
- ENV: gate threshold, compressor threshold, ratio and makeup.
- EQ: high-pass, low-mid, presence and air.
- FX and ECHO: currently reuse output level, vibrato, humanize and retune controls; no separate complete delay/reverb/stereo-effects parameter group is exposed by this page mapping.
- SCALE: root, scale, retune and flex.
- MIDI: currently maps the four right knobs to input gain, output level, retune and vibrato. It does not expose independent MIDI input/output endpoint selectors or MIDI-specific parameter editing.
- ARP: explicitly reports NOT IMPLEMENTED YET.
- SEQ: BPM, swing, length and loop controls; sequence steps are currently a fixed in-source array, not a full step editor. FX punch markers are metadata, not executed effects.

### Presets and algorithm

- Twelve factory preset definitions and four user slots are represented in the WebPlayer.
- User presets are stored in browser localStorage under `fm1une.userPresets.v1`; this is not FM-1 internal storage.
- SAVE writes a user slot. When a factory slot is selected, the current code falls back to `selectedSlot` (initially U1), so the operation is not protected by an explicit confirmation flow. This is a discoverability/safety gap against the feature contract.
- ALGORITHM cycles Clean Voice, Robot Ring Mod and Telephone. The latter two have Worklet-side character processing; firmware parity is not established.

### MIDI

- Browser MIDI uses `navigator.requestMIDIAccess({sysex:false})`; this is Web MIDI, not a native iOS/CoreMIDI bridge.
- All available input ports are attached. Output is hard-selected as the first enumerated output (`outputs[0]`). There is no user-selectable independent IN/OUT endpoint UI on this candidate.
- Input is filtered to MIDI channel 1 (zero-based channel 0). The on-screen 27-key keyboard sends Note On/Off on channel 1, velocity 100.
- CC mapping in the current app is root 20, scale 21, retune 22, flex 23, humanize 24, vibrato 25, input gain 27, output level 28, bypass 29, EQ 30–33 and sequence 34–37.
- Note ownership in this WebPlayer source is keyed by channel/note for inbound MIDI and pointer identity for on-screen keys; it is not port-scoped. The later source-aware MIDI routing work in PR #59/#55 is not present in this inspected app.js snapshot.
- Physical USB-MIDI/BLE-MIDI behavior and custom firmware transport are not proven by this browser source.

## 3. Physical FM-1 control coverage — semantic proposal vs evidence

The HTML mock surface contains:

- Left encoders: MASTER, SELECT, PRESETS, ALGORITHM.
- Two octave buttons: OCT− and OCT+.
- Four context knobs: KNOB1–KNOB4.
- Twelve labelled buttons: FX, SEL, ENV, LFO, EDIT, GLO, HOME, SAVE, ARP, SEQ, PLAY/STOP, REC.
- 27 on-screen musical keys (16 white + 11 black).

The WebPlayer gives these chassis controls browser-side semantics, but this does not prove that the physical FM-1 emits the corresponding events or that a target firmware HAL can receive them. The 27-key rule remains: all 27 keys are musical input, never menu shortcuts. The physical mapping must remain HARDWARE-PENDING until observed on the unit.

The MIDI, BYPASS, MONITOR and FB buttons in the WebPlayer media strip are separate browser host controls, not physical FM-1 chassis controls. They remain in the WebPlayer feature inventory but are excluded from the physical-control count. The current registry therefore distinguishes 19 chassis control groups from four media-strip controls.

The current candidate does not provide a complete physical-control test matrix or evidence for every physical button/encoder/key. F1 cannot pass on this source inspection alone.

## 4. Source-backed parity classification

| Area | Current WebPlayer evidence | Portable firmware evidence in this candidate | F1 disposition |
|---|---|---|---|
| YIN F0 estimator | JavaScript AudioWorklet | Not established as shared firmware detector | HOST-ONLY / NOT PORTED |
| Pitch guard / confidence hysteresis | Shared WASM exports | Portable C core exists | PARTIAL; parity tests required on exact candidate |
| Pitch ratio / retune slew | Shared WASM exports | Portable C core exists | PARTIAL |
| Pitch shifter | Worklet calls shared WASM shifter | Portable C shifter/runtime API exists | PARTIAL; target integration and acoustic validation absent |
| Input dynamics | Worklet calls shared WASM dynamics | Portable C runtime API exists | PARTIAL |
| EQ | Worklet calls shared WASM EQ | Portable C runtime API exists | PARTIAL |
| Robot / telephone / feedback | Worklet JavaScript processing | No corresponding portable firmware implementation established | HOST-ONLY |
| Output gain / ceiling | Worklet-side output processing | Not established as shared portable path in this candidate's parity matrix | PARTIAL / NOT AT PARITY |
| Audio input / monitor / recording | Browser APIs and MediaRecorder | Physical audio HAL unverified | HOST-ONLY / HARDWARE-PENDING |
| MIDI | Web MIDI, channel 1, all inputs, first output | Custom USB/BLE adapter not established | HOST-ONLY / HARDWARE-PENDING |
| Sequence timing / tie / rest | Worklet calls shared WASM functions; fixed step list | Portable C sequence runtime exists | PARTIAL; no complete editor or FX execution |
| Presets | 12 factory + 4 localStorage user slots | Internal-slot storage contract only; no verified target persistence | HOST-ONLY / HARDWARE-PENDING |
| Output route selector | Status text only | No target route semantics established | NOT IMPLEMENTED / HOST-ROUTED |
| ARP | Explicitly NOT IMPLEMENTED | Not established | NOT IMPLEMENTED |
| Physical control mapping | Browser UI semantics only | No physical HAL mapping evidence | HARDWARE-PENDING |

## 5. Documentation/source contradictions requiring correction

1. `docs/MIDI_PROTOCOL.md` still says the AudioWorklet does not apply pitch correction and that the browser prototype does not include a pitch shifter. The current Worklet source does apply a shared WASM pitch shifter using a pitch-ratio target. Update the documentation to distinguish the current WebPlayer path from firmware parity and acoustic validation.
2. The current recording status string says `PITCH DSP PENDING`, although the inspected Worklet has an active pitch-ratio and pitch-shifter path. This is a misleading UI status.
3. `docs/FEATURE_PARITY.md` is closer to the current architecture but should explicitly distinguish WebPlayer implementation, portable C API availability, target integration, and physical validation. Shared source/API presence is not end-to-end target proof.
4. The older 2026-12-21 F1 discoverability audit should be marked superseded for implementation facts by this dated inventory, while preserving its semantic navigation requirements.
5. The visible output-route selector currently implies choices that the event handler does not enact.
6. SAVE does not require an explicit confirmation before writing the selected user slot; factory slots are not overwritten, but the fallback-to-U1 behavior is not sufficiently discoverable.
7. MIDI endpoint selection is incomplete: all inputs are accepted, only the first output is selected, and the MIDI page has no endpoint-selection controls. Do not claim independent user-selectable IN/OUT routing here.
8. FX/ECHO/ARP/SEQ UI labels must not be interpreted as proof of full corresponding feature implementation. ARP is explicitly unimplemented; sequence FX markers are metadata.

## 6. F1 outputs still required

This audit is a source inventory, not the complete F1 exit package. Remaining work:

1. Create a versioned machine-readable feature/parameter registry with stable IDs, units, bounds, defaults, persistence owner, WebPlayer route, portable-core owner, firmware route, host capability and test evidence.
2. Produce a complete page/control/parameter matrix, including all four knob assignments per page and every visible button action.
3. Produce a physical-control coverage matrix for the actual FM-1 controls, with unobserved hardware IDs explicitly HARDWARE-PENDING.
4. Produce a host capability matrix separating audio IN, audio OUT, monitor, recording, MIDI IN and MIDI OUT per platform.
5. Add a generated parity report and CI checks for unclassified visible controls, parameter drift and unsupported controls showing false ACTIVE state.
6. Resolve stale docs and misleading status labels in a separate documentation/UI correction proposal; do not silently alter DSP behavior as part of this inventory.

## 7. Verification and governance

- Exact candidate HEAD was inspected; source hashes above identify the inspected files.
- The only push workflow run returned for this exact SHA was the isolated target bring-up workflow, completed successfully. That is evidence for the minimal isolated probe only, not a complete FM Tune DSP build, parity suite, F0 or F1 pass.
- No pull-request event workflow run was returned for this SHA.
- No physical FM-1 test, iPhone real-time performance test, complete firmware target integration, or safe recovery proof is established by this source inspection.
- F0 remains NOT-RUN / BLOCKED pending hardware identity, stock baseline and independently reviewed recovery evidence.
- F1 remains IN-PROGRESS / NOT PASSED.
- F2 portable-core integration remains gated by F0/F1.
- This document changes documentation only. It does not authorize or perform source-code changes, firmware build integration, PR merge, release, firmware flash, license change, deployment or hardware write operation.
