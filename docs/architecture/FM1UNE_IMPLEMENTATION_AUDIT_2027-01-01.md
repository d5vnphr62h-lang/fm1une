# FM1UNE implementation and scope audit

Date: 2027-01-01
Repository: `d5vnphr62h-lang/fm1une`
Audit baseline: `main` at `5234384030888fe8ec7c127a6da5972d382341a0`
Integration candidate: `integrate/fm1-ios-native-host-2027-01-01`
Status: owner-requested audit; Draft candidate only. No merge, flash, release or license change.

## 1. Audit method

This audit separates four evidence states:

- **Implemented and tested** — present in the inspected source and covered by tests on the cited exact commit.
- **Implemented on a draft branch** — source exists, but is not in `main`; it is not a shipped capability.
- **Required / incomplete** — part of the firmware-first product or acceptance contract and not yet proven complete.
- **Explicitly excluded / host-only** — deliberately outside the physical firmware requirement, or restricted by a documented boundary. Such items must not remain as firmware implementation blockers.

A green host/CI test does not prove a physical FM-1 path, an iPhone CoreMIDI session, real-time target performance, or a flashable firmware package.

## 2. Executive status

| Gate / area | Status | Evidence and remaining work |
|---|---|---|
| F0 — hardware/recovery baseline | **NOT PASSED** | No independently reviewed hardware identity, verified stock backup and recovery procedure, or flash-layout/bootloader evidence is recorded in this audit. No firmware write is authorized. |
| F1 — feature inventory and parity | **IN PROGRESS** | PR #61 contains a detailed source-inspected matrix and registry candidate, but it is Draft, based on a dated source snapshot and not frozen as an owner-approved contract. Physical control mappings remain unverified. |
| F2 — portable core | **PARTIAL** | Portable C DSP/runtime APIs and host tests exist. Detector, output/effects and MIDI changes are split across Draft PRs. Parameter registry, full event/state model and reconnect RESYNC are not complete in current main. |
| F3 — physical firmware integration | **NOT STARTED / HARDWARE-PENDING** | No verified FM-1 HAL path connects the portable runtime to physical audio, keys, encoders, buttons and display. |
| F4 — parity verification | **PARTIAL** | Detector C/JS parity and component tests are candidates. There is no complete generated F1 parity report across every shared feature and no target/physical parity evidence. |
| F5 — USB/BLE transport | **NOT PASSED** | Browser and native host adapters have host tests/candidates. Custom firmware USB/BLE transport and physical captures/reconnect tests remain unverified. |
| F6 — iPhone native host | **INTEGRATION CANDIDATE** | Native Swift/CoreMIDI scaffold was built and tested on PR #38's exact head. Its original JS contract did not match PR #67. This integration branch ports the host and adds an adapter for its actual injected-object API; fresh combined CI is required. |
| F7 — DAW/GarageBand | **NOT PASSED** | No physical iPhone/FM-1 GarageBand acceptance evidence. General GarageBand MIDI output back to FM-1 must not be assumed. |
| F8 — release/flash | **BLOCKED / NOT AUTHORIZED** | Requires F0–F7 evidence, exact binary hash, recovery plan, target resource measurements and explicit owner approval. |

## 3. Implemented capabilities and evidence

### 3.1 WebPlayer and browser DSP

- Current `main` has microphone and audio-file ingress, Web Audio/AudioWorklet processing, monitor/record buses, browser recording, bypass, feedback and UI control paths.
- Portable C/WASM APIs exist for pitch guard/ratio, pitch shifting, dynamics and EQ. Their existence does not prove that the physical FM-1 audio callback invokes them.
- Browser pitch estimation has been implemented in JavaScript. The selected decimated C/YIN implementation and matching Worklet path are candidates in PR #65, not current-main code.
- PR #63 selectively ports output ceiling/trim and character/effects components with native tests. It is an independent Draft candidate, not integrated into current main.
- The current WebPlayer is therefore a functional browser implementation with a partially portable DSP core, not a proven physical FM-1 firmware product.

### 3.2 F0 detector

