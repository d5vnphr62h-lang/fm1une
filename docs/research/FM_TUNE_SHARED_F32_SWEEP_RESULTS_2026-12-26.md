# FM Tune shared Float32 sweep — host validation results

Date: 2026-12-26 UTC  
Candidate branch: `test/shared-f32-sweep-pr54-2026-12-25`  
Exact candidate SHA: `a4e93d2e551b6a5c5baa7151525853b71d88aa62`

## Scope

This record documents the corrected shared Float32 fixture contract and the CI evidence collected for the exact candidate SHA. It is a host-validation record only. It does not close the physical iPhone, FM-1 firmware, or hardware acceptance gates.

## Fixture contract correction

The fixture generator previously labelled every fixture `expected_voiced: true`, including RMS-boundary fixtures below the detector's 0.0025 RMS floor. The generator now derives `expected_voiced` from the measured Float32 payload RMS (`measured >= 0.0025`). Python validates that manifest label, and the Node test validates both C/AudioWorklet voicing parity and parity with the manifest expectation.

The change does not alter the detector threshold or detector implementation.

## CI evidence

All three workflows completed successfully on the exact candidate SHA:

| Workflow | Run | Result |
|---|---:|---|
| WebPlayer CI | [51868131045](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868131045) | Success |
| O2 benchmark + ASan + UBSan | [51868131048](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868131048) | Success |
| CodeQL | [51868131026](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868131026) | Success |

WebPlayer CI reports 23/23 shared Float32 Node tests passed (manifest integrity plus 22 fixture cases). The Python shared-sweep suite reports 2/2 tests passed. Native detector tests and ASan/UBSan fixture suites passed. CodeQL JavaScript/TypeScript and C/C++ jobs both succeeded. The C/C++ log reports 30 of 31 C files scanned; this is a coverage caveat, not a workflow failure.

Artifacts (all unexpired at the time of this record):

- WASM: [17880346925](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868131045/artifacts/17880346925)
- O2 report: [17880905520](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868131048/artifacts/17880905520)
- ASan report: [17880976056](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868131048/artifacts/17880976056)
- UBSan report: [17880441550](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868131048/artifacts/17880441550)

## O2 host benchmark

The O2 report contains 60 measured records and all three paths: `yin_stride1`, `yin_decimated_antialias`, and `yin_lag_bounded`. Coverage has no missing algorithm and is marked comparison-ready.

For the 4096-sample records, averaging the five fixture-level `cpu_avg_us` values at each sample rate:

| Input rate | Stride-1 mean | Anti-aliased decimated mean | Decimated max p99 |
|---|---:|---:|---:|
| 44.1 kHz | 1573.7 µs | 451.3 µs | 559.3 µs |
| 48 kHz | 1667.5 µs | 478.0 µs | 604.8 µs |

The decimated path is approximately 3.5x faster than stride-1 in these host measurements. For the same 4096-sample fixture set, the maximum reported cents error was approximately 9.87 cents for decimated YIN, with 0% dropout and zero octave-error frames. These are host benchmark results, not iPhone or FM-1 target timing.

Important benchmark caveat: the O2 harness uses the portable firmware runtime for the decimated 4096-sample path; timing includes ctypes marshalling and call-boundary overhead. It is not a measurement of AudioWorklet scheduling, real-time underruns, or target-MCU execution. The shared Float32 parity test separately exercises the active AudioWorklet implementation against the C detector.

## Remaining acceptance work

1. Measure the physical iPhone Safari path at 48 kHz with 128-sample render quanta; record p50/p95/p99 and underruns under sustained operation.
2. Validate firmware RAM ownership and workspace sizing on the actual FM-1 target.
3. Keep the FM-1 Pre-Flash & Rollback Checklist and PR #16 hardware testrun separate; neither is closed by this CI.
4. Investigate the one C file omitted from this CodeQL invocation and update the CodeQL workflow from action v3 before its announced December 2026 deprecation.
5. Keep live dynamics and the separate post-dynamics, monitor, and output/record RMS semantics as distinct acceptance checks.

## Disposition

Host test status: PASS on the exact SHA above.  
Hardware status: PENDING.  
Merge status: no merge performed; this remains an isolated test branch and no PR is opened by this record.


## Follow-up validation — current branch HEAD

Follow-up date: 2026-12-26 UTC  
Exact tested HEAD: `d2681478345ec1ae76859c6b102e69714495400f`

The CodeQL workflow was upgraded to `github/codeql-action/*@v4` on this branch. All three workflows completed successfully on the exact HEAD above:

