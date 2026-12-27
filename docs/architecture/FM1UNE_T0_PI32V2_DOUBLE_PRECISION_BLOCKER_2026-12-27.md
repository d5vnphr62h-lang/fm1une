# FM1UNE T0 — PI32v2 double-precision blocker
**Date:** 2026-12-27  
**Status:** Confirmed target link blocker in the portable YIN detector  
**Repository:** d5vnphr62h-lang/fm1une  
**T0 candidate branch:** ci/fm1une-t0-runtime-link-probe-2026-12-27  
**Candidate commit tested:** 8e1e109a628c2797e86bbdc66391539b27bd35c6  
**Portable source baseline:** ba87602de2fe06dc4ab9ff8ef6550ba18f294b54

## 1. Latest target result

PI32v2 workflow run 52182689711 completed with **FAILURE** at the target build/link step. Source staging and toolchain setup succeeded.

The linker reported:
- fm1_pitch_detect.c, fm1_pitch_detect_yin(): undefined reference to __extendsfdf2
- relocation truncated to fit: R_PI32V2_LONG_JUMP_23M2 against undefined symbol __extendsfdf2

This is no longer a header or missing-math-name issue. The undefined helper is a compiler-runtime conversion from float to double, emitted by the portable YIN implementation. The artifact was retained:
- Run: https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52182689711
- Artifact: https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52182689711/artifacts/18005341737
- Artifact SHA-256 digest: d43e6ffe2db210b327a30557fc1223d95ad8bd65ac5b262e626fdd7e4f399c52

## 2. Source cause

In dsp-core/src/fm1_pitch_detect.c, function fm1_pitch_detect_yin() uses double precision for:
- RMS energy accumulation: double energy, with each sample promoted to double;
- RMS square root input: division by a double sample count;
- each lag's difference sum: double sum and double delta;
- cumulative mean normalized difference: double cumulative;
- CMND numerator and lag arithmetic;
- minimum-cycle guard: (double)sample_count / (double)candidate.

The exact source blob is 17d25aac13637988e44134c918ef631a8c35337c.

The separate sequence implementation fm1_sequence_step_samples() also uses double for base duration, swing factor and rounding. Exact source blob: edb6cf05f8fcb7608b704b33de16ff325ef3d64a. In this candidate's link attempt, the reported unresolved helper is specifically in YIN. This does not certify the sequence implementation as policy-compliant: it still violates the fm1-base porting guide's no-double rule at source level and needs its own generated-code / compiler-policy check.

## 3. Interpretation

- **Confirmed:** the original portable YIN source is not currently linkable in this PI32v2 target candidate because it emits a soft-double helper unavailable in the target runtime.
- **Confirmed:** the earlier dynamics log10f implicit-declaration issue was addressed in the CI-only math shim. A subsequent run passed that point and exposed the YIN double conversion.
- **Not established:** whether sequence double arithmetic emits further forbidden helpers after the YIN blocker is removed.
- **Not established:** whether a float-only YIN implementation can preserve current C/JavaScript numerical parity and the acceptance fixtures.
- **Not established:** target runtime cost or real-time suitability.

## 4. Correct next engineering step

Do not add a fake __extendsfdf2 implementation, do not link a general soft-double runtime, and do not weaken the fm1-base no-double policy.

Before changing product source, prepare an isolated float32 conversion experiment and parity gate:
1. Preserve the current YIN implementation as the reference.
2. Create a separate experimental float32 implementation; keep the same input validation, lag band, candidate selection, interpolation and output semantics initially.
3. Compare reference double and experimental float32 outputs over deterministic fixtures, boundary cases and randomized seeded signals. Include RMS gate fixtures 0.0020, 0.0025 and 0.0030, and the 65–1000 Hz range with the current N=2048 / min_cycles=2.75 acceptance direction where applicable.
4. Measure worst-case absolute/relative error for RMS, difference, CMND, confidence and estimated frequency; specifically inspect threshold and local-minimum decisions, not only average error.
5. Run the existing host C/JavaScript parity suite and all YIN acceptance tests. Any changed threshold behaviour must be reviewed rather than silently tolerated.
6. Only after parity evidence is acceptable, propose a product-source change for explicit approval and rerun T0.
7. Separately rewrite or prove the sequence step calculation using target-safe integer/fixed-point arithmetic or float32 with preserved rounding and swing boundary vectors.

The CI compatibility shim must not define double math operations as an apparent solution. It only supplies the platform's intended single-precision math surface.

## 5. Change control

No FM Tune product source was changed. The only code changes remain on the isolated CI T0 branch. No merge, PR, firmware installation, flash, release or licence change occurred.