- PR #64 adds a decimated YIN C/firmware-runtime entry point, FIR anti-aliasing and tests for 65 Hz at 44.1/48 kHz, harmonic cases and RMS gating.
- PR #65 includes the PR #64 branch state and adds matching Worklet detector behavior and C/JS fixtures. It is the combined detector candidate; PR #64 is not a second sequential integration step.
- The existing public base YIN API remains unchanged. The decimated API has a caller-owned 16 KiB workspace and a 4096-sample input contract.
- **Still required:** prove that the decimated detector is scheduled outside the audio callback and connected to the actual firmware audio/analysis path; measure target WCET/RAM and real-time behavior. CI parity is not physical audio validation.

### 3.3 Output and effects

- PR #63 selectively ports shared output protection and character DSP components from older branches, with native tests and CI.
- **Still required:** integrate these components into one authoritative portable runtime signal graph, verify stage order and bypass semantics against the Worklet, and measure target CPU/RAM. A standalone tested module is not proof of an integrated output path.

### 3.4 MIDI and source ownership

- PR #67 adds a WebPlayer source-aware router: ownership is keyed by source port, channel and note; disconnect releases only notes from that source; channel-mode CCs are filtered; paired exact-byte echo suppression is bounded; ambiguous outputs are not guessed.
- The PR #67 branch includes PR #66's isolated bridge/router components. PR #66 is not a second sequential merge.
- PR #69 selectively ports PR #16's firmware MIDI router and pitch-profile modules onto the PR #68 integration baseline. The new router owner table and firmware runtime held-note table both key ownership by source + channel + note; parsed Note On/Off updates the router owner table, and CC120/CC123 release is source/channel-scoped. The portable profile runtime includes Smooth/Edge, source range, tracking, detune, octave/note bypass masks, MIDI Target and transpose. PR #69 adds native regression coverage for same-note cross-channel/source ownership, channel-specific All Notes Off, queue overflow and profile controls. This remains a Draft host-build candidate until exact-head CI and review pass; it is not in main and is not physical target validation.
- **Still required:** integrate stable semantic parameter IDs, state snapshots/revisions/RESYNC and no-echo behavior; connect USB/BLE HAL producers and disconnect cleanup; validate target queue concurrency/atomicity and resource costs; physically verify independent input/output selection with multiple connected endpoints. PR #68 now adds separate WebPlayer MIDI IN and MIDI OUT selectors, while retaining the safe automatic fallback.
- The current iOS host scaffold does not provide a verified input/output pair ID. The WebPlayer accepts a lone output, but deliberately leaves output unset when multiple outputs are ambiguous. It must not infer pairing from the persistent Auto Learn profile ID.

### 3.5 Native iOS/CoreMIDI

- PR #38 contains an XcodeGen iOS host, WKWebView bootstrap, Swift CoreMIDI service, MIDI 1.0 UMP validation and Node/Swift tests.
- PR #38 recorded a successful Swift core test and iOS Simulator build on exact head `79d8b37a7b7027cc76ba58dc18b68bc2226bac4e`. This is evidence for that branch/head only.
- **Critical integration defect found in this audit:** PR #38 uses an injected `window.fm1MidiBridge` object with Promise-based `requestAccess`/`send` and registered callbacks; PR #67 originally expected a raw `webkit.messageHandlers.fm1Midi.postMessage` envelope and a separate `receive` dispatcher. Those contracts were incompatible.
- This integration branch adds adapter support for the actual PR #38 object contract, tests incoming events, state changes and asynchronous send failures, and ports the native host scaffold. It also tightens native origin/path, request-shape, message-size and send-rate validation.
- **Still required:** fresh combined Swift/Simulator/WebPlayer/CodeQL CI; signed or locally installed app build; physical iPhone USB-C and BLE MIDI tests; lifecycle/background/reconnect tests; microphone/AudioWorklet coexistence. No device test is claimed. Deployment dependency: the host defaults to the production GitHub Pages URL but now reads a scoped HTTPS URL from `FM1UNEWebPlayerURL` in Info.plist, with exact origin/path validation. Pages currently deploys only from `main`; because PR #68 is unmerged, the default URL does not yet serve this candidate's adapter. Before end-to-end iPhone testing, set the build key to an approved secure branch preview or provide bundled WebPlayer assets.

