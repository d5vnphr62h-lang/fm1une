# Pitch-quality benchmark fixtures and report contract

Status: manifest/schema contract only. This commit does not fabricate WAVs, labels, benchmark results, or claim that the runner exists.

## Layout

- `bench/fixtures/fixtures.json`: fixture catalogue, expected paths, sample rates and label fields.
- `bench/fixtures/*.wav`: mono WAV decoded to float32 by the runner.
- `bench/fixtures/*.labels.csv`: reference labels aligned to sample positions.
- `bench/matrix.json`: fixed 5-configuration × 3-algorithm matrix and compiler profiles.
- `bench/report.schema.json`: machine-readable result contract.
- `bench/report.json`, `bench/report.md`: generated outputs; never hand-edit generated measurements.

## Frame label semantics

`f0_ref_hz` is null when `voiced_ref=false`. Labels are aligned by sample index, not by rounded wall-clock timestamps. The runner must document the analysis-frame centre and matching rule between detector output and reference labels. `vibrato_hz_ref` is populated only for fixtures with a known vibrato rate.

## Error accounting

For reference-voiced frames, calculate signed cents error as:

`1200 * log2(f0_est_hz / f0_ref_hz)`.

Classify errors within a configurable tolerance (default ±50 cents) of +1200 or -1200 cents as octave errors; classify errors within the same tolerance of +702 or -702 cents as harmonic errors. Report their counts separately, but include both in `octave_err_pct` as the requested combined octave/harmonic failure rate. Exclude all classified octave/harmonic frames from `cents_mean` and `cents_max`. Report dropout separately as the percentage of reference-voiced frames without a voiced estimate. Also report the denominator and raw counts in the Markdown report so percentages remain auditable.

Do not silently count unvoiced reference frames as dropouts. False positives on reference-unvoiced frames should be reported separately in `false_voiced_pct` when the runner is implemented.

## Latency accounting

- `window_ms = 1000 * N / sample_rate_hz` (analysis span, not a claim that the whole span is additional output latency).
- `hop_ms = 1000 * hop / sample_rate_hz` (update interval).
- `dsp_p99_ms` is the p99 measured compute duration for one analysis call/block, excluding fixture decode and file I/O.
- `latency_ms` repeats these three explicit components as a structured object. Do not collapse them into one number or imply `window_ms + hop_ms + dsp_p99_ms` is a universally valid end-to-end latency formula. A later real-time pipeline measurement may add capture, queue, shifter and output latency as separate measured components.

## Execution-path constraint

The current firmware runtime accepts at most 2048 samples per pitch-detection call. For N=4096, the benchmark must call the lower-level detector with caller-owned `difference` and `cmnd` arrays of at least N/2 floats each. Mark those rows `execution_path=lower_level_detector`; do not label them firmware-runtime results. Runtime workspace is 2 × 1024 floats (8 KiB).

## Reproducibility

Every run records full Git SHA, compiler identity/version/flags, algorithm variant, fixture ID, matrix tuple, execution path, repetition count, timing method and sanitizer profile. Run normal, ASan and UBSan profiles separately; sanitizer timings are not performance-comparable with the optimized non-sanitized profile. No result should be called a target-MCU benchmark until measured on the identified target hardware.
