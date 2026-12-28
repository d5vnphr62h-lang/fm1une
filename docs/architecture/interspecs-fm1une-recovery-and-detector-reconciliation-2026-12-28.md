# FM Tune / FM1UNE — Interspecs recovery and detector reconciliation

Date: 2026-12-28
Status: **DRAFT / PROJECT-SPECIFIC CONCLUSIONS / DOCUMENTATION ONLY**.

Shared coordination plan: [fm1-interop-specs cross-project reconciliation plan](https://github.com/d5vnphr62h-lang/fm1-interop-specs/blob/docs/fm1-firmware-research-cross-project-2026-12-27/docs/cross-project-reconciliation-plan-2026-12-28.md).

## 1. Own conclusions first

FM Tune is the only one of these three projects where the current recovery-coordinator analysis directly concerns an audio-input pitch-tracking pipeline. Its state domains include raw PCM window assembly, detector profile/workspace, pitch estimate, guard, slew, shifter, dynamics, EQ and Worklet effects. The coordinator contract in this project must therefore remain specific to audio-session discontinuity and pitch-correction recovery.

The cross-project value is not a shared detector or reset API. It is a small set of principles:
- generation-scoped validity for asynchronous data and state;
- explicit ownership/lifetime for mutable buffers and runtime state;
- bounded callback work and non-blocking handoff;
- stale work rejection after a discontinuity;
- publish/accept only after initialization and validation;
- evidence identity and explicit non-claims.

The other projects need different applications of those principles: Moog's MIDI event identity/note ownership, and Roland's sample-page request/cache generation. Do not generalize the FM Tune PCM reset sequence into a universal FM-1 recovery sequence.

The owner-approved direct Option B remains the normative baseline: 2048 raw samples, original sample rate, 2.75 cycles, 65–1000 Hz. PR #54's 4096-input decimated path remains a separate candidate. No cross-project note or shared Interspecs document promotes it.

## 2. Audited FM1UNE source and document identities

### Detector candidate
- PR #54: d5vnphr62h-lang/fm1une, Draft/open in the inspected snapshot.
- Exact HEAD: 314686c12b51a46fef72e20b38cf05e47268963f.
- Active Worklet: web-player/worklet/fm1-media-processor.js, blob bea250ff3fcafedff7de97210c93851e7e79e5da.
- Portable C detector: dsp-core/src/fm1_pitch_detect.c, blob 849749ff12c75ae6fedffe21d5028c4f10d3f8e1.
- Portable runtime: firmware/portable/fm1_firmware_runtime.c, blob a2e4c6b4d5bffa1e899be44f0280f1a28a52a53d.
- Audio input abstraction: firmware/portable/fm1_audio_input.c, blob 262d1539d277624c9abbf3becbcb7dfe3d1cf705.

### Project audit
- Main audit file: docs/architecture/yin-detector-and-pi32v2-audit-2026-12-28.md.
- Latest audit commit: a6f596658824c1f4499673a713a2fd66739af7e4.
- Latest audit blob: d1448385abce6959ce7bf760f5f3e6599c4a3099.
- Relevant sections: §13 audio pipeline integration contract, §14 DSP state recovery, §14.17 REC-12, §14.19 selective reset gap matrix, §14.20 recovery coordinator and §14.21 API contract matrix.
- Shared YIN contract draft remains in Interspecs and is linked from the audit.

## 3. FM Tune-specific detector boundary

### Direct Option B
- 2048 samples at original rate;
- 2.75-cycle minimum;
- 65–1000 Hz intended range;
- owner-approved design baseline.

### PR #54 decimated candidate
- 4096 raw mono samples at 44.1 or 48 kHz;
- 63-tap FIR, factor-2 decimation;
- 2048 detector samples at 22.05 or 24 kHz;
- 3.5-cycle minimum in decimated domain;
- active JS Worklet and portable C implementations have host parity tests for the specified deterministic fixtures.

The candidate's WebPlayer CI, decimated YIN O2 benchmark and CodeQL workflows passed on exact HEAD 314686c12b51a46fef72e20b38cf05e47268963f. This is not target firmware integration, target WCET/RAM, iPhone performance or physical FM-1 validation.

The separate full-overlap lag-bounded reference implementation is not the active Worklet detector. Keep its benchmark/parity evidence separate.

## 4. FM Tune-specific recovery findings

At PR #54 HEAD:
- Worklet missing-input path emits silence and returns without invalidating the analysis ring, fill/hop counters or correction state.
- The portable audio-input abstraction and pitch-runtime wrapper are separate; no end-to-end portable callsite from audio input through assembler, detector, guard, target, slew and shifter was established.
- mark_drop() increments dropped-block accounting but does not increment generation/discontinuity in the inspected source.
- Portable runtime has no selective recovery coordinator; whole-runtime initialization would also erase unrelated state such as sequence/configuration.
- Existing component resets cover guard, shifter, dynamics and EQ; a dedicated portable C pitch-slew reset helper is absent.
- Worklet feedback, robot and telephone state exist outside the shared WASM reset exports and need a gap-class policy.
- Shifter reset state invalidation is not evidence of click-free output transition.
- Host REC-12 tests are feasible with public state and Worklet instance fields, but end-to-end generation recovery is not implemented or proven.

The project audit's proposed recovery state machine and reset order remain PROPOSAL, with output policy, dynamics/EQ behavior, effect history, sequence behavior and callback budget still open.

## 5. Cross-project mapping

| Shared principle | FM Tune application | Not implied for other projects |
|---|---|---|
| Generation-scoped validity | PCM frame, detector estimate and correction target belong to one audio session | No requirement that Moog use PCM frames or Roland use pitch estimates |
| Stale work rejection | Old/partial PCM and old correction state cannot affect the first accepted new-generation frame | Moog note owner tokens and Roland page request generations have different semantics |
| Ownership/lifetime | Worklet ring, C workspace, runtime state and effect buffers have explicit owners | Do not assume identical buffer layout or callback topology |
| Bounded realtime work | AudioWorklet/firmware callback cannot block or allocate | Roland's mainloop service also needs its own time budget; Moog host-feedback queue is separate |
| Evidence identity | Exact candidate SHA, test blob, fixtures and workflow IDs | No cross-project CI status transfer |

## 6. Proposed FM Tune-specific acceptance work
1. Implement/test metadata admission and single-generation window assembly in a host-only layer.
2. Add explicit portable pitch-slew reset and selective coordinator transitions without changing detector selection.
3. Test missing input, dropped block, stop/start, generation change, repeated gaps and gap during priming.
4. Poison pre-gap ring and stale guard/slew state; require negative controls to fail.
5. Test dynamics/EQ/effect policy only after the owner selects gap-class semantics.
6. Test shifter/output re-entry separately with predeclared numeric limits.
7. Prove host REC-12A state isolation; keep REC-12B blocked until output policy is approved.
8. Keep target RAM/WCET, iPhone Safari and physical FM-1 evidence separate.

## 7. Reconciliation back to Interspecs
Reusable findings:
- generation-scoped validity and stale asynchronous work rejection;
- single-writer state ownership and explicit lifetime;
- bounded realtime handoff and explicit overflow-to-discontinuity semantics;
- publish-after-validation/readiness;
- evidence ladder separating host, target link, live integration and hardware.

FM Tune-only content:
- Option B and PR #54 detector profiles;
- YIN/FIR/CMND/RMS thresholds and fixtures;
- PCM analysis window/hop;
- pitch guard/slew/shifter/dynamics/EQ reset semantics;
- REC-12 and Worklet effect recovery policy.

## 8. Governance
Documentation-only. No detector, runtime, Worklet, test, PR metadata, firmware, hardware or license changed. No detector baseline promotion, implementation, merge, release or firmware flash is authorized by this note.

## 9. Current project-status comparison — firmware-first, detector and host branches (2026-12-28)

This later status pass distinguishes the separate PR lines and records an architecture wording conflict that must be resolved before treating PR #24 as the owner-approved firmware-first plan.

### 9.1 Current main and principal branches

| Item | Exact head / base | State | Scope |
|---|---|---|---|
| main | 2035c11f2052770407b55ef7798ac24e2ec57fc4 | Current default branch | Latest main commit is the runtime-ownership review document |
| PR #24 | head 414ece226c52731a5f8bc5f74d12f60cdc111af2; based on main snapshot 796fe6083d746f2aca02d141c886bba8e4957194 | Draft/open | Firmware-first architecture, F0/F1 feature parity and isolated PI32v2 bring-up proof |
| PR #54 | head 314686c12b51a46fef72e20b38cf05e47268963f; base feat/yin-lag-bounded-third-path at 46e006ef471ea56dad2251ad722cc595c92d09c2 | Draft/open | Integrated lag-bounded/decimated YIN C/JS candidate and parity/benchmark work |
| PR #59 | head 45c158a3a255ae3f051c3481dd7d2c229a02fff8 | Draft/open | Port/channel-scoped MIDI note ownership and CC120/CC123 cleanup |
| PR #60 | head a2879aad6cbc72b938ddc2d66687dc881584a5ef; base PR #59 head | Draft/open | Capability-aware WebPlayer audio output routing |
| PR #61 | head 1f56d2be730931fbf9705902afa5e2cde8feecd7 | Draft/open | Shared verification method and F0/F1 roadmap documentation |

PR #24 and PR #54 each differ from current main by one commit on the main side, but their feature histories diverge substantially: PR #54 has 207 commits not in PR #24 and PR #24 has 55 commits not in PR #54. Do not combine the two branches wholesale. PR #24's isolated bring-up intentionally excludes dsp-core; PR #54's detector work is a separate portable DSP candidate that must be integrated after the firmware platform/core boundary is settled.

### 9.2 Exact-head CI and target-build status

| Candidate | Exact workflow | Result | Scope and limitation |
|---|---|---|---|
| PR #24 head 414ece2... | FM1U WebPlayer checks #52181314182 | PASS | Web and DSP host tests on exact head |
| PR #24 head 414ece2... | CodeQL #52181314159 | PASS | Static analysis on exact head |
| PR #24 head 414ece2... | FM1U WebPlayer CI #52181314158 | PASS | WebPlayer CI on exact head |
| PR #24 head 414ece2... | isolated target bring-up #52181314233 | PASS | PI32v2 probe build and retained evidence only; not a linked FM Tune DSP firmware or hardware boot |
| PR #54 head 314686c... | FM1U WebPlayer CI #51705654818 | PASS | WebPlayer CI on exact head |
| PR #54 head 314686c... | decimated YIN O2 benchmark #51705649103 | PASS | Measurement, ASan and UBSan jobs all passed |
| PR #54 head 314686c... | CodeQL #51705649093 | PASS | C/C++ and JavaScript/TypeScript analysis passed |
| PR #59 head 45c158a... | WebPlayer CI #52137818968; checks #52137818905; CodeQL #52137818849 | PASS | MIDI note ownership host implementation only; no hardware validation |
| PR #60 head a2879aa... | WebPlayer CI #52165171892; CodeQL #52165171895 | PASS | Output-route behavior and static analysis; mobile physical route still unverified |

These are separate evidence lanes. PR #24's PI32v2 probe build does not prove that the PR #54 detector, runtime adapter or complete FM Tune audio path is integrated into the target image. PR #54's host parity and sanitizer passes do not prove target RAM/WCET or physical iPhone/FM-1 behavior.

### 9.3 Owner architecture decision conflict in PR #24

The PR #24 file docs/architecture/FIRMWARE_FIRST_FEATURE_PARITY_PLAN.md calls the WebPlayer the functional reference implementation and says the WebPlayer feature inventory is the F1 reference baseline. That wording conflicts with the owner's later firmware-first direction: the real FM-1 firmware/portable core and its versioned feature/parameter contracts must be the source of truth; the WebPlayer should emulate and conform to that firmware behavior and interface.

Keep the valuable parity invariant from PR #24: no WebPlayer capability may silently disappear from the physical product, and every feature must have an explicit implementation/host-only disposition and test route. But revise the authority model before F1 inventory is frozen:
- normative feature/parameter semantics originate in the portable firmware core and versioned product contract;
- physical firmware is the primary product implementation and defines the hardware behavior that the WebPlayer emulates;
- WebPlayer is a host emulator/conformance client and diagnostic surface, not the normative authority where firmware behavior is absent;
- native iOS/CoreMIDI host and DAW adapters consume the same versioned contract, without becoming alternate sources of product semantics.

This is a documentation/design discrepancy, not evidence that the PR #24 target bring-up build failed. Do not implement the current wording as-is.

### 9.4 PR #54 relationship to the firmware-first line

PR #54 remains a useful detector candidate. Its active Worklet path implements the decimated YIN algorithm and its portable C counterpart has host parity coverage. The separate lag-bounded full-overlap reference path is not the active Worklet detector. The exact-head workflows passed, but no PR #54 target build or physical validation was returned.

Keep the owner-approved direct Option B baseline unchanged. PR #54's 4096-raw-sample / FIR / factor-2 decimated detector remains a separate candidate, not an automatic baseline replacement. Before target integration, reconcile the detector's caller-owned workspace and 4096-sample window against the firmware-first audio ingress/processing architecture and target memory/deadline budgets.

### 9.5 MIDI and output-routing branches

PR #59 and PR #60 are a separate stacked WebPlayer branch line. Their host CI and CodeQL workflows pass, but neither establishes physical MIDI-port lifecycle, USB/BLE transport, or actual iOS/Android output-device switching. Preserve their source/port/channel ownership and truthful capability-aware output behavior when reconciling into the firmware-first architecture; do not treat browser-only tests as target firmware proof.

### 9.6 Engineering conclusion and next gate

1. Resolve the PR #24 source-of-truth wording against the owner-approved firmware-first decision before approving its architecture contract.
2. Keep the isolated target bring-up as a platform proof, separate from DSP integration.
3. Create/reconcile a firmware-first integration line from the current main and bring-up baseline; selectively port the PR #54 detector/runtime changes after checking workspace, scheduling, and target API contracts.
4. Preserve Option B as the baseline and evaluate PR #54 independently against latency, RAM, WCET, target and hardware evidence.
5. Reconcile PR #59/#60 host adapter behavior into the same versioned event/parameter contract, with hardware and mobile capability tests kept separate.
6. Refresh the old PR #41 firmware-readiness audit against the exact current candidate; its baseline was PR #14, so its findings are not automatically current evidence for PR #54 or PR #24.

No product code, tests, PR metadata, firmware, hardware or license changed in this status audit. No merge, release or firmware flash is performed or authorized.


## 10. Exact-head evidence refresh — 2026-12-28

The central Interspecs evidence register now records the current PR #24 and PR #54 workflow evidence separately.

### PR #24 — firmware-first bring-up baseline

- Exact head: `414ece226c52731a5f8bc5f74d12f60cdc111af2`.
- WebPlayer CI #52181314158: PASS.
- Isolated PI32v2 bring-up probe #52181314233: PASS.
- The probe compiles isolated silence/tone profiles and retains ELF/section/symbol/helper reports. It excludes `dsp-core` and `Fm1FirmwareRuntime`; it is not a full product target image, live audio path, hardware boot or flash.

### PR #54 — decimated-YIN candidate

- Exact head: `314686c12b51a46fef72e20b38cf05e47268963f`.
- WebPlayer CI #51705654818: PASS.
- Decimated-YIN O2 benchmark #51705649103: PASS, including sanitizer checks.
- No target firmware build or physical validation is established.

The owner-approved Option B direct-YIN baseline remains unchanged. PR #54 remains a separate candidate pending target workspace/RAM, scheduling, WCET, end-to-end latency and hardware evidence. The central records use `FM1UNE-WEB-001`, `FM1UNE-YIN-001` and `FM1UNE-PROBE-001`; central validation does not replace project or physical conformance.
