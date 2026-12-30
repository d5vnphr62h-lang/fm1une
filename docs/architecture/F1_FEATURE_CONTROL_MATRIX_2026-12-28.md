# FM Tune F1 — feature and control matrix

Candidate: `d5vnphr62h-lang/fm1une` PR #61; source-inspection commit `1f56d2be730931fbf9705902afa5e2cde8feecd7`  
Registry: [`fm1-f1-feature-registry-2026-12-28.json`](./fm1-f1-feature-registry-2026-12-28.json)  
Status: DRAFT BASELINE — F1 NOT PASSED

## Evidence semantics

- **WebPlayer** describes the current browser implementation only.
- **Portable C** means a shared DSP API exists; it does not prove complete firmware integration or a working FM-1 audio path.
- **Physical FM-1** remains HARDWARE-PENDING until observed on the unit with repeatable evidence.

## Page-to-knob mapping

| Page | Physical label/button | KNOB1 | KNOB2 | KNOB3 | KNOB4 | Assessment |
|---|---|---|---|---|---|---|
| HOME | HOME | Input gain | Output level | Retune | Flex | PARTIAL |
| PITCH | SEL | Retune | Flex | Humanize | Vibrato | PARTIAL |
| INPUT | No dedicated button | Input gain | Output level | Input gain | Output level | PARTIAL; media strip hosts source/device |
| ENV | ENV | Gate threshold | Compressor threshold | Compressor ratio | Makeup gain | PARTIAL |
| EQ | EDIT | High-pass | Low-mid | Presence | Air | PARTIAL |
| FX | FX | Output level | Retune | Vibrato | Humanize | PARTIAL; reused controls, no dedicated FX bank |
| ECHO | LFO | Output level | Vibrato | Humanize | Retune | PARTIAL; no dedicated echo engine parameter bank established |
| SCALE | No dedicated button | Root | Scale | Retune | Flex | PARTIAL; selectors in media strip |
| MIDI | GLO | Input gain | Output level | Retune | Vibrato | PARTIAL; no endpoint selectors |
| ARP | ARP | Retune | Flex | Humanize | Vibrato | NOT IMPLEMENTED |
| SEQ | SEQ | BPM | Swing | Length | Loop | PARTIAL; fixed step array, FX markers are metadata |

## Physical control coverage

**Owner-confirmed chassis layout reference:** the four left encoders form a 2×2 cluster: MASTER upper-left, SELECT upper-right, PRESETS lower-left, ALGORITHM lower-right. OCT− is directly below PRESETS and OCT+ is directly below ALGORITHM; neither octave button is under the display. This is a placement reference only. Physical event IDs, event delivery and functional mappings remain HARDWARE-PENDING.

| Physical control group | Browser-side semantics | Physical FM-1 evidence |
|---|---|---|
| MASTER / SELECT / PRESETS / ALGORITHM | Implemented in browser UI | HARDWARE-PENDING |
| OCT− / OCT+ | Browser octave shift bounded to −2…+2 | HARDWARE-PENDING |
| FX, SEL, ENV, LFO, EDIT, GLO, HOME, ARP, SEQ | Browser page navigation; ARP page explicitly unimplemented | HARDWARE-PENDING |
| SAVE | Browser localStorage user-slot write; no confirmation | HARDWARE-PENDING |
| PLAY/STOP | Browser audio and sequence transport | HARDWARE-PENDING |
| REC | Browser MediaRecorder capture | HARDWARE-PENDING |
| MIDI / BYPASS / MONITOR / FB | WebPlayer media-strip host controls; not physical FM-1 controls | NOT APPLICABLE — excluded from physical coverage |
| 27 keys | Browser Note On/Off; 16 white + 11 black | HARDWARE-PENDING; all keys remain musical input, never menu shortcuts |

**Scope correction:** MIDI, BYPASS, MONITOR and FB are browser media-strip controls, not physical FM-1 chassis controls. They remain part of the WebPlayer feature inventory but are excluded from the physical-control coverage count. Their browser handlers do not establish physical FM-1 controls.

## Host capability boundaries

| Capability | Current candidate | Firmware/physical disposition |
|---|---|---|
| Audio IN microphone | Browser getUserMedia | Hardware audio path unverified |
| Audio IN file | Browser media element | Host-only |
| Audio OUT | AudioContext destination | Hardware routing unverified |
| Speaker monitor | Worklet output gate | Host-only |
| Recording | MediaRecorder on second Worklet bus | Host-only |
| MIDI IN | Web MIDI, all inputs, channel 1 | USB/BLE physical route unverified |
| MIDI OUT | First enumerated Web MIDI output | No independent selector; hardware route unverified |
| Native iOS/CoreMIDI | Not established by this candidate | Not established |
| Output sink selection | Selector changes status only | NOT IMPLEMENTED |

## F1 blockers and corrections

1. Physical mapping and actual event delivery are unverified for every physical control.
2. No machine-readable feature IDs and parameter contract existed; this registry establishes a first draft, not a frozen owner-approved contract.
3. Output-route UI is not connected to actual sink selection.
4. MIDI output selection is implicit (first output); there is no independent IN/OUT selector.
5. Preset SAVE fallback to U1 is not explicit enough and has no confirmation.
6. ARP is not implemented; SEQ uses a fixed array and FX metadata only.
7. Some page labels (FX/ECHO/MIDI) reuse existing parameters and must not imply complete feature engines.
8. Browser-only features (recording, monitor, feedback/character processing) have no demonstrated portable firmware counterpart.

## Exit criteria still open

- Review and freeze registry semantics, units, defaults, ranges and status assignments.
- Add stable IDs and test locations for every feature, parameter and control.
- Verify exact-HEAD tests and generate parity report from the registry.
- Complete physical FM-1 control mapping and host capability evidence.
- Keep F0 hardware identity and recovery review separate; F1 completion does not waive F0.

No product source, firmware, PR state, license, deployment or hardware was changed by this registry/matrix documentation update.
