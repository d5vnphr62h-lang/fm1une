# FM Tune — firmware candidate screen and proposal disposition audit

Date: 2026-12-31
Repository: d5vnphr62h-lang/fm1une
Inspected source baseline: PR #61 documentation branch, WebPlayer source commit `ffd5f012deaa79870b1178dec15b81f0c488f816`
Current documentation branch head at audit start: `641885e9c770d34f17e02166da93b9a7ee2cceb0`
Status: SOURCE-INSPECTED / HISTORICAL-PROPOSAL RECONCILIATION / NOT A FIRMWARE CANDIDATE ACCEPTANCE

## 1. Executive finding

**The current repository does not contain a complete FM-1 firmware candidate with screen functionality.** It contains:
- a browser WebPlayer with a 240×240 canvas TFT simulation and a 1200×675 virtual control surface;
- a hardware-independent C firmware runtime adapter;
- an isolated PI32v2 probe app used by CI, which renders a diagnostic screen and reads basic inputs but deliberately outputs silence and does not link the FM Tune DSP/runtime;
- documentation defining the required firmware screen and feature-access contract.

The successful PI32v2 probe build is not a screen-feature implementation. The probe screen only identifies the probe and shows 27-key input state. It does not display live FM Tune pitch, correction, audio, preset or MIDI telemetry.

The current state therefore fails the firmware-screen acceptance gate. This is a source finding, not a physical hardware test.

## 2. Evidence and scope

Inspected at the stated source baseline:
- `web-player/index.html`, `web-player/app.js`, `web-player/style.css`;
- `firmware/README.md`;
- `firmware/portable/fm1_firmware_runtime.c` and `.h`;
- `docs/FEATURE_PARITY.md`;
- `docs/architecture/F1_FEATURE_ACCESS_AND_CONTROL_DISCOVERABILITY_AUDIT.md`;
- `docs/architecture/F1_SOURCE_VERIFIED_INVENTORY_2026-12-28.md`;
- `docs/architecture/FIRMWARE_FIRST_FEATURE_PARITY_PLAN.md`;
- `docs/architecture/fm1-target-integration-audit-2026-12-27.md`;
- `docs/architecture/fm1-f1-feature-registry-2026-12-28.json`;
- isolated probe source `ci/fm1-bringup/app.c`, its README and `fm1.toml`;
- repository PR titles/statuses for PRs #1–#61 as exposed by the repository API.

This audit distinguishes:
- **SOURCE-INSPECTED**: present in inspected source;
- **CI-PROVEN**: executed by CI on an identified commit;
- **SPECIFIED**: present as a documented proposal/contract;
- **PARTIAL**: only part of the proposal is implemented;
- **NOT IMPLEMENTED**: no implementation found in inspected candidate;
- **HARDWARE-PENDING**: requires physical FM-1 evidence;
- **UNRESOLVED**: insufficient evidence to call accepted, rejected or implemented.

The historical proposal review uses repository PR titles and relevant design/architecture documents. It is not a claim that every comment on every historical PR/issue has been exhaustively re-read.

## 3. Screen and display audit

### 3.1 What exists today

The WebPlayer has a 240×240 canvas in `web-player/index.html`. Its `drawTft()` routine displays:
- application/status and source type;
- input RMS bar and peak;
- detected pitch note and target note;
- detected F0 in Hz and cents deviation;
- confidence;
- key/root and scale;
- monitor and bypass states;
- algorithm mode.

This is a useful compact live overview, but it is a browser simulation. The physical FM-1 TFT driver and a firmware display renderer are not present in the portable runtime interface.

The isolated CI probe draws:
- app name and “ISOLATED TARGET BUILD”;
- “27-KEY INPUT MONITOR”;
- a 27-key visual state grid;
- “SILENT AUDIO / INPUT PROBE”.

It does not link or execute the FM Tune runtime, DSP, telemetry or product screen model.

### 3.2 Required display features versus current firmware source

