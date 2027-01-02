# [CR-FM1UNE] First status and Control Room handoff — 2027-01-02

## Workstream and repository
- Workstream: CR-FM1UNE
- Project: FM Tune / FM1UNE (independent product; not M55 or Roland S-760)
- Repository: `d5vnphr62h-lang/fm1une`
- Baseline branch: `main`
- Baseline full HEAD: `5234384030888fe8ec7c127a6da5972d382341a0`
- Handoff branch: `audit/fm1une-control-room-status-2027-01-02`
- Handoff branch base: `5234384030888fe8ec7c127a6da5972d382341a0`
- PR: none created; this is a documentation-only handoff branch.

## Control Room decisions checked
1. Owner-issued “CONTROL ROOM — CENTRAAL WERK- EN COMMUNICATIEBESLUIT”, effective 2027-01-02, supplied in this workshop.
2. Current M55 Control Room action plan on branch `audit/control-room-action-plan-2027-01-02`, full HEAD `41401d43882e0364cca23f3c2405b074bf38c73b`, as identified by central issue #245.
3. `docs/audit/MOOG_CONTROL_ROOM_WORKSHOP_STATUS_2027-01-02.md` on that action-plan branch (snapshot approximately 05:51 UTC).
4. Central intake and decision log: [moog55 issue #245](https://github.com/d5vnphr62h-lang/moog55/issues/245), checked through the latest comments returned at 2027-01-02 07:22 UTC.
5. Relevant Control Room rules: FM1UNE remains a separate product; InterSpecs is a neutral contract/evidence repository only; exact branch/HEAD and exact test SHA must be recorded; no merges, flashes, releases/deployments, licence changes or persistent data changes without explicit owner approval.

No FM1UNE-specific decision code was found in the central issue comments checked. M55-specific decisions are not treated as FM1UNE product decisions.

## Current task and authority
This is the mandatory first status and governance handoff. The current task is to establish the exact repository/PR state, reconcile the stale #68/#70 overlap finding against newer consolidated work, and identify evidence conflicts before choosing further implementation.

Authority is limited to read-only audit and documentation-only reporting. No product code, DSP, firmware, runtime mappings, preset data, or hardware state is changed. No merge, flash, release, deployment, branch deletion or licence change is authorized or performed.

## Current repository and PR topology

### Main baseline
- `main`: `5234384030888fe8ec7c127a6da5972d382341a0`.
- Repository default branch: `main`.
- Main's recorded successful baseline checks from the prior audit remain baseline evidence only; they do not prove any open PR branch is integrated.

### Consolidated MIDI candidate — PR #77
- PR: [#77 — Consolidate native MIDI host, firmware router and disconnect resync](https://github.com/d5vnphr62h-lang/fm1une/pull/77)
- State: OPEN / DRAFT / unmerged.
- Branch: `fix/midi-router-disconnect-resync-2027-01-02`
- Full HEAD: `d6187db9481a4584629780b17a5e237f03459dbb`
- Base: `main` at `5234384030888fe8ec7c127a6da5972d382341a0`
- Scope: consolidated native iOS CoreMIDI/WKWebView host, source-aware WebPlayer bridge/router, portable C MIDI parser/router, source/channel/note ownership, and disconnect/overflow resynchronization tests.
- Exact-head workflows independently retrieved for `d6187db9481a4584629780b17a5e237f03459dbb`:
  - FM1U WebPlayer CI, run `53229692669`: PASS.
  - FM1U WebPlayer checks/native C suite, run `53229692690`: PASS.
  - CodeQL, run `53229692678`: PASS.
  - Isolated PI32v2 target probe, run `53229692654`: PASS for the isolated probe only; NOT evidence of a complete FM Tune firmware target build.
  - Native iOS Host, run `53229692807`: PASS (Swift tests and simulator build as described by the PR workflow).
- Physical iPhone/FM-1 MIDI, USB/BLE enumeration, live hardware disconnect/reconnect, full target-HAL/DSP integration and end-to-end physical acceptance: NOT-RUN / NOT-OBSERVED.
- Important correction: the Control Room workshop snapshot lists Native iOS Host as FAIL for PR #77, but the currently fetched exact-SHA workflow run `53229692807` is completed with conclusion SUCCESS and head SHA exactly `d6187db9481a4584629780b17a5e237f03459dbb`. Treat the snapshot's FAIL as stale or unresolved until its underlying failure/run is identified; the retrieved exact-head run is the stronger current record. No failure is silently erased.

### Parameter registry audit — PR #78
- PR: [#78 — Reconcile WebPlayer parameter registry and MIDI CC semantics](https://github.com/d5vnphr62h-lang/fm1une/pull/78)
- State: OPEN / DRAFT / unmerged.
- Branch: `audit/parameter-registry-source-2027-01-02`
- Full HEAD: `ee0d1620071d2a386b037b17da2690dccecb0090`
- Base: `main` at `5234384030888fe8ec7c127a6da5972d382341a0`
- Scope: source audit, corrected MIDI protocol documentation, explicitly unapproved parameter-registry candidate, and source-consistency test against the current WebPlayer CC table.
- Exact-head workflows:
  - FM1U WebPlayer CI, run `53230214573`: PASS.
  - FM1U WebPlayer checks, run `53230214537`: PASS.
  - Isolated PI32v2 target probe, run `53230214584`: PASS (probe only).
  - CodeQL, run `53230214585`: PASS.
- Evidence establishes source consistency with current WebPlayer CC definitions, not an owner-approved firmware registry, physical FM-1 mapping, or complete runtime parity.
- Source findings include CC 30 = EQ high-pass (not preset), CC 31–33 EQ, CC 34–37 sequencer controls, CC 27/28 input/output levels, CC 29 bidirectional bypass; Scale index 3 Minor Pentatonic remains local-only over the current CC 21 profile; Humanize/vibrato are stored/transmitted but have no active audible DSP effect according to the PR audit.

### Earlier MIDI PRs — #68 and #70
- PR #68 HEAD: `25d2faf9fe559e96bfd7b63603d2392dc46b7227`, branch `integrate/fm1-ios-native-host-2027-01-01`.
- PR #70 HEAD: `780173316404025a96f24963f154a22ee6f7030d`, branch `integrate/fm1-firmware-midi-channel-ownership-2027-01-01`.
- Both remain OPEN / DRAFT / unmerged.
- Their own descriptions now explicitly state that their candidate work has been consolidated into PR #77 and that they must not be integrated independently while #77 is under review.
- Therefore the earlier “compare #68 and #70 before choosing an integration path” action is superseded as an integration-topology choice by the consolidated #77 candidate. Source review may still inspect provenance and ensure all relevant behaviour is present, but no duplicate integration of #68/#70 is proposed.

### Audit and UI/state proposals
- PR #76: OPEN / DRAFT, documentation-only full repository/Interspecs audit; branch `audit/full-repo-interspecs-2027-01-02`, HEAD `50577c38a7263bc70c6ca40ed0d1f129ffc7fc2a`, base main `5234384030888fe8ec7c127a6da5972d382341a0`. Exact-head WebPlayer checks run `53230557522`, WebPlayer CI `53230557541`, isolated target probe `53230557636`, CodeQL `53230557524`: all PASS. The target run remains probe-only.
- PR #72: OPEN / DRAFT portable C UI controller/state machine candidate; not yet accepted as product UI/parameter integration.
- PRs #73–#75: OPEN / DRAFT audit/feature-inventory/state-synchronization design material. Their contracts remain proposals until reconciled with the actual parameter registry and product runtime.
- PR #77 and #78 are independent candidates based on main; their integration relationship and combined regression implications have not been proven by a combined branch or combined test run.

## Current audit disposition
1. Keep FM Tune/FM1UNE independent of M55 and Roland S-760.
2. Treat PR #77 as the consolidated MIDI implementation review path for the former #68/#70 work; do not integrate #68 and #70 separately.
3. Treat PR #78 as a source-backed, unapproved registry audit. It is not a final physical control mapping or normative firmware parameter registry.
4. Keep PR #76 as a documentation-only audit record; its earlier #68/#70 wording must be read alongside the newer #77 consolidation.
5. Keep PR #72 and #73–#75 as candidate/design material until their contracts are grounded in the actual parameter inventory and firmware implementation.
6. Interspecs v0.3 remains a protocol proposal. Fixtures and catalog validation are candidate test material, not proof of parser, transport, firmware or hardware conformance. Reuse only generic transport, lifecycle, concurrency and evidence methods.
7. Firmware-first product direction remains: WebPlayer behaviour is compared against actual firmware behaviour, but the currently reported isolated PI32v2 probe is not a full firmware target build.

## NOT-RUN / NOT-OBSERVED
- NOT-RUN: physical iPhone/FM-1 USB-MIDI and BLE-MIDI enumeration/connectivity tests on PR #77.
- NOT-RUN: physical controller input/output, source ownership and disconnect/reconnect acceptance.
- NOT-RUN: full FM Tune DSP/runtime linked against the real FM-1 target HAL/toolchain.
- NOT-RUN: on-device audio latency, CPU, RAM and real-time performance acceptance.
- NOT-RUN: end-to-end physical DAW/host acceptance.
- NOT-OBSERVED: verified flashable FM1UNE firmware package and package SHA-256.
- NOT-OBSERVED: physical device traces, MIDI logs, USB enumeration captures and hardware audio measurements.
- NOT-OBSERVED: a combined #77 + #78 branch with integrated exact-head regression evidence.
- NOT-OBSERVED: a current Control Room disposition specifically approving any FM1UNE integration or parameter registry.

## Risks and dependencies
- PR #77's exact-head Native iOS Host run is SUCCESS, while the central status snapshot says FAIL. The source of that discrepancy must be reconciled in the central status record.
- #77 and #78 are separate branches; source-consistent registry tests do not prove the registry is correctly connected to the native host, portable firmware router or physical controls.
- The C router currently documents source-class identity; unique endpoint identity for multiple same-class concurrent endpoints is not established by the current PR description.
- The isolated PI32v2 probe is not the complete firmware target build.
- The #72 UI controller needs a final, evidence-backed registry and event map before product integration.
- Physical USB/BLE and device performance evidence remain absent.

## Proposed next step
Request a Control Room disposition on the updated topology and evidence conflict before any cross-branch integration or parameter-contract implementation:
1. Confirm PR #77 as the single consolidated MIDI review candidate and close the obsolete independent-integration path for #68/#70 without merging them.
2. Reconcile the PR #77 Native iOS Host status discrepancy against exact run `53229692807`.
3. Review PR #78 registry findings against actual WebPlayer source, C setters, preset fields and firmware controls; explicitly identify which values are source-only, runtime-active, local-only or not implemented.
4. Decide whether #72 should consume the #78 candidate registry, and only then prepare a combined branch/test plan.
5. Keep full target/HAL and physical acceptance as separate gates.

No merge, flash, release, deployment, licence change, branch deletion or persistent preset change was performed.

## Control Room handoff
- Central inbox: [moog55 issue #245](https://github.com/d5vnphr62h-lang/moog55/issues/245)
- Control Room action plan: [MOOG_CONTROL_ROOM_ACTION_PLAN_2027-01-02.md](https://github.com/d5vnphr62h-lang/moog55/blob/audit/control-room-action-plan-2027-01-02/docs/audit/MOOG_CONTROL_ROOM_ACTION_PLAN_2027-01-02.md)
- Control Room workshop status: [MOOG_CONTROL_ROOM_WORKSHOP_STATUS_2027-01-02.md](https://github.com/d5vnphr62h-lang/moog55/blob/audit/control-room-action-plan-2027-01-02/docs/audit/MOOG_CONTROL_ROOM_WORKSHOP_STATUS_2027-01-02.md)
