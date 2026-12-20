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

## Independent review follow-up — 2026-12-21 00:45 CET

The second independent review identified additional edge cases. Changes made in response:

- YIN difference calculation now uses stride 1 rather than stride 4. This removes the fixed decimation/aliasing approximation in the lag function. CPU cost increases; no target-MCU benchmark is available, so performance must be measured before selecting production block sizes.
- Runtime pitch detection now explicitly rejects blocks larger than 2048 samples because its caller-owned workspace contains 1024 entries per scratch array. The lower-level YIN function remains capable of up to 8192 samples with a suitably sized caller workspace. Header comments now distinguish these limits.
- Runtime EQ and dynamics wrappers explicitly sanitize non-finite inputs and outputs, rather than relying solely on DSP implementation details.
- Audio-input tests now assert failed configuration leaves the initial session unchanged, and test mark_discontinuity() while STOPPED and STREAMING.
- YIN tests now assert a short 256-sample/8 kHz 220 Hz frame, RMS just below/above 0.008, DC-only input rejection, and a 110 Hz fundamental with a second harmonic.
- Runtime tests cover the 2048-frame workspace ceiling and NaN/Inf input sanitization for EQ/dynamics.

Review dispositions / remaining points:
- Stop retains the selected source and format while state becomes STOPPED. This is intentional session-selection state, not an active stream; a subsequent configure may replace it. A future adapter must stop/discard old queued PCM by generation.
- Fm1AudioInputSnapshot is a control/session snapshot, not an audit snapshot: it intentionally omits cumulative discontinuities and dropped-block counters. Diagnostics should read those counters through the serialized control/telemetry path, not assume the callback snapshot is complete.
- The portable snapshot copy still requires external serialization. No TSan or race test is claimed.
- Still outstanding: vibrato, transient/noisy voiced segments, octave-error rejection, sample-rate transitions, concurrency tests, and CPU benchmark on the actual target MCU. No CI, ASan, UBSan, TSan or hardware result is asserted.