### 3.6 Feature and control surface

The source-inspected F1 matrix in PR #61 is useful baseline evidence, but remains Draft and needs reconciliation with current code. Known incomplete browser-visible features include:

- ARP: page exists but explicitly says not implemented.
- SEQ: basic timing/transport exists, but steps are a fixed in-source array; FX markers are metadata, not executed effects.
- FX/ECHO: current page mappings reuse existing controls and do not establish complete dedicated effect parameter banks.
- SAVE: browser user slots use localStorage; factory selection can fall back to a user slot and the flow lacks a sufficiently clear confirmation. This is not FM-1 internal preset persistence.
- MIDI: PR #68 adds independent WebPlayer IN/OUT selectors and safe output fallback. Full firmware state-sync/resync and physical multi-endpoint validation remain open.
- Auto Learn: behavior tests exist on PR #35/#36 branches, but the Auto Learn feature is not present in the current-main `app.js` inspected for PR #67. It has not been explicitly excluded by the owner and must remain an unresolved product-scope item, not be marked done.

All 19 physical chassis control groups and the 27-key input path remain hardware-pending. The 27 keys are musical Note On/Off input only and must never be repurposed as menu shortcuts.

## 4. Explicit exclusions and correct dispositions

These are not physical firmware implementation blockers:

1. **Browser-only host functions:** audio-file input, MediaRecorder recording, browser speaker-monitor gating and browser-only feedback/character processing may remain host-only unless a later owner-approved requirement assigns them a firmware counterpart. They must remain accurately labelled in the WebPlayer and parity registry.
2. **Audio output-device selection:** the browser cannot promise arbitrary speaker/Bluetooth sink selection. Use an honest OS/system-route indicator; do not claim that a WebPlayer selector changes the hardware sink.
3. **iOS bridge v1:** SysEx, firmware update, flashing and arbitrary device configuration are excluded. The bridge is MIDI 1.0 channel-voice control only.
4. **Physical 27-key keyboard:** keys remain musical input only, never menu or Auto Learn shortcuts.
5. **Unverified stock V16 mappings:** do not assume CC70–93, CC7 master, multitimbral behavior or triple-port topology without observed traces.
6. **GarageBand reverse path:** FM-1-to-GarageBand controller input can be tested; arbitrary GarageBand-to-FM-1 MIDI output is not a committed capability until a supported route is demonstrated.
7. **Project boundaries:** no Moog55 or Roland S-760 implementation changes in this repository audit.
8. **Governance:** no PR merge, firmware flash, release/deployment or license change is implied.

## 5. Required work still open

Priority order:

1. **Finish and validate native iOS integration.** Run the combined PR candidate through WebPlayer CI, CodeQL, Swift tests and iOS Simulator build. Resolve any failures before treating the host as integrated. Then configure `FM1UNEWebPlayerURL` to an approved secure branch preview or provide bundled WebPlayer assets; the default production Pages URL cannot serve an unmerged branch.
2. **F1 owner-approved registry.** Reconcile PR #61's registry/matrix against current main and current candidate branches; freeze feature IDs, defaults, ranges, ownership, host-only dispositions and acceptance evidence. Do not silently drop ARP, Auto Learn, SEQ or FX/ECHO.
3. **Firmware runtime wiring.** Connect the selected decimated detector, pitch shifter, dynamics, EQ, output protection and approved effects to a single bounded audio-block path. Keep analysis outside the render callback.
4. **Target budgets and scheduling.** Measure detector/runtime RAM, stack, CPU/WCET, queue capacity, ISR/atomic behavior and audio deadlines on the actual target toolchain. Host ABI sizes are not target measurements.
5. **Firmware MIDI/state layer.** PR #69 now ports the portable MIDI router and pitch-profile runtime with source + channel + note ownership, channel-scoped CC120/CC123 and overflow panic. Remaining work: integrate stable semantic parameter IDs, state snapshots/revisions/RESYNC and no-echo behavior; connect USB/BLE HAL producers and disconnect cleanup; validate target queue concurrency/atomicity and resource costs. The Smooth/Edge, source-range, tracking, detune, bypass-mask, MIDI-target and transpose controls are now host-side candidates, pending F1 owner approval and parity review.
6. **WebPlayer MIDI UX.** Explicit independent MIDI IN/OUT selectors are now added in PR #68, with an ALL INPUTS option and a safe AUTO output mode. Verify the selectors against real multi-endpoint USB/BLE devices; reconcile Auto Learn from PR #35/#36 if it remains in scope.
7. **Complete F1 UI parity.** Resolve ARP, full sequencer editing, FX/ECHO semantics, preset-save confirmation/persistence boundary, and reachable 240×240 firmware pages. Do not claim physical control mappings until observed.
8. **F0 and physical transport.** Record hardware revision, stock V16 baseline, verified backup and recovery procedure. Separately test USB-MIDI and BLE-MIDI IN/OUT, disconnect/reconnect, same-note source ownership and audio coexistence.
9. **F7/F8 gates.** Test supported DAW directions, then complete independent review and binary/hash/recovery evidence. Flash only after explicit owner approval.

