# Pitch-quality benchmark fixtures and report contract

Status: deterministic generator and sanitizer-first runner are implemented. Generated WAVs/reports are runtime outputs and are not committed. CI sanitizer evidence is recorded below; no target-MCU or real-vocal benchmark is claimed.

## Layout

- `bench/fixtures/fixtures.json`: fixture catalogue, expected paths, sample rates and label fields.
- `bench/fixtures/generated/*.wav`: generated mono PCM16 fixtures, decoded to float32 by the runner.
- `bench/generate_fixtures.py`: deterministic WAV/label generator.
- `bench/run_matrix.py`: sanitizer gates, O2 measurement, and schema validation.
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
- `dsp_p99_ms` is the p99 host-side duration measured around the detector call. In the current Python/ctypes O2 runner, the timed interval includes ctypes array/pointer marshalling and call-boundary overhead; it is therefore a relative host indication, not a pure C-kernel measurement and not a target-MCU estimate. Fixture decode and file I/O are excluded.
- `latency_ms` repeats these three explicit components as a structured object. Do not collapse them into one number or imply `window_ms + hop_ms + dsp_p99_ms` is a universally valid end-to-end latency formula. A later real-time pipeline measurement may add capture, queue, shifter and output latency as separate measured components.

## Execution-path constraint

The ordinary stride-1 runtime accepts at most 2048 samples per call. For its N=4096 benchmark row, call the lower-level detector with caller-owned `difference` and `cmnd` arrays of at least N/2 floats each and mark `execution_path=lower_level_detector`. The anti-aliased decimated path has a separate 4096-sample API and is measured through `fm1_fw_runtime_detect_pitch_decimated`; mark it `execution_path=firmware_runtime` and `entry_path=runtime_decimated_4096`. That path uses a caller-owned 16 KiB workspace (2048 decimated floats plus two 1024-float YIN arrays).

## Sanitizer execution

ASan and UBSan are separate fail-fast builds. Each profile first runs the native `make test` suite, then compiles `bench/sanitizer_fixture_runner.c` with that sanitizer and executes every generated WAV fixture across every compatible matrix configuration. The Python runner verifies the fixture manifest SHA and each WAV/label SHA-256 before execution. The C harness processes every complete analysis frame: windows up to 2048 samples go through the portable firmware runtime; 4096-sample windows use the lower-level YIN detector with caller-owned scratch arrays. Sanitizer reports contain one `sanitizer_only` record per fixture/configuration pair and deliberately leave CPU/timing metrics null.

UBSan uses `-fno-sanitize-recover=all` so undefined-behavior findings fail the job instead of merely printing a diagnostic. The fixture corpus is generated in a clean output directory and transferred between jobs as a checksum-verified artifact. A passing sanitizer run is not a pitch-quality score and does not replace the O2 accuracy/latency benchmark.

## Reproducibility

Every run records full Git SHA, compiler identity/version/flags, algorithm variant, fixture ID, matrix tuple, execution path, repetition count, timing method and sanitizer profile. Run normal, ASan and UBSan profiles separately; sanitizer timings are not performance-comparable with the optimized non-sanitized profile. No result should be called a target-MCU benchmark until measured on the identified target hardware.


## Deterministic pitch-quality benchmark CLI

From the repository root:

