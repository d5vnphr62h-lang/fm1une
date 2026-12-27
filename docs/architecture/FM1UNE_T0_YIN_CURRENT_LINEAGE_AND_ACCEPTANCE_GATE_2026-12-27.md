# FM1UNE T0 — current YIN lineage and acceptance gate

**Date:** 27 December 2026  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Status:** Source-lineage and acceptance audit; no product implementation changed  
**Scope:** PR #24 firmware-first baseline, PR #25 audio-ingress/YIN feature, and PR #51/#53/#54 YIN research/parity line

## 1. Executive conclusion

The earlier T0 finding remains valid, but the YIN research lineage has advanced. PR #51 adds a lag-bounded YIN variant and benchmark coverage; PR #53 adds a JavaScript reference and C/JS vector comparison; PR #54 combines lag-bounded and decimated YIN work with intermediate Float32 parity checks and pitch-guard tests.

Those additions improve host-side algorithm comparison and regression evidence. They do **not** close the PI32v2 target blocker or establish compliance with the retained FM Tune acceptance direction.

The inspected PR #54 C source still uses explicit `double` arithmetic in the stride-1 YIN path and in the decimated path's energy/filter accumulation. Its stride-1 RMS gate is `0.0025f`; the minimum-cycle guard remains `3.5`. The current PR #24 sequence implementation also still uses `double` for step-duration and swing arithmetic.

Therefore:
- Do not treat PR #54's host parity as target-safe numerical evidence.
- Do not treat its 65 Hz fixtures as proof of the combined 2048-sample / 2.75-cycle acceptance case unless that exact combination is present and expected to pass.
- Do not port PR #54 directly into the PR #24 target baseline: the branches have materially diverged.
- Keep the existing double implementation as a host reference oracle while a separate float32 candidate is evaluated, after the acceptance contract is confirmed.

## 2. Current lineage and divergence

The current PR #24 architecture branch, `architecture/firmware-first-feature-parity-2026-12-20`, was compared against its previously recorded baseline `de77bcc68ee777260e1408829d4042ff8a0327fa`. It is 49 commits ahead and 0 behind that recorded baseline. Relative to the original PR #25 base `4e2fb66d975e3582a6f651f927b0029c3156b713`, it is 55 commits ahead and 0 behind.

Comparisons from the current PR #24 branch:
- PR #25 head `ba87602de2fe06dc4ab9ff8ef6550ba18f294b54`: PR #24 branch is 55 ahead / 119 behind; branches diverged.
- PR #54 head `314686c12b51a46fef72e20b38cf05e47268963f`: PR #24 branch is 55 ahead / 207 behind; branches diverged.

This confirms that PR #25 and the later YIN research chain are useful feature/reference sources, but not the current integrated product baseline. No rebase, merge, cherry-pick or PR retargeting was performed.

## 3. Source-level YIN findings

### PR #25 baseline

Inspected `dsp-core/src/fm1_pitch_detect.c` at PR #25 head `ba87602de2fe06dc4ab9ff8ef6550ba18f294b54`, blob `17d25aac13637988e44134c918ef631a8c35337c`.

- RMS gate: reject when RMS < `0.008f`.
- Minimum-cycle guard: reject when `sample_count / candidate < 3.5`.
- The runtime wrapper caps the detector input at 2048 samples.
- Energy, difference-function accumulation and CMND accumulation use `double`.

The T0 target link run `52182689711` failed with unresolved `__extendsfdf2` in `fm1_pitch_detect_yin()`. This is consistent with the source's float-to-double conversions and the pinned PI32v2 no-double/no-libm policy. Do not add a fake helper or general soft-double runtime.

### PR #51 and PR #53

PR #51 introduces a separate full-overlap lag-bounded YIN path, retains a 3.5-cycle guard and validates 65 Hz with 4096-sample windows. Its benchmark and sanitizer results are host evidence for the tested fixtures and build.

