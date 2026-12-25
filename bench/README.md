# FM Tune pitch-quality benchmark

This directory contains deterministic synthetic fixture generation, sanitizer
coverage, and optimized host-side pitch-detector measurements. The benchmark
is a development/CI instrument. It is not a target-FM-1 MCU benchmark and does
not replace real-vocal or physical-device validation.

## Components

- `fixtures/manifest.template.json`: deterministic fixture definitions.
- `generate_fixtures.py`: generates mono PCM16 WAVs, frame labels, and a
  manifest with SHA-256 checksums and the exact source SHA.
- `matrix.json`: sample-rate/window/hop configurations.
- `run_matrix.py`: sanitizer execution and O2 detector measurements.
- `report.schema.json`: JSON report contract.
- Generated files live under `fixtures/generated/` and are CI artifacts, not
  committed source files.

## Fixture and label semantics

The generator uses a shared 192 kHz phase trajectory for both supported output
rates (44.1 and 48 kHz), then samples that trajectory at the output rate. It
does not resample generated WAVs. Noise is deterministic and sample-index
keyed.

Each label row is keyed by window size, hop size, and frame start sample. It
contains the reference F0 at the frame centre, the reference voicing state,
and whether a low-register frame is expected to be rejected by the minimum
cycle guard. The runner verifies the fixture manifest SHA and every WAV/label
SHA-256 before processing.

For voiced frames, signed pitch error is
`1200 * log2(f0_est_hz / f0_ref_hz)`. The report separates octave and
third-harmonic errors from the remaining cents distribution. Dropout
percentages use eligible voiced frames only; expected guard rejections are
reported separately. False-positive rates use reference-unvoiced frames only.
Raw frame counts accompany the rates.

## Detector paths

The current O2 benchmark measures three implemented paths:

1. `yin_stride1`: the existing YIN detector. Windows up to 2048 samples use
   the portable firmware runtime; 4096-sample windows use the lower-level
   detector with caller-owned difference and CMND scratch arrays.
2. `yin_decimated_antialias`: the 4096-sample anti-aliased factor-2 path,
   measured through `fm1_fw_runtime_detect_pitch_decimated`. It filters and
   decimates to 2048 samples, then runs YIN at half the input sample rate.
   Its caller-owned workspace is 16 KiB: 2048 decimated floats and two
   1024-float YIN arrays.

3. `yin_lag_bounded`: an independent canonical YIN implementation that
   computes each lag using its full `N-lag` overlap, rather than the fixed
   overlap used by `yin_stride1`. It uses the same explicit 65..1000 Hz lag
   search band and the same RMS, CMND threshold, local-minimum selection,
   interpolation and 3.5-cycle guard. It is called directly with caller-owned
   scratch arrays and is marked `direct_lag_bounded_workspace`.

The decimated path is measured only for 4096-sample windows at 44.1 and
48 kHz. Shorter windows are not silently adapted to another algorithm.
The lag-bounded path is measured across all matrix windows. It is an
independent implementation, not a relabelled call to either other path.

## Latency and interpretation

- `window_ms = 1000 * window_samples / sample_rate_hz`: analysis span, not
  additional end-to-end output latency.
- `hop_ms = 1000 * hop_samples / sample_rate_hz`: analysis update interval.
- `dsp_p99_ms`: p99 duration around the host detector call.
- The Python/ctypes timer includes array and pointer marshalling and call
  boundary overhead. Treat it as a relative host-side indicator under the
  same runner, not pure C-kernel time or an estimate of FM-1 MCU performance.
- Fixture decoding and file I/O are outside the timed interval.
- No target-hardware, physical FM-1, iPhone, or real-vocal performance claim
  follows from synthetic host benchmark results.

## Reproduction

From the repository root:

```sh
python3 bench/generate_fixtures.py --git-sha "$(git rev-parse HEAD)"
python3 bench/run_matrix.py --profile asan --git-sha "$(git rev-parse HEAD)" --out bench/report.asan.json
python3 bench/run_matrix.py --profile ubsan --git-sha "$(git rev-parse HEAD)" --out bench/report.ubsan.json
python3 bench/run_matrix.py --profile o2_release --git-sha "$(git rev-parse HEAD)" --out bench/report.o2.json
```

The runner requires Python 3 and `jsonschema`. ASan and UBSan are separate
fail-fast builds. Sanitizer records are marked `sanitizer_only` and contain
null timing metrics; sanitizer timings must never be compared with O2 timings.
The O2 report is schema-validated and records the exact source SHA, compiler,
flags, fixture identity, algorithm, matrix tuple, and timing data.

## CI workflows

- `.github/workflows/fm1-pitch-bench-pr25.yml`: sanitizer-first benchmark
  gate associated with the PR #25 workstream. Its historical runs validate
  only the exact SHAs named in those runs; they do not prove the current
  benchmark branch or later commits.
- `.github/workflows/fm1-decimated-yin-o2.yml`: dedicated benchmark workflow
  for this branch. It generates deterministic fixtures, runs the O2 benchmark,
  validates report schema and algorithm coverage, and uploads the report.
  It can be push-triggered or manually dispatched with an exact full source
  SHA.

## Current benchmark branch evidence

The earlier dedicated workflow passed on PR #49 head
`6d085c2e7ef2f079b0d125469c67fe0a6b94c073` (run #3):
https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51599132093

The three-way benchmark branch adds `yin_lag_bounded` and expands the
workflow coverage assertions to require all three independently measured
paths. New results must be tied to the exact three-way branch head after CI
completes. Earlier 3.4x decimated-versus-stride-1 measurements remain
preliminary synthetic-fixture evidence only and must not be presented as a
three-way comparison.

No workflow in this benchmark workstream merges a PR, publishes a release,
changes licensing, or flashes firmware.
