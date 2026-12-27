# FM1UNE T0 — First PI32v2 Build Findings
**Date:** 2026-12-27  
**Status:** Initial target attempts observed; corrected compatibility-shim attempt pending  
**Repository:** `d5vnphr62h-lang/fm1une`

## 1. Runs observed

The isolated T0 compile/link workflow was added on branch `ci/fm1une-t0-runtime-link-probe-2026-12-27`, using portable source baseline `ba87602de2fe06dc4ab9ff8ef6550ba18f294b54`.

| Run | Result | Exact stage | Meaning |
|---|---|---|---|
| `52181399309` | FAILED | Source staging | First workflow version referenced a non-existent words fixture path. No C compilation occurred. |
| `52181516851` | FAILED | Source staging | Second fixture path was also incorrect. No C compilation occurred. |
| `52181616514` | FAILED | PI32v2 build | Staging succeeded; compilation stopped because standard `math.h` and `string.h` headers were not available in the freestanding target app include environment. |
| `52182126149` | PENDING at time of record | PI32v2 build | Runs after the CI-only target compatibility headers were added. No conclusion yet. |

The first two failures are workflow staging errors, not source or target compiler findings.

## 2. Confirmed platform constraint

The pinned fm1-base porting guide at `tidelands/fm1-base` commit `ef33f45cd9ed0b999e897378cb549922cf6f0176` explicitly states:
- no `double`: the PI32v2 FPU is single precision and the build fails on soft-double routines;
- no `libm`: application code must use fm1-base's `fastmath.h`;
- target-specific stub C library headers belong in `device_include`, not the normal host include path.

This confirms the two source risks already listed in the T0 inventory are material target integration constraints, not merely stylistic preferences.

## 3. Corrective CI-only adapter

A compile-probe-only freestanding header layer has been added on the T0 branch:
- `ci/fm1-runtime-compile-probe/inc/math.h` maps the portable source's float math names to fm1-base `fastmath.h` functions and supplies an `isfinite` builtin mapping;
- `ci/fm1-runtime-compile-probe/inc/string.h` provides the small `memset` implementation required by the inspected source closure;
- `fm1.toml` selects `device_include = ["inc"]`;
- the workflow stages those headers into the separate temporary fm1-base app.

These are CI compatibility shims only. They do not change product source and do not establish numerical parity. In particular, they are not an approved replacement for a product-specific fastmath adaptation or a double-free numerical rewrite.

## 4. Expected next decision point

If the corrected run reaches C compilation and reports double/soft-double errors, preserve the full compiler diagnostics and fail T0. Do not remove the YIN detector or sequence module, suppress the platform check, or silently change the algorithm.

Any remediation proposal must separately preserve:
- sequence step rounding and swing boundary vectors;
- pitch detector RMS, difference and CMND numerical behaviour;
- C/JavaScript parity and the established F0 fixtures;
- target memory and worst-case analysis budget.

A green build after a compatibility shim is still only T0 compile/link evidence. It does not prove target execution, real-time timing, audio ingress, or hardware behaviour.

## 5. Change control

No FM Tune product DSP/runtime source was modified. The changes are isolated to the CI-only T0 candidate branch. No merge, PR, firmware installation, flash, release or licence change occurred.