| Requirement/proposal | Current firmware source evidence | Disposition |
|---|---|---|
| Native 240×240 display driver/render adapter | No display/HAL adapter in `firmware/portable`; probe uses upstream probe-only drawing calls | NOT IMPLEMENTED / HARDWARE-PENDING |
| Live detected note and target note | Runtime can filter pitch and calculate target/ratio; no screen telemetry model or renderer | PARTIAL core only; screen NOT IMPLEMENTED |
| F0 in Hz, cents, confidence/voicing | WebPlayer canvas shows these; runtime has pitch guard but no complete F0 estimator or display snapshot | PARTIAL / NOT IMPLEMENTED on firmware screen |
| Input RMS, peak and clipping | WebPlayer/worklet meters exist; portable runtime has no complete device audio meter pipeline | NOT IMPLEMENTED on firmware screen |
| Key/root and scale | Shared C scale context/quantization exists; no physical screen control route | PARTIAL |
| Monitor, bypass and audio route status | Browser controls exist; physical audio HAL is unverified | HARDWARE-PENDING / NOT IMPLEMENTED |
| MIDI IN and MIDI OUT independently | Protocol and host work exist in separate drafts; no proven firmware display/transport integration | NOT IMPLEMENTED / HARDWARE-PENDING |
| Preset number/name and unsaved marker | Browser has 12 factory + 4 user slots in localStorage; firmware persistent store absent | NOT IMPLEMENTED |
| Page name/position and consistent navigation | Specified in F1 discoverability audit; no firmware page/navigation model found | SPECIFIED / NOT IMPLEMENTED |
| Four visible KNOB1–KNOB4 assignments and values on every page | WebPlayer labels four knobs in browser DOM; firmware screen has no corresponding page model | SPECIFIED / NOT IMPLEMENTED |
| Focused parameter, value and unit | Not represented in portable runtime screen contract | NOT IMPLEMENTED |
| Control help/legend | Specified in F1 audit; no firmware implementation | SPECIFIED / NOT IMPLEMENTED |
| Visible HOST REQUIRED / NOT IMPLEMENTED / HARDWARE NOT VERIFIED states | Required by contract; no firmware status-page renderer | SPECIFIED / NOT IMPLEMENTED |
| Non-blocking diagnostics and error/connectivity view | WebPlayer diagnostic code exists; no firmware telemetry-to-screen path | PARTIAL host-only / NOT IMPLEMENTED on firmware |
| Screen remains usable without repurposing the 27 musical keys | Specified; physical event mapping not verified | SPECIFIED / HARDWARE-PENDING |

### 3.3 WebPlayer page audit

The WebPlayer defines HOME, PITCH, INPUT, ENV, EQ, FX, ECHO, SCALE, MIDI, ARP and SEQ parameter banks. However:
- the canvas `drawTft()` renders the same compact live overview regardless of selected page;
- page changes relabel the four browser knobs and update status text, but do not render a corresponding TFT page;
- INPUT maps KNOB1/2 and KNOB3/4 to only two unique parameters (input gain and output level);
- FX and ECHO reuse existing parameters instead of exposing dedicated complete effect/LFO banks;
- ARP explicitly reports NOT IMPLEMENTED;
- MIDI page knob assignments do not provide dedicated endpoint-selection controls;
- output route selection changes status text only and does not perform device routing.

Thus even the WebPlayer canvas is not a complete page-rendering reference for the proposed firmware UI. The DOM control surface exposes more context than the canvas.

## 4. Physical control and interaction audit

The documented semantic model requires:
- MASTER: always final output trim;
- SELECT: focus/navigation and confirm;
- PRESETS: browse slots, press to load;
- ALGORITHM: choose available algorithm;
- KNOB1–KNOB4: edit the four labelled parameters visible on the current page;
- OCT−/OCT+: musical target range only;
- page buttons: open named pages;
- HOME: return to live overview;
- SAVE: explicit user-slot save with confirmation;
- PLAY/STOP and REC: separate visible states;
- all 27 keys remain musical input, never menu navigation.

Current source evidence:
- these interactions exist in browser JavaScript/DOM to varying degrees;
- the F1 registry lists 19 physical control groups, but all physical mappings remain HARDWARE_PENDING;
- the isolated probe reads key/button/encoder states for diagnostics, but does not implement the FM Tune semantic control router;
- no firmware display/navigation controller connects the semantic model to physical controls.

Disposition: **SPECIFIED in documentation; browser paths SOURCE-INSPECTED; physical firmware implementation NOT PROVEN.**

## 5. Historical proposal reconciliation

