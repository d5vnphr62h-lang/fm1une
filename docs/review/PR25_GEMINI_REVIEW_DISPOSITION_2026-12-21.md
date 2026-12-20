# PR #25 — independent review disposition
Date: 2026-12-21

## Findings
- F-01 (claimed buffer overrun): not reproduced. The API requires scratch_count >= sample_count/2 and max_lag is clamped to sample_count/2 - 1. Thus the highest write index is within both scratch arrays. Maximum-frame boundary coverage is added.
- F-02 (CMND): valid. The old code normalized only over [min_lag, tau] and multiplied by tau-min_lag+1. The detector now computes the difference function from lag 1 and uses d(tau)*tau/sum(d(1..tau)), the standard cumulative normalization. Stride-4 remains an approximation and needs a later quality/CPU comparison.
- F-03 (lifecycle): valid architectural concern. The current session struct is not thread-safe. It must be externally synchronized; UI/configuration must not mutate it concurrently with the realtime callback. Prefer immutable session snapshots handed off at block boundaries or a platform-specific lock-free handoff. Do not atomize individual fields and assume a coherent multi-field session.
- FM1_USB_HOST is a planned source, not a verified capability. The adapter must report UNAVAILABLE until board/SDK/USB-host audio-in support is proven.
- F-04: confidence uses the un-interpolated CMND center. Keep as a proxy for now; revisit with detector quality tests. The review's truncated row is not treated as a reproducible defect.
- F-05: embedded 8 KiB scratch is a RAM placement concern, not proof it is always stack-allocated. Move to caller-owned workspace or explicit BSS arena before target integration.
- F-06: NaN/Inf and frame-boundary tests added. Vibrato, harmonics, noise, transients, octave errors and sample-rate transitions remain outstanding.

## Changes in this commit
- Correct YIN CMND accumulation over lag 1..tau.
- Reject non-finite input samples and non-finite intermediate energy/difference values.
- Add NaN/Inf, maximum-frame and minimum-frame tests.

## Validation
Source update only. No make test, ASan/UBSan, target MCU benchmark, iPhone test or physical FM-1 test is claimed. PR remains Draft and unmerged.