| Workflow | Run | Result |
|---|---:|---|
| WebPlayer CI | [51868405670](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868405670) | Success |
| O2 benchmark + ASan + UBSan | [51868405653](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868405653) | Success |
| CodeQL v4 | [51868405654](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868405654) | Success |

The WebPlayer CI run reports:
- Shared Float32 C/AudioWorklet parity: 23/23 passed.
- Diagnostic console tests: 4/4 passed.
- Feature parity tests: 3/3 passed.
- WebAssembly build, sanitizer checks, detector and monitor/record-bus checks all completed successfully.
- Verified WASM artifact: [17880878353](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868405670/artifacts/17880878353).

The O2 + ASan + UBSan workflow completed successfully. Its log confirms 22 generated fixtures, 2 Python shared-sweep tests, and 60 benchmark records across the three YIN paths.

CodeQL v4 JavaScript/TypeScript and C/C++ jobs both completed successfully. The C/C++ log still reports **30 of 31 C files scanned**. This remains a coverage caveat; the workflow's green conclusion does not establish full C-file coverage. The visible log does not identify the omitted file or provide a sufficient reason to classify the omission as harmless. Do not mark this item closed until the missing file is identified and its build/extraction status is understood.

The earlier WebPlayer run [51868382182](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51868382182), on the preceding documentation commit, was cancelled after the newer run superseded it. It is not a test failure.

## Updated disposition

- Host CI on `d2681478345ec1ae76859c6b102e69714495400f`: **PASS**.
- CodeQL C-file coverage: **OPEN — 30/31 scanned**.
- Physical iPhone Safari 48 kHz / 128-sample realtime test: **PENDING**.
- Firmware RAM ownership and target workspace sizing: **PENDING**.
- Live dynamics and separate post-dynamics / monitor / output-record RMS semantics: **PENDING**.
- FM-1 hardware validation and rollback checklist: **PENDING**.
- No PR opened, no merge performed, and no firmware flashed.


## Follow-up — explicit reference-F0 assertions on shared fixtures

Follow-up test commit: `29b442bfc3da0f46a3be2973b68d41544b571742`.

The shared Float32 AudioWorklet/C test now validates not only byte-for-byte Float32 parity and manifest voicing, but also the estimated F0 against the fixture's known reference frequency. Category tolerances are explicit:
- low-frequency coverage: ±3 Hz;
- harmonic discrimination: ±5 Hz;
- clean-tone baseline: ±8 Hz;
- upper-band coverage: ±15 Hz;
- RMS-gate voiced fixtures: ±10 Hz;
- unvoiced RMS fixtures must emit exactly 0 Hz.

This closes a test-oracle gap: C and JavaScript agreeing with each other is no longer sufficient if both return the same incorrect frequency.

All workflows passed on the exact test commit `29b442bfc3da0f46a3be2973b68d41544b571742`:
- WebPlayer CI [51881086054](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51881086054): success; shared Float32 suite 23/23, all other WebPlayer checks passed, native/WASM build and sanitizer tests passed.
- O2 benchmark [51881086071](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51881086071): success; 60 measurement records across all three YIN paths; ASan and UBSan jobs passed.
- CodeQL [51881086083](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51881086083): success; JavaScript/TypeScript and C/C++ jobs passed; C extraction scanned 31/31 files.

These are host-side results only. Physical iPhone Safari realtime timing, live dynamics/meter semantics, firmware RAM ownership, and FM-1 hardware validation remain open. No PR was opened and no merge or firmware flash was performed.


## Follow-up — explicit live meter-stage semantics test

Test commit: `2a38ad1e2c8e3b88a4795a937b9d54a4faa5ed49`.

Added a WebPlayer test that enables strong compression while muting the speaker monitor, then verifies:
- `rms` is measured after dynamics processing (lower than the uncompressed input RMS);
- `monitorRms` is exactly zero while the monitor bus is muted;
- `recordRms` remains non-zero while recording output is active;
- `recordRms` reflects downstream output shaping and is distinct from the post-dynamics detector-input meter.

The new test passed as part of the 32/32 `f0-detector.test.mjs` suite. All three CI workflows passed on the exact test commit:
- WebPlayer CI [51881423228](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51881423228): success.
- O2 benchmark + ASan + UBSan [51881423217](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51881423217): success.
- CodeQL [51881423266](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51881423266): success; C/C++ extraction scanned 31/31 files.

This closes a host-side meter-stage contract test gap only. It does not replace sustained live iPhone Safari measurements or physical recording/monitor acceptance.
