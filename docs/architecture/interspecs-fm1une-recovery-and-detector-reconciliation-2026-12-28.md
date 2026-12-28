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