PR #53 adds a JavaScript reference mirror and 19 cross-language cases. Its stated exact-head evidence is WebPlayer CI run `51691880915` and CodeQL run `51691880932` on head `ff525c6adfafd56c8ab597c0fd4fd57d3ec0a3d7`. The PR description explicitly says the helper is not called by active `estimatePitch()`; this is reference/test coverage, not a change to the active detector path.

These results establish deterministic host-side checks for the covered cases. They do not establish PI32v2 compatibility, target WCET, target RAM fit, or physical FM-1 performance.

### PR #54 integration candidate

Inspected `dsp-core/src/fm1_pitch_detect.c` at PR #54 head `314686c12b51a46fef72e20b38cf05e47268963f`, blob `849749ff12c75ae6fedffe21d5028c4f10d3f8e1`.

- The stride-1 path uses RMS gate `0.0025f`.
- The 3.5-cycle guard remains.
- Energy, difference and CMND accumulation still use `double`.
- The decimated path also accumulates input energy and FIR output using `double`.
- The decimated path has a fixed 4096-sample input / 2048-sample output contract; it is not equivalent to a general 2048-sample input path.
- PR #54 describes intermediate Float32 parity checks and C/JS comparison. Float32 storage/comparison points do not prove the C implementation avoids double arithmetic internally.

Consequently, PR #54 does not yet resolve the T0 `__extendsfdf2` class of target incompatibility. Its branch also remains substantially divergent from PR #24.

## 4. Acceptance contract mismatch

The retained owner-approved FM Tune direction is:
- pitch range: 65–1000 Hz;
- analysis window: N = 2048;
- minimum cycles: 2.75;
- RMS fixtures: 0.0020, 0.0025 and 0.0030, with outcomes defined by the acceptance contract.

Current PR #54 source still uses a 3.5-cycle guard. At 48 kHz, a 65 Hz period is approximately 738.46 samples; a 2048-sample frame contains approximately 2.77 cycles. A 3.5-cycle guard necessarily rejects that combination. The 65 Hz / 4096-sample cases in the research branch do not demonstrate the approved 2048-sample case.

The current PR #54 threshold of 0.0025f also requires explicit fixture interpretation:
- RMS 0.0020 is rejected by the source gate.
- RMS 0.0025 is not rejected by the strict `< 0.0025f` check, but its voicing result still depends on periodicity and CMND.
- RMS 0.0030 passes the RMS gate, but is not thereby guaranteed voiced.

These are source-derived gate behaviours, not owner-approved expected classifications. The acceptance contract must specify the expected outcomes for all three fixtures before the algorithm is changed.

## 5. Sequence timing is a separate target blocker

Inspected `dsp-core/src/fm1_sequence.c` on the current PR #24 architecture branch, blob `edb6cf05f8fcb7608b704b33de16ff325ef3d64a`.

`fm1_sequence_step_samples()` uses `double` for:
- base step duration;
- swing factor;
- sample-count multiplication;
- range and rounding operations.

This must be reconciled independently from YIN. Any float32 or fixed-point replacement must preserve BPM/swing validation, alternating-step semantics, rounding boundaries, saturation and the existing sequence test contract. Do not bundle an unverified sequence conversion into a YIN change.

## 6. Required next engineering sequence

### Gate A — owner acceptance clarification

1. Confirm the authoritative expected detector outcomes at RMS 0.0020, 0.0025 and 0.0030.
2. Confirm that 65 Hz at 48 kHz with N=2048 is an accepted voiced case, not merely a supported search boundary.
3. Confirm the 2.75-cycle rule and the exact boundary/rounding behaviour around the 65 Hz lag.
4. Define the same fixtures for native C, JavaScript reference and later target execution.

### Gate B — reconcile candidate source lineage

1. Build a new isolated integration candidate from the current PR #24 architecture baseline.
2. Bring in only the reviewed PR #25 audio-input/YIN additions and any specifically selected PR #51/#53/#54 detector changes.
3. Preserve provenance for every imported file and record any conflicts as explicit decisions.
4. Do not rebase, merge or update the existing PRs as part of this candidate preparation.
5. Keep target bring-up probe code separate from product runtime and make the source SHA explicit in its workflow.

