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

## Browser-action evidence by chassis control

This table is source inspection of the WebPlayer candidate, not runtime interaction testing and not physical FM-1 validation.

| Chassis control | Browser action path found | Source-level assessment | Remaining limitation |
|---|---|---|---|
| MASTER encoder | `bindKnobs()` reads `data-control || data-knob`; pointer movement changes `outputLevel`, syncs controls and sends CC 28 when MIDI output exists | ACTION PATH PRESENT | No physical encoder event proof; depends on WebPlayer pointer events |
| SELECT encoder | Utility knob drag cycles selected parameter 0–3; click increments the selected parameter on the current page | ACTION PATH PRESENT | Selection is browser state; no physical event proof |
| PRESETS encoder | Drag cycles 16 preset indices; click reloads selected preset | ACTION PATH PRESENT | User slots are browser localStorage, not FM-1 internal storage |
| ALGORITHM encoder | Drag cycles Clean/Robot/Telephone and syncs Worklet params; click refreshes status/params | ACTION PATH PRESENT | Browser Worklet behavior only; portable/physical parity not established |
| OCT− | Click decrements octave shift, bounded at −2, then updates held-note target | ACTION PATH PRESENT | Click path only in this source; no physical event proof |
| OCT+ | Click increments octave shift, bounded at +2, then updates held-note target | ACTION PATH PRESENT | Click path only in this source; no physical event proof |
| FX | Page button calls `setPage('FX')`; right knobs reuse outputLevel/retune/vibrato/humanize | NAVIGATION ONLY / PARTIAL | No dedicated full FX parameter bank |
| SEL | Page button calls `setPage('PITCH')`; assigns retune/flex/humanize/vibrato | NAVIGATION + PARAMETER CONTEXT | Complete audible semantics for all assigned parameters not established here |
| ENV | Page button calls `setPage('ENV')`; assigns gate/compressor controls | NAVIGATION + PARAMETER CONTEXT | Physical event path and firmware parity unverified |
| LFO | Page button calls `setPage('ECHO')`; assigns reused outputLevel/vibrato/humanize/retune | NAVIGATION ONLY / PARTIAL | No dedicated delay/echo parameter bank established |
| EDIT | Page button calls `setPage('EQ')`; assigns four EQ controls | NAVIGATION + PARAMETER CONTEXT | Physical event path and firmware parity unverified |
| GLO | Page button calls `setPage('MIDI')`; assigns inputGain/outputLevel/retune/vibrato | NAVIGATION ONLY / PARTIAL | No endpoint selection or dedicated MIDI parameter bank |
| HOME | Page button calls `setPage('HOME')`; assigns inputGain/outputLevel/retune/flex | NAVIGATION + PARAMETER CONTEXT | Physical event path unverified |
| ARP | Page button calls `setPage('ARP')` and displays NOT IMPLEMENTED YET | NAVIGATION ONLY / NOT IMPLEMENTED | No arpeggiator function |
| SEQ | Page button calls `setPage('SEQ')`; maps BPM/swing/length/loop; PLAY/STOP starts/stops sequence | NAVIGATION + PARTIAL SEQUENCER | Fixed in-source steps; no complete step editor |
| SAVE | Calls `saveUserPreset()`; writes selected user slot to `localStorage`, factory selection falls back to selected user slot (initial U1) | ACTION PATH PRESENT / SAFETY-DISCOVERABILITY GAP | No confirmation; not FM-1 persistent storage |
| PLAY/STOP | Starts/stops audio except on SEQ page, where it toggles sequence transport | ACTION PATH PRESENT | Browser audio transport; target audio/HAL path unverified |
| REC | Starts/stops MediaRecorder capture from Worklet capture bus | HOST-ONLY ACTION | Browser recording API; not a demonstrated firmware function |
| 27 keys | Pointer down sends Note On; pointer up/cancel/lost capture sends Note Off; blur/pagehide/hidden visibility release held notes | ACTION PATH PRESENT | Browser keyboard input only; physical FM-1 keys remain unverified |

### Test strength and evidence boundary

The registry contract tests are static source-contract tests. They check source patterns, mappings and presence of event handlers; they do not execute pointer/click events in a browser, validate audio output, exercise actual MIDI devices, or observe FM-1 hardware events. Therefore:
- **SOURCE-INSPECTED:** browser action paths listed above are visible in the pinned source.
- **CI-PROVEN:** static registry/source assertions pass on the exact PR head.
- **NOT PROVEN:** real browser interaction, audible behavior, MIDI device interoperability, firmware integration and physical FM-1 control delivery.
- **HARDWARE-PENDING:** all 19 chassis control groups.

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