| Proposal / workstream | Repository evidence | Audit disposition |
|---|---|---|
| Firmware-first, no reduced feature set versus WebPlayer (PR #24 and F1 contracts) | Detailed parity and discoverability documents exist | ACCEPTED AS ARCHITECTURE; not implemented as a complete firmware UI |
| 240×240 native screen with live pitch, target, Hz/cents, confidence, input/clipping, key/scale, preset, monitor/bypass and error/connectivity state | Firmware README and F1 contracts specify it; no firmware renderer | SPECIFIED; NOT IMPLEMENTED |
| Consistent page navigation, four knob labels/values, focused parameter and context help | F1 discoverability audit | SPECIFIED; NOT IMPLEMENTED |
| 27 physical keys remain musical | F1 contract and probe input monitor | SPECIFIED; probe only; physical mapping HARDWARE-PENDING |
| Source-aware MIDI, note ownership, panic, reconnect/resync, no echo | MIDI protocol and PRs #18–#23, #29–#30, #43, #55, #59 | PARTIAL / multiple Draft PRs; no complete target transport proof |
| Native iOS CoreMIDI bridge | PRs #37–#38 and #55 | DRAFT / host-side work; not firmware screen functionality |
| Multi-source live audio ingress | PR #25 and subsequent work | WebPlayer/host-side work; physical FM-1 audio path remains unverified |
| Quiet vocal tracking and separate output meters | PR #26; acceptance matrix includes RMS fixtures and meter semantics | PARTIAL; WebPlayer implementation does not prove target telemetry |
| YIN F0 estimator in portable C with JS/C parity | PRs #28 and #48–#54 and acceptance roadmap | IN PROGRESS / NOT IN PORTABLE FIRMWARE RUNTIME; target performance unproven |
| Shared pitch quantization, pitch slew, pitch guard, pitch shifter, dynamics and EQ | PRs #4–#8 and feature parity matrix | PARTIAL SHARED CORE; only a subset is currently shared and target-probe build does not link it |
| Output trim and peak protection | PR #8 remains open; parity matrix still marks output gain/ceiling Web-only | PARTIAL / NOT AT PARITY |
| Robot, telephone and feedback character effects | PR #32 proposal and parity matrix | NOT AT FIRMWARE PARITY; no target implementation evidenced |
| Reverb proposal (Schroeder reference; 8-channel FDN candidate) | Prior proposal discussion; no accepted implementation/PR found in reviewed repository state | UNRESOLVED / NOT IMPLEMENTED; do not treat as approved or silently discard |
| Preset library and 12 factory + 4 user slots | WebPlayer implementation and preset audit | WEBPLAYER IMPLEMENTED; firmware persistence NOT IMPLEMENTED; power-loss-safe format unverified |
| USB audio primary / WAV secondary source strategy | Product architecture and live audio target docs | ARCHITECTURE PROPOSAL; physical FM-1 USB audio host path not proven |
| Output routing via iOS/browser | PR #60 adds capability-aware WebPlayer status/routing behavior | HOST-SIDE / PARTIAL; must not be presented as firmware-controlled physical output routing |
| GarageBand integration / native AUv3 | Product architecture | LONG-TERM HOST PRODUCT; not a prerequisite for the FM-1 screen, not proven on device |
| Performance optimizations: move YIN out of critical audio callback, avoid per-sample log/pow, recalc coefficients only on change, measure pitch shifter | DSP realtime audit and roadmap | SPECIFIED; verify exact implementation and target profiling separately |
| Reverb/character FX and optional processing under resource budget | DSP proposal and parity docs | NOT ALL ACCEPTED; no implementation claim without code and test evidence |

### 5.1 Explicitly rejected or deferred proposals

No blanket rejection was found for the main screen/feature proposals. The following are explicitly constrained or deferred:
- 27 keys must not be repurposed as menu shortcuts.
- Browser/iOS output route selection must not be falsely represented as device-controlled routing; mark HOST CONTROLLED where applicable.
- Ordinary iOS Safari/Chrome Web MIDI is not to be claimed; native CoreMIDI bridge is a separate host workstream.
- GarageBand general MIDI output / full bidirectional DAW control is not claimed without device evidence.
- Physical USB audio, BLE-MIDI firmware, physical key mapping, display driver and recovery behavior remain hardware-pending.
- V3 native `.fwsc` package execution in the currently pinned emulator is blocked; do not substitute the WASM app emulator and call it native package verification.
- No firmware flash or release is authorized by this audit.

Other proposals (including reverb and some optional character effects) are **not evidenced as rejected**. They must remain unresolved/deferred until the owner records a decision.

## 6. Critical architecture gaps before screen implementation

1. **No firmware UI model:** no page/state machine, focus model, knob-assignment view model or help/legend model in the portable firmware adapter.
2. **No telemetry snapshot contract for the display:** no bounded, versioned snapshot carrying F0, note, target, cents, confidence, RMS, peak, clipping, bypass, monitor, MIDI states, preset and errors from the audio/control owners to the UI task.
3. **No display adapter/HAL:** no target-verified 240×240 display driver, refresh scheduling, clipping/dirty-region policy or input-to-render integration.
4. **No parameter registry-driven UI:** the documented registry is a WebPlayer feature/control registry; it does not yet generate the complete firmware screen/page model and labels.
5. **No verified physical event mapping:** the 19 control groups and 27 keys are not validated against real hardware event IDs and semantics.
6. **No target integration of the portable runtime:** successful CI probe is silent and does not compile/link the FM Tune runtime or DSP core.
7. **No screen acceptance tests:** current F1 registry tests are static contract tests, not target rendering tests, screenshot/golden tests, input interaction tests or physical display tests.

## 7. Required screen acceptance matrix

Before a firmware candidate can pass screen review, provide evidence for each:

| ID | Acceptance test | Required evidence |
|---|---|---|
| SCR-01 | 240×240 native display initializes at correct orientation and full usable area | target build plus physical non-destructive display observation |
| SCR-02 | HOME shows detected note, target, F0 Hz, cents and confidence/voicing | telemetry fixture + target render + physical observation |
| SCR-03 | Input level, peak and clipping state update without blocking audio | deterministic meter fixtures + timing evidence |
| SCR-04 | Monitor, bypass, source and output status are independent and truthful | state transition tests; host-controlled routes clearly labelled |
| SCR-05 | Every page has name/position and all four active knob labels/values | page-by-page golden render tests |
| SCR-06 | SELECT focus/confirm/edit and HOME/back navigation are discoverable | control-event tests and visible help legend |
| SCR-07 | Preset slot/name and unsaved state are visible; factory slots protected | storage round-trip tests and UI state tests |
| SCR-08 | MIDI IN and OUT states/errors are separately visible | transport state fixtures and reconnect tests |
| SCR-09 | Unsupported features show explicit unavailable/host-required state | registry-driven negative tests |
| SCR-10 | Diagnostic state does not obscure or repurpose the 27 musical keys | input ownership tests and physical layout validation |
| SCR-11 | Display refresh does not access mutable DSP state directly or block audio | concurrency review, snapshot ownership tests and target timing |
| SCR-12 | Error, panic, stop and reconnect states are visible and recover cleanly | state-machine tests plus hardware validation where applicable |

## 8. Required proposal ledger closure

Before the firmware feature candidate is called complete, every proposal should have one owner-approved status:
- ACCEPTED — implementation and acceptance test identified;
- IMPLEMENTED — source and tests prove it;
- DEFERRED — reason, dependency and revisit milestone recorded;
- REJECTED — explicit owner decision and reason;
- HOST-ONLY — host boundary and visible device UI status specified;
- HARDWARE-PENDING — exact physical evidence needed is listed.

The current repository does not yet contain a single consolidated proposal ledger covering all proposals and owner decisions. The table in this audit is a first reconciliation, not proof that all historical issue/PR discussion comments have been exhaustively captured.

## 9. Final audit verdict

- Firmware candidate screen completeness: **FAIL / NOT PRESENT**.
- WebPlayer compact TFT overview: **SOURCE-INSPECTED / PARTIAL**.
- Probe display: **CI-PROVEN probe diagnostic only**, not FM Tune UI.
- Firmware page/navigation/control-discoverability: **SPECIFIED, NOT IMPLEMENTED**.
- Full proposal reconciliation: **PARTIAL**; several proposals remain unresolved or host-side, and no consolidated owner-approved ledger exists.
- F0: NOT RUN.
- F1: IN PROGRESS / NOT PASSED.
- F2 portable runtime target integration: BLOCKED BY F0/F1 per current roadmap.
- No firmware flash, release, merge or licence change is authorized by this audit.

**Conclusion:** the screen has been considered at architecture/specification level, but it has not yet been implemented in the firmware candidate. The project has not lost the screen requirements in documentation; the implementation gap is real and must be closed before a firmware build can be called feature-complete.
