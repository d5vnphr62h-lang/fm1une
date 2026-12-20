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

## Follow-up hardening (same Draft PR)

- F-03: documented that Fm1AudioInput is a control-plane object and is not thread-safe. Mutations must be serialized; the realtime callback must not read the mutable control object. Added Fm1AudioInputSnapshot and a copy helper so the adapter can hand the audio thread an immutable per-session value at a block boundary. This helper is not itself a lock-free publication mechanism; caller serialization is still required.
- F-03: configure() now rejects reconfiguration while STREAMING, preventing format/source mutation underneath an active callback.
- FM1_USB_HOST: configure() rejects this reserved source until exact FM-1 USB-host audio-in support is demonstrated.
- F-05: removed the two 1024-float arrays from Fm1FirmwareRuntime. Added caller-owned Fm1PitchDetectWorkspace (8 KiB) and passed it explicitly to runtime pitch detection. The platform integrator must place this workspace in static/BSS or a dedicated audio arena, not on a small callback stack.
- Tests now cover live-reconfiguration rejection, generation increments across stop/source-change, reserved USB-host rejection and immutable snapshot content.

## Remaining lifecycle limitation
The portable layer intentionally does not implement a cross-thread atomic/double-buffer publication primitive. The eventual platform adapter must choose a target-appropriate publication strategy (e.g. critical-section-protected pointer swap or lock-free double buffer with explicit ownership) and test it under concurrent load. Do not call the snapshot-copy helper concurrently with mutation.
