# PR #25 — independent review disposition
Date: 2026-12-21

## Findings
- F-01 (claimed buffer overrun): not reproduced. The API requires scratch_count >= sample_count/2 and max_lag is clamped to sample_count/2 - 1. Thus the highest write index is within both scratch arrays. Maximum-frame boundary coverage is added.
- F-02 (CMND): valid. The old code normalized only over [min_lag, tau] and multiplied by tau-min_lag+1. The detector now computes the difference function from lag 1 and uses d(tau)*tau/sum(d(1..tau)), the standard cumulative normalization. The initial stride-4 approximation was subsequently removed; the current detector uses stride-1 and still requires a target-CPU benchmark.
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

## Third review pass — self-audit and pitch robustness work

A fresh source-level reread of the current detector/runtime found two further issues and one important algorithmic trade-off:

- The previous first-threshold-crossing YIN candidate rule could report an upper harmonic when the fundamental was weaker. Candidate selection now finds the global CMND minimum, then chooses the earliest local minimum within 0.02 CMND of it. Added adversarial tests with dominant second and third harmonics.
- Global-minimum selection can itself be pulled toward a spurious long-period minimum when a transient contaminates a short frame. The detector now rejects a selected period represented by fewer than 3.5 cycles in the analysis frame. This is deliberately conservative: at 48 kHz with 2048 samples, the effective lower pitch boundary is about 82 Hz, even though the hard accepted range still says 65–1000 Hz. Reliable detection near 65 Hz needs a longer analysis window; do not treat 65 Hz as guaranteed with the current runtime workspace.
- The runtime wrapper previously returned failure for a null runtime/workspace or oversized frame without clearing the caller's prior estimate. It now clears all estimate fields before validation; a regression test checks the 4096-frame rejection path.

Added synthetic tests for 5 Hz vibrato around 220 Hz, deterministic moderate broadband noise over a voiced tone, transient rejection, sequential 44.1/48 kHz calls, and dominant second/third harmonics.

## Self-audit status and remaining limitations

- The detector remains a frame-based F0 estimator, not a complete autotune system. It does not yet implement voiced/unvoiced hysteresis, temporal median smoothing, note/key selection, correction-speed control, vibrato preservation, formant-preserving shifting, or a full live PCM callback pipeline.
- The global-minimum/near-minimum rule and 3.5-cycle guard are heuristic. Synthetic tests are necessary but not sufficient; real vocal recordings and a labelled corpus are required before tuning thresholds.
- DC offset cancels in the difference function, but no explicit high-pass/pre-emphasis stage is present.
- The 2048-sample runtime workspace and 3.5-cycle guard constrain low-note tracking. A longer frame increases latency and RAM; decide this from measured voice range, MCU RAM and latency budget.
- Stride-1 computation is O((N - max_lag) * max_lag). No target-MCU cycle benchmark has been run.
- C compilation, make test, ASan/UBSan, TSan and physical hardware validation remain unverified. A container attempt to clone GitHub failed because network DNS was unavailable; this is not a test result.


## CI evidence — exact PR-head run 50805239420

- Commit: `e2c44cc44c11e072f0e3b775b790b2d6bfa5e067`.
- Deterministic fixture job: PASS; exact checkout provenance verified; 10 WAV/label pairs and 20 SHA-256 entries verified; voiced-fixture RMS floor passed.
- ASan job: FAIL at `firmware/tests/test_fm1_firmware_runtime.c` in the exact-zero expectation after non-finite EQ/dynamics input. This is an assertion failure, not an AddressSanitizer memory-error report.
- Source inspection confirms both wrappers sanitize non-finite input to zero. The test had retained valid high-pass / biquad filter state from the preceding finite sample, so zero input can legitimately produce a non-zero filter tail. The prior assertion conflated input sanitization with zero-state filter output.
- Corrective test change: reset the corresponding filter state before the isolated NAN and INFINITY checks. This preserves the production DSP behavior and makes the test target the actual wrapper contract.
- UBSan, report-schema validation and O2 eligibility were skipped by dependency gating after ASan failed. They are not passed or evaluated in this run.
- No hardware, iOS, GarageBand, target-MCU timing or physical FM-1 validation is claimed.


## CI evidence — exact PR-head run 50808939106

- Commit: `caf7a56615890b9811f5c8f026b03160c3d47ec1`.
- Fixture generation and provenance job: PASS. The job checked out the exact PR-head SHA, generated the deterministic fixture bundle, verified all WAV/label SHA-256 values, and uploaded the artifact.
- ASan job: FAIL during the prerequisite `make test` suite, before the generated WAV fixture harness was run. The failing assertion is `dsp-core/tests/test_fm1_pitch_detect.c:45`, the 256-sample / 8 kHz / 220 Hz minimum-frame test. This is a functional assertion failure, not an ASan memory diagnostic.
- Root cause: the 3.5-cycle guard was applied to the global CMND minimum before choosing the earliest local minimum within the candidate tolerance. A clean periodic frame can have a slightly deeper later multiple-period minimum; the guard then rejected the frame even though the selected earlier local minimum had sufficient observed cycles.
- Corrective source change in commit `759dbec7cb183eab3e63f3d57e63d20c026110f4`: move the 3.5-cycle guard after candidate selection and apply it to the selected candidate period.
- The 256-sample regression test already exists and should now exercise this exact correction. A new Actions run for the corrective commit has not yet been observed.
- UBSan, sanitizer report schema validation and O2 eligibility were skipped by dependency gating. No sanitizer fixture corpus execution or sanitizer pass is claimed for this run.
- No target-MCU, physical FM-1, iPhone, GarageBand or hardware result is claimed.