### Gate C — numerical experiments

1. Preserve the existing double implementation as a host reference oracle.
2. Implement a separate float32 experiment only after Gate A and B.
3. Compare RMS, difference, CMND, candidate lag, confidence, frequency and voiced classification—not just final pitch.
4. Cover clean tones, low-frequency edge, dominant harmonics, vibrato, noise, transients, DC, silence, non-finite inputs, sample-rate changes and all three RMS boundaries.
5. Keep strict deterministic fixtures and sanitizers. Do not loosen tolerances or remove failing vectors to make parity pass.

### Gate D — target build

1. Re-run T0 against the reconciled candidate, not the old PR #25-only source snapshot.
2. Confirm that no `double` or soft-double helper remains in the required target closure.
3. Inspect undefined symbols and generated assembly for YIN and sequence paths.
4. Retain ELF, map, section report, disassembly, stack evidence and SHA-256 manifest.
5. Keep this compile/link-only. No install or flash.

## 7. Evidence classification

| Claim | Classification |
|---|---|
| PR #25 YIN source contains double arithmetic and 0.008 / 3.5 gates | SOURCE-INSPECTED |
| PR #54 YIN source contains double arithmetic and 0.0025 / 3.5 gates | SOURCE-INSPECTED |
| PR #51/#53 host benchmark, sanitizer and parity claims | HOST-CI, for their exact reported heads and fixtures |
| PR #24 / #25 / #54 are not a reconciled source baseline | COMPARE-API evidence; branches diverged |
| PR #25-only T0 link fails on `__extendsfdf2` | TARGET-LINK-FAILED, run 52182689711 |
| Float32 YIN parity on PI32v2 | NOT PROVEN |
| Sequence float32/fixed-point parity on PI32v2 | NOT PROVEN |
| Target WCET, complete RAM headroom and physical FM-1 operation | NOT PROVEN / HARDWARE-PENDING |

## 8. Change control

This document records source and lineage findings only. No PR #24/#25/#51/#53/#54 source was changed. No rebase, merge, cherry-pick, PR update, release, install, firmware flash, stock firmware change or licence change was performed.


## 9. PR #54 native fixture detail — clarification

Inspected `dsp-core/tests/test_fm1_pitch_detect.c` at PR #54 head `314686c12b51a46fef72e20b38cf05e47268963f`, blob `75a8569924af2b723dbaeb7619ac1d78a23e9a97`.

The fixture suite is materially broader than the PR #25 suite and includes harmonic dominance, vibrato, deterministic noise, transient rejection, DC, non-finite inputs, sample-rate changes, decimator behaviour and lag-bounded YIN. However, the low-frequency and RMS tests still do not close the retained owner acceptance contract:

- The 65 Hz decimator fixture supplies **4096 input samples** at 44.1/48 kHz, filters and downsamples to **2048 samples**, then calls YIN at half the original sample rate (22.05/24 kHz). The 2048-sample YIN core therefore sees about 5.54 cycles at 65 Hz, not the approximately 2.77 cycles of a direct 2048-sample window at 48 kHz. This test proves the decimated path's tested 4096→2048 configuration, not direct N=2048 acceptance at 48 kHz.
- The RMS fixtures use a 220 Hz tone with amplitudes chosen for approximately 0.0020 and 0.0030 RMS. The 0.0020 fixture is rejected; the 0.0030 fixture is accepted. There is **no exact 0.0025 RMS fixture** in this test block.
- The source's strict comparison `rms < 0.0025f` implies an exact 0.0025 value is not rejected by the RMS gate, but that is not a test proving a voiced result at that level.
- The same RMS threshold is applied before the decimated detector core; decimation does not resolve the missing owner-defined expected outcome for the 0.0025 fixture.

PR #54 therefore tests two useful RMS endpoints, but its test outcomes must not be silently promoted to the authoritative acceptance contract. The exact 0.0025 boundary and direct 65 Hz / N=2048 / 48 kHz case still require explicit owner-approved expected results and fixtures.

No product source or test was changed during this clarification.
