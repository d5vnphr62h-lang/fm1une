# FM1UNE T0 — source baseline and detector acceptance reconciliation
**Date:** 2026-12-27  
**Status:** Confirmed baseline divergence and YIN acceptance mismatch  
**Repository:** d5vnphr62h-lang/fm1une

## 1. PR and branch identities

Latest PR metadata observed during this audit:

| Item | State |
|---|---|
| PR #24 | Open, Draft; head 414ece226c52731a5f8bc5f74d12f60cdc111af2 |
| PR #25 | Open, Draft; head ba87602de2fe06dc4ab9ff8ef6550ba18f294b54 |
| PR #25 base | 4e2fb66d975e3582a6f651f927b0029c3156b713 |

Commit comparison:
- PR #24 head is 55 commits ahead of PR #25's base, 0 behind.
- PR #25 head is 119 commits ahead of PR #24 head and 55 commits behind it; the branches have diverged.

The 55 commits on PR #24 since PR #25's base are the current target bring-up, platform integration and architecture evidence additions. The PR #25 source baseline is still useful for auditing the detector and audio-input feature it introduces, but it is not the current combined product candidate. Do not silently call it the final FM1UNE firmware baseline.

PR #24 head does not contain dsp-core/src/fm1_pitch_detect.c or dsp-core/tests/test_fm1_pitch_detect.c; those are introduced by PR #25. The runtime changes in PR #25 add the detector path and audio input session. This means the product source integration candidate must reconcile PR #25's feature additions with the current PR #24 architecture/bring-up baseline before T0 can be treated as an integrated firmware candidate.

No rebase, merge, cherry-pick or PR update was performed.

## 2. T0 target build evidence

The T0 probe currently tests PR #25 head ba87602de2fe06dc4ab9ff8ef6550ba18f294b54. Run 52182689711 failed at link with an unresolved __extendsfdf2 helper in fm1_pitch_detect_yin(). This confirms the current PR #25 YIN source emits float-to-double compiler-runtime support that is unavailable under the pinned PI32v2 no-double/no-libm platform policy.

Run artifact:
https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52182689711/artifacts/18005341737

## 3. YIN acceptance mismatch

The PR #25 source currently has:
- RMS rejection threshold: rms < 0.008f;
- minimum-cycle guard: sample_count / candidate < 3.5 rejects;
- runtime detector API accepts up to 2048 samples;
- lag search lower frequency boundary is derived from 65 Hz.

The approved FM Tune acceptance direction retained in the current project context is:
- 65–1000 Hz;
- N = 2048;
- min_cycles = 2.75;
- RMS fixtures at 0.0020, 0.0025 and 0.0030.

These are not equivalent. For a 2048-sample frame at 48 kHz, a 65 Hz period is approximately 738.46 samples, so the frame contains approximately 2.77 cycles. A 3.5-cycle guard necessarily rejects that 65 Hz candidate. To accept 65 Hz with N=2048, the cycle guard must be no greater than approximately 2.77 (the approved 2.75 choice is just below that bound, subject to lag quantization and edge tests).

The current 0.008 RMS threshold is also above all three acceptance fixture levels. If those fixtures are intended to exercise the live voicing threshold, the present source will reject them before periodicity analysis. The exact expected outcomes for each fixture must be taken from the owner-approved acceptance contract; do not infer a new threshold from the source implementation.

Existing PR #25 native detector tests are useful but incomplete for the approved contract:
- They cover N=2048 and several synthetic tones, including 220 Hz and 440 Hz.
- They cover 70 Hz using a 4096-sample direct detector call.
- They test an RMS boundary around 0.008, not the 0.0020 / 0.0025 / 0.0030 acceptance fixtures.
- They do not prove the combined N=2048, 65 Hz, 2.75-cycle acceptance case.

Test source blob: 657b515750d6fff925cc7dcc4f4598185196865c.

## 4. Correct sequencing

Do not immediately rewrite YIN to float32 and call the result a port. There are two independent gates:

**Gate A — acceptance-contract reconciliation**
1. Confirm the authoritative detector acceptance contract against the latest PR #24 architecture and PR #25 detector implementation.
2. Resolve the 65 Hz / N=2048 / 2.75-cycle requirement against the current 3.5-cycle guard.
3. Resolve the 0.0020 / 0.0025 / 0.0030 RMS fixture expected outcomes against the current 0.008 threshold.
4. Add explicit native fixtures for the agreed boundary outcomes before algorithm conversion.

**Gate B — target-safe numerical implementation**
1. Keep the existing double-precision implementation as the reference oracle on host.
2. Create a separate float32 experiment only after Gate A is fixed.
3. Compare RMS, difference, CMND, confidence, pitch estimate and classification decisions across all deterministic and seeded adversarial fixtures.
4. Include harmonic dominance, broadband noise, transient rejection, DC, non-finite inputs, sample-rate changes, low-frequency edge, and RMS boundary cases.
5. Preserve the existing local-minimum selection and interpolation behaviour unless a separately reviewed algorithm change is approved.
6. Reconcile sequence timing independently. Its current double arithmetic must also be removed or proven target-safe without changing swing and rounding boundary behaviour.
7. Only then propose product-source changes and rerun T0 against a reconciled PR #24 + PR #25 candidate.

## 5. Decision

T0 has identified a real PI32v2 incompatibility, but the next blocker is broader than changing double to float. The detector implementation does not currently match the approved low-frequency and RMS acceptance direction. First reconcile the acceptance contract and the diverged PR baseline; then perform the numerical conversion experiment.

## 6. Change control

This is a documentation-only audit. No product source, PR #24, PR #25, or target probe source was changed in this step. No rebase, merge, firmware installation, flash, release or licence change occurred.
