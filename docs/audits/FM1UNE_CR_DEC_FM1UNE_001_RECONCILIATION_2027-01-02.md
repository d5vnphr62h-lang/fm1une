# [CR-FM1UNE] CR-DEC-FM1UNE-001 — PR #77/#78 reconciliation and bounded PR #72 proposal

**Date:** 2027-01-02  
**Workstream:** CR-FM1UNE  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Audit branch:** `audit/fm1une-control-room-status-2027-01-02`  
**Audit starting HEAD:** `17e3f07dc90ad2625f9e38790c568035d8a4523d`  
**This is a documentation-only audit/proposal. No product code, registry, branch integration, PR state or firmware was changed.**

## 1. Control Room decision checked

Applied `CR-DEC-FM1UNE-001`, dated 2027-01-02:
- Central decision register: [moog55 issue #245 comment 8301767793](https://github.com/d5vnphr62h-lang/moog55/issues/245#issuecomment-8301767793)
- FM1UNE-specific disposition: [PR #77 comment 8301762031](https://github.com/d5vnphr62h-lang/fm1une/pull/77#issuecomment-8301762031)
- Related dispositions: [PR #78 comment 8301762485](https://github.com/d5vnphr62h-lang/fm1une/pull/78#issuecomment-8301762485) and [PR #76 comment 8301762918](https://github.com/d5vnphr62h-lang/fm1une/pull/76#issuecomment-8301762918).

Required work: reconcile Native iOS Host workflow evidence; audit #77/#78 ancestry and parameter mapping; return a bounded integration proposal for #72. Preserve Draft boundaries and no-merge/no-flash/no-release restrictions.

## 2. Current PR identities

| PR | Branch | Full HEAD | Base |
|---|---|---|---|
| #77 | `fix/midi-router-disconnect-resync-2027-01-02` | `d6187db9481a4584629780b17a5e237f03459dbb` | `main` `5234384030888fe8ec7c127a6da5972d382341a0` |
| #78 | `audit/parameter-registry-source-2027-01-02` | `ee0d1620071d2a386b037b17da2690dccecb0090` | `main` `5234384030888fe8ec7c127a6da5972d382341a0` |
| #72 | `integrate/fm1-ui-controller-current-main-2027-01-01` | `9b67f28647092b6826f9208fe1ba927671d0cb47` | `main` `5234384030888fe8ec7c127a6da5972d382341a0` |
| #76 | `audit/full-repo-interspecs-2027-01-02` | `50577c38a7263bc70c6ca40ed0d1f129ffc7fc2a` | `main` `5234384030888fe8ec7c127a6da5972d382341a0` |

All four PRs remain OPEN / DRAFT / unmerged at the time of this audit.

## 3. Native iOS Host run #53229692807 — corrected evidence

The workflow run metadata reports:
- Run #120, ID `53229692807`
- Workflow: `FM1UNE Native iOS Host`
- Event: `pull_request`
- PR head SHA in metadata: `d6187db9481a4584629780b17a5e237f03459dbb`
- Current run attempt: **2**
- Attempt 2 conclusion: **SUCCESS**

### Attempt history
- Attempt 1: run conclusion **FAILURE**; `swift-core-tests` was CANCELLED and `ios-simulator-build` was SUCCESS. The run-level failure therefore does not demonstrate a Swift test failure; the Swift job was cancelled.
- Attempt 2: both jobs completed SUCCESS:
  - `swift-core-tests`, job `164933219802`
  - `ios-simulator-build`, job `164933222319`

### Actual checkout SHA
The raw logs for both attempt-2 jobs show checkout of the synthetic PR merge commit:
`184f59d6b9c21e96220ee1ab4b0e684311e1e1aa`

The checkout message is:
`Merge d6187db9481a4584629780b17a5e237f03459dbb into 5234384030888fe8ec7c127a6da5972d382341a0`

The Swift job ran:
- `node --test web-player/tests/ios-native-host-bootstrap.test.mjs`: 3/3 PASS.
- `swift test --package-path ios/NativeHost`: 6/6 PASS.
- Xcode 16.4; Swift 6.1.2; macOS 15 arm64 runner.

The simulator job also completed SUCCESS on the same synthetic merge checkout.

### Corrected disposition
The previous statement that run #53229692807 proves an exact branch-HEAD checkout PASS is **incorrect**. The workflow metadata associates the PR head SHA, but the raw job logs prove that the jobs checked out synthetic merge SHA `184f59d6...`, not branch HEAD `d6187db...`.

Therefore:
- Native iOS Host PR validation on attempt 2: **PASS**, on synthetic merge checkout `184f59d6b9c21e96220ee1ab4b0e684311e1e1aa`.
- Attempt 1: **FAIL** at run level because one job was cancelled; simulator job succeeded.
- Native iOS Host validation on the exact branch HEAD `d6187db...`: **NOT-RUN / NOT-OBSERVED**.
- A push-event lookup for exact branch HEAD `d6187db...` returned only the isolated target bring-up workflow, not an iOS Native Host run.

This reconciles the older snapshot's FAIL with the newer attempt-2 SUCCESS: the attempts differ, and attempt 2 passed on the PR merge checkout. It does not justify calling the run exact-head evidence. The central decision's provisional PASS must be qualified accordingly.

## 4. PR ancestry — #68/#70/#77

GitHub compare results establish a linear consolidation chain:
- #68 HEAD `25d2faf9fe559e96bfd7b63603d2392dc46b7227` is an ancestor of #70.
- #70 HEAD `780173316404025a96f24963f154a22ee6f7030d` is an ancestor of #77.
- #70 is 34 commits ahead of #68, 0 behind.
- #77 is 5 commits ahead of #70, 0 behind.
- #77 is 39 commits ahead of #68, 0 behind.

The exact merge bases are the earlier PR heads:
- #68 → #70 merge base: `25d2faf9fe559e96bfd7b63603d2392dc46b7227`.
- #70 → #77 merge base: `780173316404025a96f24963f154a22ee6f7030d`.

This confirms #77 is not merely a parallel candidate: it descends from both #68 and #70 and adds the subsequent disconnect/resync work. **Keep #77 as the single consolidated MIDI review route. Do not separately integrate #68 or #70.** Preserve them as provenance only.

## 5. Branch topology and file overlap with #72

All three current branches (#72, #77, #78) are based on main, but they are mutually divergent:
- #72 vs #77: divergent; #77 side 117 commits ahead, #72 side 12 commits ahead of common main merge base.
- #72 vs #78: divergent; #78 side 6 commits ahead, #72 side 12 commits ahead of common main merge base.
- #77 and #78 are independent main-based branches; neither contains the other.

Changed-file overlap:
- #77 and #72 both modify `Makefile`; the UI controller source/header/tests are not present in #77's changed-file set.
- #78 and #72 have no changed-file path intersection in their current PR file sets.
- #77 and #78 both modify `.github/workflows/ci.yml` and `.github/workflows/fm1u-ci.yml`. Their workflow additions must be deliberately reconciled if ever combined; do not take either workflow file wholesale.

No merge-tree/conflict simulation was run. Textual conflict status is **NOT-RUN / NOT-OBSERVED**. Do not infer a conflict-free integration from file-path overlap alone.

## 6. PR #78 registry source audit versus #72 controller contract

### Registry identity
PR #78 adds:
- `schemas/fm1une-parameter-registry-candidate-2027-01-02.json`
- `docs/architecture/WEBPLAYER_PARAMETER_REGISTRY_SOURCE_AUDIT_2027-01-02.md`
- `web-player/tests/parameter-registry.test.mjs`

The registry identifies itself as:
- Version `0.1.0-draft`
- Status `source-derived-candidate-not-owner-approved`
- Source commit `5234384030888fe8ec7c127a6da5972d382341a0` (main baseline).

The candidate records 20 parameter IDs and source-backed conversion/CC facts. Its source-consistency test verifies the registry CC IDs/values against the current `CC` object in `web-player/app.js`. This is a useful source regression check, not firmware mapping or physical control acceptance.

### Confirmed mapping findings
The current WebPlayer CC object in #77 retains:
- CC 20 root; 21 scale; 22 retune; 23 flex; 24 humanize; 25 vibrato.
- CC 27 inputGain; 28 outputLevel; 29 bypass.
- CC 30 EQ high-pass; 31 low-mid; 32 presence; 33 air.
- CC 34 sequence BPM; 35 swing; 36 length; 37 loop.
- CC 26 is not defined.

No CC mapping is established for gate/compressor threshold/ratio/makeup controls. Do not invent CC numbers.

Important source distinctions:
- Scale index 3 (Minor Pentatonic) exists in the factory preset/UI state domain, but the current MIDI CC 21 path accepts/transmits only 0–2. The #72 test descriptor also caps scale at 2. UI range and MIDI transport range must be modelled separately; a single descriptor range must not silently erase the local-only fourth scale.
- Flex (CC 23) is a WebPlayer Worklet policy; the audit finds no matching firmware runtime parameter.
- Humanize/vibrato (CC 24/25) are stored/transmitted but have no active audible DSP effect; firmware implementation is absent.
- Output level (CC 28) is a WebPlayer output-path control, not proven firmware parity.
- Input gain, dynamics, EQ and sequence primitives exist in shared C, but firmware UI/MIDI bindings are not established by the audit.
- Bypass (CC 29), algorithm, feedback, monitor, target-note, preset identity and sequence transport are state/command domains, not ordinary members of the 20-parameter numeric registry.

### Stale source-context field
The candidate registry records `port_selection_on_main: "all inputs, first output"` and identifies main `5234384...` as its source. PR #77 changes the WebPlayer integration to expose independent MIDI input and output selectors, retaining AUTO SAFE output selection when no explicit output is chosen. Therefore this registry field is stale relative to the consolidated #77 candidate. The CC mapping itself remains source-consistent; the port-selection statement does not.

### #72 does not yet consume a production registry
PR #72 adds the portable controller API and a test-local fixture in `firmware/tests/test_fm1_ui_controller.c`. The fixture defines:
- 11 page IDs and four knob slots;
- 20 parameter descriptors;
- page/knob assignments;
- availability flags and service capability flags.

No production `Fm1UiRegistry` instance/source file is present in the #72 changed-file set. The test fixture is not a production binding.

The test fixture's current availability/range assumptions need reconciliation:
- `outputLevel` is marked `FM1_UI_AVAIL_SUPPORTED`, while the source audit classifies it as WebPlayer-only.
- `flex` is marked `FM1_UI_AVAIL_SUPPORTED`, while the source audit finds no matching firmware runtime parameter.
- `humanize` and `vibrato` are marked `HOST_ONLY`, but their active audible DSP effect is not implemented; the product should distinguish “stored/host-visible” from “audible processing implemented”.
- `scale` is limited to 0–2 in the C fixture although the source audit identifies local index 3; MIDI CC 21 must remain 0–2. These are separate domains.
- Other descriptors are marked supported even where the source audit says the shared C primitive exists but firmware UI/control binding remains unverified. Such descriptors must not be interpreted as physical FM-1 acceptance.

The #72 test fixture maps pages as follows:
- HOME: inputGain, outputLevel, retune, flex.
- PITCH: retune, flex, humanize, vibrato.
- INPUT: inputGain, outputLevel.
- ENV: gateThreshold, compThreshold, compRatio, compMakeup.
- EQ: eqHighpass, eqLowMid, eqPresence, eqAir.
- FX/ECHO: no parameter slots assigned.
- SCALE: root, scale, retune, flex.
- MIDI: no parameter slots assigned.
- ARP: no parameter slots assigned.
- SEQ: seqBpm, seqSwing, seqLength, seqLoop.

This is test-fixture page mapping, not a confirmed physical FM-1 panel mapping.

The test fixture also sets `midi_endpoint_select=0`, so endpoint-selection capability is disabled in its current registry. PR #77's independent input/output selectors are WebPlayer host behaviour; they do not prove that the portable C controller is wired to native endpoint services.

## 7. Bounded integration proposal for PR #72

**Recommendation: do not merge or stack #77/#78 into #72 now. Keep all three Draft candidates independent until the following bounded adapter work is approved.**

### Proposed scope
Create a separate follow-up branch from exact PR #72 HEAD `9b67f28647092b6826f9208fe1ba927671d0cb47`, after Control Room approval, to add a production registry adapter and parity tests only. Do not alter MIDI router, CoreMIDI host, DSP algorithms, preset payloads or physical mappings.

1. Add a production `Fm1UiRegistry` instance/page map for the 11 portable UI pages. Move the current test-local page/parameter fixture into a shared production registry source, then have tests consume that same object.
2. Keep the 20 parameter IDs stable, but correct availability metadata from the source audit. Use `HOST_ONLY`, `NOT_IMPLEMENTED` and `HARDWARE_PENDING` accurately; do not mark a primitive as physically supported solely because a shared C DSP function exists.
3. Represent scale's UI/local range (0–3) separately from its MIDI CC 21 transport range (0–2). Add explicit conversion/round-trip tests that prove index 3 is local-only and never encoded as an invalid CC value.
4. Keep CC assignments and MIDI transport policy in a distinct mapping layer. The UI registry should not claim a physical FM-1 CC profile; mark the current mapping as WebPlayer project profile only.
5. Keep bypass, algorithm, feedback, monitor, target-note, preset identity and transport as typed action/state domains rather than forcing them into the numeric parameter table.
6. Keep MIDI endpoint selection capability disabled until a real service adapter maps the portable controller action to #77's input/output endpoint lifecycle and handles disconnect/generation changes. Do not infer endpoint pairing from `profileId` or names.
7. Add tests that compare the production C registry against the source-derived JSON candidate for stable IDs, ranges, defaults, availability and page/knob bindings. Add explicit exceptions for WebPlayer-only/local-only values and no-CC values. The test must fail on unreviewed drift.
8. Update the JSON candidate's source-context and port-selection statement only after a new audit against #77 exact source; do not silently edit the candidate on #78 or promote it to approved status.

### Integration order
- First, complete the source mapping reconciliation and obtain a Control Room decision on the corrected registry semantics.
- Second, prepare the bounded #72 adapter branch from #72 exact HEAD.
- Third, reconcile #77's and #72's `Makefile` changes and run all native C/UI/MIDI tests on the combined candidate.
- Fourth, reconcile the shared CI workflow edits from #77 and #78 if #78 is later brought into the same integration line.
- Fifth, prove browser/native-host and C registry parity; only then consider a later firmware-target integration gate.

### Acceptance criteria for a future adapter candidate
- One production registry instance is used by runtime adapter and tests; no duplicate test-only table.
- All 20 parameter IDs have explicit, source-backed range/default/availability.
- Scale local range 0–3 and MIDI range 0–2 are separately validated.
- WebPlayer-only, not-implemented, hardware-pending and supported states are distinguishable.
- No unsupported CC numbers or physical FM-1 mappings are invented.
- Endpoint-selection actions remain disabled until a real endpoint service adapter exists.
- Page/knob map is source-backed and clearly labelled as portable UI contract, not physical panel acceptance.
- Exact-head C, WebPlayer, CodeQL and relevant target checks pass; physical tests remain separately reported as NOT-RUN until actually performed.

## 8. Validation and evidence boundaries

### PR #77 exact branch head
Existing recorded exact-head runs:
- WebPlayer CI `53229692669`: PASS.
- WebPlayer checks/native C suite `53229692690`: PASS.
- CodeQL `53229692678`: PASS.
- Isolated PI32v2 probe `53229692654`: PASS for the isolated probe only.

Native iOS Host run #53229692807 is PASS only on synthetic merge checkout `184f59d6...` for attempt 2; exact branch-head native host checkout is NOT-RUN / NOT-OBSERVED. Attempt 1 run-level FAILURE included a cancelled Swift job.

### PR #78 exact branch head
- WebPlayer CI `53230214573`: PASS.
- WebPlayer checks `53230214537`: PASS.
- Isolated PI32v2 probe `53230214584`: PASS (probe only).
- CodeQL `53230214585`: PASS.
These establish source/repository consistency on `ee0d162...`, not firmware registry approval or physical mapping.

### PR #72 exact branch head
- WebPlayer CI `53195993244`: PASS.
- WebPlayer checks `53195993168`: PASS.
- CodeQL `53195993171`: PASS.
- Isolated PI32v2 probe `53195993119`: PASS (probe only).
All four run metadata records identify head SHA `9b67f28647092b6826f9208fe1ba927671d0cb47`. These results validate the current pure portable-controller candidate and repository checks, not a production registry binding or physical FM-1 control mapping.

### NOT-RUN / NOT-OBSERVED
- NOT-RUN: merge-tree simulation or conflict-resolution test among #72/#77/#78.
- NOT-RUN: combined #72 + #77 + #78 branch test suite.
- NOT-RUN: production registry-to-controller runtime binding.
- NOT-RUN: physical FM-1 panel/control mapping, endpoint selection, USB/BLE enumeration and hardware acceptance.
- NOT-RUN: full FM Tune runtime linked against actual FM-1 target HAL/toolchain.
- NOT-OBSERVED: approved parameter registry or physical MIDI CC map.
- NOT-OBSERVED: end-to-end DAW/GarageBand acceptance.

## 9. Disposition requested

1. Record the Native iOS Host result as attempt-2 PASS on synthetic merge SHA `184f59d6...`; attempt 1 failed at run level due to a cancelled Swift job. Remove the unsupported claim that the workflow directly tested #77 branch HEAD.
2. Accept #77 as the single consolidated MIDI review route; keep #68/#70 provenance-only.
3. Keep #78 a separate unapproved registry candidate. Its current `port_selection_on_main` field must be refreshed against #77 before any use.
4. Approve or amend the bounded #72 adapter proposal before implementation. Until then, #72 remains a portable controller state-machine candidate with test-local registry fixture only.
5. Keep #77, #78, #72 Draft; no merge, flash, release or deployment is authorized.

**Status:** source/ancestry audit COMPLETE; bounded integration proposal SUBMITTED; implementation of the proposed #72 adapter NOT-RUN pending Control Room disposition.