## Follow-up correction — minimum-cycle guard ordering

- The ASan prerequisite failure showed that the 3.5-cycle guard was evaluated against the global CMND minimum before selecting the earliest acceptable local minimum.
- The guard now evaluates the selected candidate period. This preserves rejection of selected long-period candidates with insufficient cycles without rejecting a valid shorter local minimum merely because a later multiple-period minimum is slightly deeper.
- The existing 256-sample / 8 kHz / 220 Hz regression assertion directly covers this case. The correction is source-level only until a subsequent Actions run confirms it.

## Benchmark metric coverage extension

- O2 reporting now emits `dropout_pct_voiced_only` with its eligible voiced-frame count, excluding windows explicitly labelled as expected guarded drops; those frames are reported separately through `guarded_drop_pct`.
- O2 reporting now also emits `false_positive_pct_unvoiced_only`, its unvoiced-frame denominator and false-positive count. This ensures transient/unvoiced windows are measured rather than silently ignored.
- Schema properties and benchmark README denominator definitions were updated. These additions have not yet been validated by a successful CI report.


## CI evidence — successful exact-head run 50817607844

- Tested commit: `6b776ac15b28ee24c5da161c535abf421a93ca6c`.
- Overall workflow run #30: PASS.
- Fixture generation/provenance: PASS. Exact commit checkout confirmed; generated artifact downloaded by downstream jobs; all WAV and label checksums verified.
- ASan: PASS. The complete C `make test` suite passed, including the 256-sample / 8 kHz YIN regression. The compiled ASan fixture harness processed all five matrix configurations for each generated fixture; 25 sanitizer-only fixture/configuration records were written. The report was uploaded as an artifact.
- UBSan: PASS. The separate undefined-behavior build ran the same test suite and generated-fixture matrix; report uploaded as an artifact.
- Schema/report isolation: PASS. Both reports validated against `bench/report.schema.json`; all sanitizer records were confirmed as `sanitizer_only`, with timing fields null and the expected runtime/lower-level entry paths.
- O2 eligibility job: PASS as a gate, not as a performance benchmark. It correctly kept comparison blocked because only `yin_stride1` is implemented/measured; `yin_decimated_antialias` and `yin_lag_bounded` remain missing. No O2 accuracy/latency comparison was executed.
- Workflow URL: https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50817607844
- Artifacts: fixture bundle, ASan report and UBSan report; workflow retention is 14 days.
- These results apply to the exact tested commit above. No target-MCU performance, real-vocal corpus, physical FM-1, iPhone, GarageBand or hardware validation is claimed.


## Independent source review — 21 Dec 2026, 15:00 CET

The independent review's HOLD verdict is retained for merge/flash. Its evidence statement is time/commit-specific and has since been partly superseded:

- Workflow run #32 checked out exactly `da702a5fdfed8c6f9103c0f357a662c5a6c434dd`.
- Fixture generation and provenance passed.
- ASan passed, including `make test` and generated WAV fixture execution.
- UBSan passed, including `make test` and generated WAV fixture execution.
- The combined sanitizer-report validation job was still queued at the last observation; therefore the full workflow was not yet confirmed green at that observation.
- The review's concern about `fm1_fw_runtime_eq_process(&runtime, NAN) == 0.0f` was checked against `fm1_eq_process`: non-finite input is converted to 0.0 before filtering, and the test resets the EQ state immediately before the exact-zero assertion. The contract is valid for this implementation. A duplicate `<string.h>` include in `fm1_eq.c` was removed.

### Additional source changes after run #32

- `dsp-core/src/fm1_pitch_detect.c`: local-minimum selection now accepts a flat CMND bottom using non-strict comparisons on both sides, selecting the leading edge of the plateau. The prior strict comparison on the right could skip a flat minimum.
- The final interpolated period is clamped to the actual `[min_lag, max_lag]` search band. The second hard-coded 65–1000 Hz gate was removed so the accepted range cannot contradict the sample-rate/frame-limited lag search.
- `dsp-core/tests/test_fm1_pitch_detect.c`: added a 70 Hz / 48 kHz / 4096-sample direct-workspace regression test.
- `dsp-core/src/fm1_eq.c`: duplicate include removed.

These changes are after the tested SHA `da702a5...`; they have not yet been validated by Actions. Latest source commit at time of this update is `c558fdc90020e11eb52ec7ac5ed6ce2e31705a55`. The current branch-head still requires its own CI evidence before the HOLD can be reconsidered.

### Remaining limitations

- No labelled real-vocal corpus yet: breathiness, sibilants, glissandi, low male voices, varying microphone SNR and voiced/unvoiced transitions remain outstanding.
- The 2048-frame runtime path at 48 kHz has a practical low-frequency limit imposed by the 3.5-cycle guard; low-register validation requires the 4096-sample lower-level workspace and later a deliberate runtime workspace decision.
- No target-MCU cycle, memory-placement, deadline or real-time measurements.
- No lock-free publication in the portable audio session layer; caller-side serialization at block boundaries remains mandatory.
- O2 comparison remains blocked until all three algorithm implementations exist. `vibrato_retention` remains null and requires a real pitch-shifting output/reference measurement; it must not be inferred from detector F0 alone.