\`\`\`sh
python3 bench/generate_fixtures.py --git-sha "$(git rev-parse HEAD)"
python3 bench/run_matrix.py --profile asan --git-sha "$(git rev-parse HEAD)" --out bench/report.asan.json
python3 bench/run_matrix.py --profile ubsan --git-sha "$(git rev-parse HEAD)" --out bench/report.ubsan.json
python3 bench/run_matrix.py --profile o2_release --git-sha "$(git rev-parse HEAD)" --out bench/report.o2.json
\`\`\`

The generator writes mono PCM16 WAVs and frame labels under
\`bench/fixtures/generated/\`, plus a manifest containing SHA-256 digests,
SplitMix64 seed/provenance, and the pinned source SHA. Both output rates sample
one shared 192 kHz phase trajectory; no resampling is performed.

The runner uses the firmware runtime entry point for N <= 2048 and the
allocation-free lower-level detector with caller-owned workspace for N=4096.
ASan and UBSan are separate full \`make test\` gates; sanitizer records have
null CPU measurements and are marked \`sanitizer_only\`. O2 reports are schema
validated. The comparison-ready flag remains false until all three independent
algorithm implementations are present in measured runs. At this stage only
\`yin_stride1\` is implemented; the other two paths are intentionally not
substituted with aliases or relabelled copies.

Requires Python 3 and the \`jsonschema\` package for report validation.


## GitHub Actions sanitizer gate

Workflow: \`.github/workflows/fm1-pitch-bench-pr25.yml\`.

It runs for PR #25 updates against its architecture base branch and can also
be manually dispatched with a full 40-character source SHA. The initial PR
run is deliberately pinned to \`1e877b5df45ac54aca3e81a58e6b29c3f8cb8bb4\`,
rather than silently testing a moving branch head.

Job order is:

1. Generate fixtures; verify every WAV/CSV digest against the generated
   manifest; reject voiced fixtures whose full-file PCM16 RMS is below 0.008; label expected 92.5 Hz guard windows separately from the dropout denominator;
   upload the fixture bundle and SHA256SUMS.
2. Run the ASan build/test gate and upload its report.
3. Only after ASan succeeds, run the UBSan build/test gate and upload its report.
4. Validate both reports against \`report.schema.json\`, then assert
   \`sanitizer_only\`, null CPU measurements, and the expected entry path.
5. The final O2 eligibility job explicitly reports that comparison remains
   blocked until all three independent algorithm paths are implemented. It
   does not run an O2 comparison.

The workflow does not push, merge, publish, or flash firmware. Artifacts are
retained for 14 days. The checksum step is fail-closed; a mismatch fails the
job rather than being ignored.


### Voicing metric denominators

The O2 report exposes `dropout_pct_voiced_only` and `false_positive_pct_unvoiced_only` separately. The dropout denominator is eligible reference-voiced windows only; windows explicitly labelled `expected_guarded_drop` are excluded from that denominator and counted in `guarded_drop_pct` instead. False-positive rate uses reference-unvoiced windows only, including transient fixtures. Counts are emitted alongside rates so a percentage cannot hide a small denominator. Sanitizer-only reports do not calculate quality metrics.


## Confirmed CI evidence — workflow run #36

- Exact tested PR-head SHA: `b59a3709db9c97c21decc3b76c2a5d2f35789f5c`.
- Fixture generation and provenance: PASS.
- ASan: PASS, including native `make test` and generated WAV fixture execution.
- UBSan: PASS, including native `make test` and generated WAV fixture execution.
- Sanitizer report/schema validation and isolation: PASS.
- O2 eligibility gate: PASS as a gate only; comparison remains deliberately blocked because only `yin_stride1` is implemented.
- Workflow: https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50818626218
- These results apply to the exact SHA above. The later/parallel work on real vocal data, O2 algorithm comparison, target MCU, iPhone, GarageBand and physical FM-1 remains unvalidated.

The current O2 timer wraps the Python-to-C `ctypes` invocation, so `cpu_avg_us` and `cpu_p99_us` include marshalling/call overhead. Treat them only as comparative host-side indicators under the same runner, not as isolated DSP-kernel timing or MCU performance evidence. `vibrato_retention` remains null until measured from pitch-shifter output against a reference vibrato trajectory.


## Decimated YIN O2 benchmark extension

The dedicated workflow `.github/workflows/fm1-decimated-yin-o2.yml` runs on
pushes to the benchmark branch. It measures the stride-1 detector and the
anti-aliased decimated detector separately, validates the report schema and
checks that the decimated rows use the explicit `runtime_decimated_4096`
entry path. The decimated algorithm is only run for 4096-sample windows at
44.1 and 48 kHz; shorter windows are not silently adapted to a different
algorithm contract.

The host measurements include Python/ctypes marshalling and call-boundary
overhead. They are useful for a relative comparison under the same runner,
but are not pure C-kernel timings and are not estimates of FM-1 MCU timing.
The complete three-way comparison remains blocked until
`yin_lag_bounded` is implemented.