## 6. Draft PR relationship map

| PR | Role | Audit disposition |
|---|---|---|
| #63 | Output protection and character/effects components | Independent candidate; keep for review/integration. |
| #64 | Decimated C/firmware YIN slice | **Closed as superseded** by #65 on 2027-01-01; do not merge separately. |
| #65 | Combined decimated C/firmware + Worklet parity | Selected detector candidate; keep Draft pending exact-head CI/review. |
| #66 | Isolated native bridge/router JS components | **Closed as superseded** by #67 on 2027-01-01; do not merge separately. |
| #67 | WebPlayer MIDI app wiring and source ownership | Included as parent candidate in this integration branch. |
| #68 | #67 plus the native iOS host scaffold and bridge-contract reconciliation | Native iOS integration candidate; keep Draft pending CI and review. |
| #69 | Selective PR #16 firmware MIDI router/pitch-profile port, based on #68 | Channel-safe portable firmware candidate; keep Draft pending exact-head CI and review. |
| #38 | Earlier native host scaffold, stacked on old #37 | Source reused selectively here; old stack can be closed once #68 is green and reviewed. |
| #37 | Earlier JS bridge contract, superseded by the reconciled adapter | Do not merge as a separate stack once #68 is green and reviewed. |
| #55 / #59 | Earlier divergent/overlapping MIDI bridge and ownership approaches | **Closed as superseded** by #67 on 2027-01-01; physical MIDI validation remains open. |
| #49 | Benchmark evidence for selected decimated YIN | Keep as supporting benchmark evidence. |
| #50 / #51 / #53 / #54 | Alternative lag-bounded YIN experiment/reference chain | **Closed as unselected alternatives** on 2027-01-01; retain benchmark/parity results as research evidence only. |
| #16 | Broad pitch-profile and portable firmware MIDI candidate | Keep open as source for still-required firmware/profile features; selective port only. |
| #35 / #36 | Auto Learn behavior/test candidate | Keep open; not integrated in current main and not explicitly excluded. |
| #41 / #43 / #61 / #62 | Portable-core, MIDI contract, F1 matrix and integration audit documentation | Keep as review/reference until their findings are reconciled into the owner-approved baseline. |

## 7. Closure policy

After the combined integration candidate has green exact-head CI:

- **Completed:** close #50, #51, #53 and #54 as unselected lag-bounded detector alternatives; their benchmark findings remain research evidence.
- **Completed:** close #64 and #66 as implementation slices superseded by #65 and #67 respectively.
- **Completed:** close #55 and #59 as replaced by the source-aware app-wired MIDI candidate.
- **Pending combined CI:** close #37 and #38 after PR #68 passes its exact-head native host and WebPlayer checks.
- PR #16 remains open as the original source/reference until PR #69 is reviewed and all non-ported feature/UI material is reconciled; do not close it merely because the portable MIDI/profile slice has been ported.
- Do not close #35, #36, #41, #43, #49, #61 or #62 until their remaining feature, test or contract content is either ported, explicitly excluded by owner decision, or recorded as superseded with evidence.

No closure is a merge. All replacement work remains Draft until owner review. No physical validation is inferred from CI.
