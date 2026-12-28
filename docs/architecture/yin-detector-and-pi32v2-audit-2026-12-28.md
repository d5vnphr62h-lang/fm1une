# FM Tune / FM1UNE — YIN detector and PI32v2 build audit

Date: 2026-12-28
Status: **DRAFT — source audit and design findings only. Not an implementation, not target integration, and not hardware-validated.**

## Scope and provenance

This note records an audit of the FM Tune/FM1UNE pitch-detection path and a related PI32v2 diagnostic build. It deliberately separates the historical source snapshot inspected from the current repository branch.

- Repository default-branch HEAD at the time this note was prepared: `2035c11f2052770407b55ef7798ac24e2ec57fc4`.
- Detailed YIN C/JavaScript source audit snapshot: `ba87602de2fe06dc4ab9ff8ef6550ba18f294b54`.
- T0 diagnostic candidate source: `8e1e109a628c2797e86bbdc66391539b27bd35c6`.
- Portable source commit associated with the detector audit: `ba87602de2fe06dc4ab9ff8ef6550ba18f294b54`.
- This document does **not** assert that the historical detector source is identical to the current `main` tree or to every open PR head. Any implementation decision requires a fresh audit against the exact candidate SHA.

Cross-project specification: [fm1-interop-specs YIN detector contract draft](https://github.com/d5vnphr62h-lang/fm1-interop-specs/blob/draft/fm1une-yin-detector-contract-2026-12-28/docs/fm1une-yin-detector-contract-2026-12-28.md).

## Evidence vocabulary

- **SOURCE-OBSERVED:** directly visible in the exact source snapshot named above.
- **BUILD-OBSERVED:** present in a captured build log or tool output.
- **DERIVED:** arithmetic or logical consequence of source-observed values.
- **INDICATION / HYPOTHESIS:** plausible explanation requiring additional evidence.
- **UNVERIFIED:** required inspection or test has not been performed.
- **HARDWARE-PENDING:** requires a real FM-1/iPhone/device measurement.
- **PROPOSAL:** suggested contract or next action; not implemented or approved as production behavior.

Do not upgrade an indication to a proven cause without the missing evidence. CI on a host, source inspection, a compile probe and a physical hardware test are distinct evidence classes.

## 1. YIN detector: historical C source observations

At source snapshot `ba87602de2fe06dc4ab9ff8ef6550ba18f294b54`, `dsp-core/src/fm1_pitch_detect.c` showed:

- Input validation accepted `sample_count` from 256 through 8192 and sample rates at least 8000 Hz.
- Search bounds were derived from approximately 1000 Hz at the upper end and 65 Hz at the lower end:
  - `min_lag = max(2, sample_rate / 1000)`
  - `max_lag = min(sample_rate / 65, sample_count / 2 - 1)`
- The difference-function loop used stride 1.
- Energy, cumulative difference and CMND calculations used `double` accumulators.
- Candidate selection used a global CMND minimum, then selected an early local minimum within `best + 0.02`.
- A minimum-cycle guard rejected candidates when `sample_count / candidate < 3.5`.
- The detector RMS gate was 0.008 in the inspected implementation.

These are observations about that exact historical source snapshot, not a statement about current `main` or a newer PR branch.

## 2. Approved low-frequency acceptance choice versus historical implementation

The owner-approved design choice recorded for FM Tune is Option B:

- analysis frame: N = 2048 samples;
- lower target frequency: 65 Hz;
- minimum-cycle criterion: 2.75 cycles;
- intended coverage: 65–1000 Hz.

Arithmetic at the two relevant sample rates:

| Sample rate | Cycles in 2048 samples at 65 Hz | Meets 2.75? | Meets 3.5? |
|---:|---:|---:|---:|
| 48,000 Hz | 2.7733 | Yes | No |
| 44,100 Hz | 3.0180 | Yes | No |

The historical C source's 3.5-cycle guard is therefore incompatible with the approved 65 Hz / N=2048 acceptance choice at both rates. This is a **contract conflict established by source inspection plus arithmetic**, not proof that a revised detector has been implemented or that 65 Hz works on hardware.

At 48 kHz, the historical 3.5-cycle guard implies a minimum frequency of approximately 82.03 Hz for N=2048. At 44.1 kHz it implies approximately 75.37 Hz.

The inspected detector test set included a 70 Hz case with N=4096, but did not establish 65 Hz at N=2048. The runtime adapter capped its frame size at 2048.

## 3. Runtime integration boundary

At the same historical source snapshot:

- `fm1_fw_runtime_detect_pitch()` cleared estimate fields and called the C YIN detector.
- The adapter rejected frames larger than 2048.
- Its caller-owned workspace contained 1024-float difference and CMND arrays.
- A host-side runtime test existed.

However, the repository firmware README explicitly described the state as a host-buildable portable adapter scaffold and stated that no vendor FM-1 target, hardware HAL or flashable firmware image existed.

**Conclusion:** the C detector and portable runtime adapter were source-present and host-testable in that snapshot. This does not establish integration into a real FM-1 target application, a flashable firmware image, or physical FM-1 operation.

## 4. WebPlayer detector and C/JavaScript parity

The historical WebPlayer AudioWorklet used a JavaScript YIN estimator, while WASM exports covered shared pitch guard/ratio, pitch shifter, dynamics, EQ and sequence operations. The detector itself was not among the inspected WASM exports.

Observed differences between historical C and JS paths included:

| Dimension | Historical C | Historical JavaScript |
|---|---|---|
| Difference loop | stride 1 | stride 4 |
| Accumulation | double accumulators | JS Number arithmetic |
| CMND accumulation | begins at lag 1 | running sum begins at minLag |
| Candidate selection | global minimum, then early local minimum | first threshold crossing below 0.15, descend locally; fallback global minimum |
| Minimum-cycle guard | 3.5 cycles | no equivalent guard observed |
| RMS gate | 0.008 | 0.008 |

For N=2048 at 48 kHz, the inspected loop bounds imply approximately 966,780 C inner-loop sample operations versus 242,064 JS inner-loop sample operations. This is a **loop-iteration estimate**, not a runtime benchmark or measured CPU comparison.

Consequently, matching Float32/Float64 storage alone would not establish algorithmic parity. The algorithms, search bounds, CMND definition, candidate selection, interpolation, voiced/unvoiced behavior and failure semantics need one normative contract before parity can be meaningfully tested.

Existing firmware runtime tests, feature-presence tests and WASM parity tests did not establish numerical YIN C/JS parity in the inspected snapshot.

## 5. RMS / voicing fixtures

The acceptance matrix calls for fixtures at RMS 0.0020, 0.0025 and 0.0030. All are below the historical implementation's 0.008 gate.

- **DERIVED:** under that historical gate, all three levels would be classified below threshold if RMS is calculated and compared as inspected.
- **UNRESOLVED:** the normative expected result for each fixture has not been specified in the shared acceptance contract.
- The fixture must specify signal type, frame size, sample rate, DC/noise content, RMS measurement window, hysteresis/state history and expected voiced/unvoiced transition.
- Do not silently lower the gate or reinterpret the three levels as accepted voiced inputs without an owner-approved contract change.

## 6. PI32v2 T0 diagnostic link failure

Captured build log for workflow run `52182689711`, job `161363668440`, artifact `18005341737`, reported:

```
undefined reference to `__extendsfdf2'
relocation truncated to fit: R_PI32V2_LONG_JUMP_23M2 against undefined symbol `__extendsfdf2'
```

Source inspection at pinned `fm1-base` commit `ef33f45cd9ed0b999e897378cb549922cf6f0176` found:

- The application was linked using the PI32v2 linker directly.
- The inspected no-BLE/no-WiFi T0 path did not call the SDK `radio_units()` path that copies/appends `libcompiler_rt.a`.
- The CI math shim implemented `sqrt(double)` by converting through `float`, which can introduce float/double conversion helper references.
- The captured artifact contained a loader ELF, not a successfully linked application ELF. The application link failed before that artifact could exist. The artifact therefore does not prove the application image's sections or symbols.

**BUILD-OBSERVED:** the unresolved `__extendsfdf2` reference stopped the application link.

**SOURCE-OBSERVED:** the inspected no-radio build path did not include the SDK runtime archive through the observed `radio_units()` path.

**INDICATION / NOT PROVEN:** omission of a compiler runtime archive may explain the unresolved helper. The exact archive symbol inventory and the actual origin of the helper reference were not established. No claim is made that the archive definitely exports `__extendsfdf2`.

QUARTZ's explicit device-library linkage is a precedent for investigating runtime linkage, not proof of the contents of this pinned SDK archive. Another FM-1 project avoids software-double helpers in its pitch path; that is an alternative design precedent, not a diagnosis of this failure.

The failed build artifact did not retain the failing object files or their symbol tables. A conclusive follow-up would need a controlled rebuild that preserves the failing object, its undefined-symbol table, the exact SDK archives and their symbol inventories, plus the final linker command. Do not trigger or alter a workflow as part of this documentation-only audit.

## 7. Required next evidence

1. Re-audit the current FM1UNE candidate source at its exact HEAD; do not assume the historical `ba87602…` source remains current.
2. Write and owner-review one normative YIN contract: frame limits, lag bounds, CMND equation, candidate rule, interpolation, cycle rule, RMS gate, hysteresis, invalid-input and no-pitch semantics.
3. Generate deterministic low-frequency vectors at 65, 70, 92.5, 110, 220, 440 and 1000 Hz for 48 kHz and 44.1 kHz where supported. Explicitly include N=2048 at 65 Hz.
4. Add RMS/voicing vectors at 0.0020, 0.0025, 0.0030 and around the selected threshold, with owner-approved expected labels.
5. Compare C and JS intermediate values (difference function, CMND, selected lag, interpolation and final frequency), not only the final pitch.
6. Measure target WCET/RAM and real-time behavior only on a verified target build and hardware; host timing is not target timing.
7. For the PI32v2 failure, retain object files, archive hashes, symbol tables and the exact linker invocation before assigning a root cause.

## 8. Guardrails

- Documentation and test-contract proposal only.
- No production C, JavaScript, WASM, firmware or WebPlayer code changed.
- No branch merge, PR merge, release, firmware flash or hardware mutation.
- No license change.
- No claim of target integration, numerical parity, target timing, hardware operation or flashable firmware.
- Any follow-up implementation requires a separate owner decision and exact-candidate evidence.



## 9. Later candidate review — PR #54 (2026-12-28)

A newer open candidate was inspected after the historical source review above. This addendum does not change the provenance of sections 1–8.

### Candidate identity and workflow evidence

- PR: [#54 — Integration candidate: lag-bounded YIN C/JS parity](https://github.com/d5vnphr62h-lang/fm1une/pull/54)
- Branch: `integration/pr51-pr53-2026-12-25`
- Exact head: `314686c12b51a46fef72e20b38cf05e47268963f`
- Base: `feat/yin-lag-bounded-third-path` at `46e006ef471ea56dad2251ad722cc595c92d09c2`
- WebPlayer CI run #868 / ID `51705649120`: SUCCESS on exact head.
- Decimated YIN O2 benchmark run #28 / ID `51705649103`: SUCCESS on exact head.
- CodeQL run #296 / ID `51705649093`: SUCCESS on exact head.

PR #54 remains Draft/open in the inspected snapshot. These workflow results are host/CI evidence; they do not prove a vendor target build, physical FM-1 operation, iPhone real-time performance or firmware flashability.

### Active detector path: 4096 raw samples, factor-2 decimation

The candidate's active detector is not the literal direct-2048 Option B path:

1. It accepts exactly 4096 mono float samples at 44.1 or 48 kHz.
2. It applies a 63-tap Blackman-windowed low-pass FIR.
3. It decimates by two to 2048 samples.
4. It runs the fixed-overlap YIN core at 22.05 or 24 kHz.
5. The 3.5-cycle guard is evaluated in that decimated domain.

At 65 Hz the 2048-sample detector frame contains approximately 6.0372 cycles at 22.05 kHz or 5.5467 cycles at 24 kHz. Thus 3.5 cycles is compatible with this candidate. This is different from a direct 2048-sample input frame at 44.1/48 kHz, which contains only 3.0180/2.7733 cycles and requires the previously approved 2.75-cycle rule.

The 4096 raw frame spans approximately 92.88 ms at 44.1 kHz or 85.33 ms at 48 kHz. This is analysis-window duration, not measured end-to-end latency or callback execution time.

### Active C/JS parity details

The C API `fm1_pitch_detect_yin_decimated()` performs the FIR and calls the portable YIN core. The portable runtime adapter exposes a decimated detection entry point.

The active AudioWorklet independently performs the same FIR and YIN steps in JavaScript. The active YIN calculation is not a WASM detector call; WASM continues to provide shared pitch guard/ratio and other DSP functions.

The PR #54 active parity test feeds identical deterministic 4096-sample frames to the active Worklet method and a native C vector tool. It compares decimated samples, difference and CMND arrays, input/decimated RMS, voiced state, frequency and confidence. Fixtures include 65 Hz, dominant-harmonic 110 Hz, noisy 220 Hz, 1000 Hz, RMS 0.0020/0.0025/0.0030 and a 15 kHz stop-band case at both 44.1 and 48 kHz. This is substantive host-side parity evidence for those fixtures, not a proof over all possible input signals.

### Separate lag-bounded reference implementation

PR #54 also includes a separate full-overlap `fm1_pitch_detect_yin_lag_bounded()` reference/benchmark path and a standalone JavaScript mirror from PR #53. That JavaScript helper is explicitly not called by active `estimatePitch()`. Its C/JS parity tests and benchmark results must not be reported as though they are tests of the active decimated detector. PR #54 has both paths; the active path remains the fixed-overlap decimated implementation.

### RMS behavior in the candidate

The active parity fixture expects:
- RMS 0.0020: unvoiced;
- RMS 0.0025 and 0.0030: voiced for the specified 220 Hz sine fixtures.

These expectations are encoded in PR #54 tests and pass its CI. They are candidate test-oracle values, not yet a separately signed owner revision of the normative RMS contract. The implementation checks raw input RMS and then the decimated YIN core checks the decimated frame RMS. Both gates and their ordering must remain explicit.

### Reconciliation and remaining decisions

The earlier Option B design input (2048 samples at original rate, 2.75 cycles) remains recorded as owner-approved. PR #54's active 4096-input decimated design is a different architecture, not a literal implementation of that choice. Before promoting either as the product contract, the owner must decide:

1. Keep direct Option B, adopt the 4096-input decimated architecture, or retain both as selectable quality/latency profiles.
2. Confirm whether the 0.0025 RMS floor and the PR #54 fixture labels are normative.
3. Choose the active canonical algorithm: fixed-overlap decimated YIN or the separate full-overlap lag-bounded reference.
4. Measure target RAM/WCET and confirm real FM-1 application/HAL integration.
5. Measure iPhone Safari real-time performance and test recorded human vocals.
6. Test FIR frame-edge behavior and continuity across overlapping analysis windows. Exact C/JS parity does not establish that frame-edge transients are harmless.

No production code, project tests, PR metadata, firmware or hardware was changed during this audit.


## 10. PR #54 follow-up source audit — memory, cadence, FIR boundary and sample-rate behavior

This follow-up is pinned to the same candidate SHA and does not supersede the direct Option B owner-approved baseline.

### Exact source files

Candidate HEAD: `314686c12b51a46fef72e20b38cf05e47268963f`.

- Worklet: `web-player/worklet/fm1-media-processor.js`, blob `bea250ff3fcafedff7de97210c93851e7e79e5da`.
- C implementation: `dsp-core/src/fm1_pitch_detect.c`, blob `849749ff12c75ae6fedffe21d5028c4f10d3f8e1`.
- C header: `dsp-core/include/fm1_pitch_detect.h`, blob `3694d460e29eb4c83eed52fe783355f15167bf20`.
- Active parity test: `web-player/tests/yin-decimated-active-parity.test.mjs`, blob `7e9045a31cc00fcdcb465c34d91a25f0fd9df376`.

### Worklet memory accounting — SOURCE-OBSERVED / DERIVED

The constructor allocates the following five pitch-analysis Float32Arrays:

| Buffer | Elements | Bytes |
|---|---:|---:|
| Circular analysis buffer | 8192 | 32,768 |
| Analysis frame | 4096 | 16,384 |
| Decimated frame | 2048 | 8,192 |
| Difference scratch | 1024 | 4,096 |
| CMND scratch | 1024 | 4,096 |
| **Subtotal** | **16,384** | **65,536 bytes (64 KiB)** |

This subtotal excludes the separate feedback buffer, WASM linear memory, other processor state, browser/runtime overhead and audio-system buffers. It is not a total memory measurement.

The portable C API performs no allocation. Its header requires caller-owned 2048-float decimated storage and two scratch arrays of at least 1024 floats each (16 KiB total workspace). A separate 4096-float input frame adds 16 KiB if it is not already owned/reused by the caller. This is an API-level accounting, not an FM-1 linker-map or runtime RAM measurement.

### Window duration and hop cadence — DERIVED

The worklet uses a 4096-sample raw analysis window and a 2048-sample hop:

| Input rate | Window duration | Hop interval |
|---:|---:|---:|
| 44,100 Hz | 92.88 ms | 46.44 ms |
| 48,000 Hz | 85.33 ms | 42.67 ms |

The hop is the configured interval between analysis attempts after the window fills. It is not end-to-end pitch latency. Window duration is not WCET. No target or iPhone timing measurement was performed in this audit.

### FIR boundary rule — SOURCE-OBSERVED

The C and JavaScript decimators skip taps whose source positions fall outside the current frame. They do not renormalize the remaining coefficients. This is zero-extension/truncated-filter behavior at both frame edges, affecting up to 31 raw input positions per side (up to 16 decimated output positions per side).

The active parity test establishes C/JS agreement for its deterministic frames, not that this edge response is harmless. No dedicated onset/offset-at-boundary, impulse-at-boundary or consecutive-overlapping-frame continuity matrix was found in the inspected active parity test. Add such tests before treating edge behavior as accepted.

### Sample-rate contract asymmetry — SOURCE-OBSERVED

The C decimated API rejects rates other than exactly 44,100 and 48,000 Hz. The active JavaScript `estimatePitch()` path uses `sampleRate / 2` without the same explicit whitelist. The parity matrix covers only 44,100 and 48,000 Hz.

This means the portable C contract and the active JS guard behavior are not explicitly identical outside the tested rates. Other rates remain UNVERIFIED; do not infer C/JS parity or product support there. Define one shared supported-rate contract or add an explicitly scoped JS fallback and tests.

### Updated risk register

| ID | Finding | Evidence class | Remaining proof |
|---|---|---|---|
| YIN-MEM-001 | Worklet pitch-analysis arrays total 64 KiB | SOURCE-OBSERVED / DERIVED | Total process and target memory; firmware caller/linker map |
| YIN-MEM-002 | C decimator requires 16 KiB caller workspace, excluding input frame | SOURCE-OBSERVED / DERIVED | Actual target allocation, alignment, reuse and peak RAM |
| YIN-CADENCE-001 | 4096-sample window / 2048-sample hop yields 85.33–92.88 ms window and 42.67–46.44 ms hop | SOURCE-OBSERVED / DERIVED | End-to-end latency and target WCET |
| YIN-FIR-EDGE-001 | FIR uses truncated taps at frame edges without renormalization | SOURCE-OBSERVED | Edge transient and consecutive-frame stability fixtures |
| YIN-RATE-001 | C whitelist and JS runtime guard are not explicitly symmetrical outside 44.1/48 kHz | SOURCE-OBSERVED | Shared contract and tests for every supported rate |

No product code, existing tests, PR metadata, firmware, hardware or licenses were changed. This remains a documentation-only audit.


## 11. Portable YIN runtime adapter versus actual FM-1 integration

This review is pinned to PR #54 candidate HEAD `314686c12b51a46fef72e20b38cf05e47268963f`. It extends the earlier source audit; it does not change the owner-approved direct Option B baseline.

### Exact source inspected

- `firmware/portable/fm1_firmware_runtime.c`, blob `a2e4c6b4d5bffa1e899be44f0280f1a28a52a53d`.
- `firmware/portable/fm1_firmware_runtime.h`, blob `73d3007da0ec62e0981c408ff58b8890609ad5e3`.
- `firmware/tests/test_fm1_firmware_runtime.c`, blob `76662401d097d14d6a862a92885a4313b9c2b1d0`.
- `firmware/portable/fm1_audio_input.c`, blob `262d1539d277624c9abbf3becbcb7dfe3d1cf705`.
- `firmware/portable/fm1_audio_input.h`, blob `b853931ef2873a81948632320ad73237e785affe`.
- `firmware/tests/test_fm1_audio_input.c`, blob `60fcac9cd7a55889e02d683c09b8a9ffdf79037e`.
- `firmware/README.md`, blob `0fef29a0231b9d82a842581d732a1cdfb87f4cf7`.
- `Makefile`, blob `21c3c782e1f8cb4adc6e64477a1208eb6ac83650`.

### Portable runtime API — SOURCE-OBSERVED

The runtime exposes two separate pitch entry points:
- `fm1_fw_runtime_detect_pitch()`: direct YIN; rejects more than 2048 input samples.
- `fm1_fw_runtime_detect_pitch_decimated()`: calls `fm1_pitch_detect_yin_decimated()` with the caller-provided decimated buffer and YIN scratch arrays.

`Fm1PitchDetectWorkspace` consists of a 2048-float decimated array plus 1024-float difference and CMND arrays (16 KiB total). The header explicitly says the caller owns this workspace and directs static/BSS or dedicated audio-arena placement, not a small realtime callback stack. The workspace is not embedded in `Fm1FirmwareRuntime`; the caller owns lifetime, placement and safe reuse.

### Native firmware-runtime test — SOURCE-OBSERVED

`firmware/tests/test_fm1_firmware_runtime.c` declares a static workspace and calls the decimated runtime wrapper for 4096-sample 65 Hz sine frames at both 44.1 and 48 kHz. It asserts voiced status and frequency within 2 Hz. It also tests the direct wrapper with 2048 samples and rejects a 4096-sample frame through that direct entry point.

The Makefile links this test against the portable runtime and DSP sources and includes it in native `make test`. This is a genuine host-side test of the adapter call, beyond a test of the standalone DSP function. It is not a vendor-target test.

### Audio-input layer is not yet connected to pitch detection — SOURCE-OBSERVED

`fm1_audio_input.c/.h` provide source/format validation, start/stop state, generation/discontinuity counters, dropped-block accounting and immutable session snapshots. The header explicitly documents that this control-plane object is not thread-safe and that the realtime callback must consume a stable immutable snapshot.

The same header marks `FM1_AUDIO_SOURCE_FM1_USB_HOST` as reserved/unvalidated and rejects it in configure until exact FM-1 board/SDK capability is demonstrated. The inspected audio-input module contains no pitch-detector call. The portable input-session abstraction and portable pitch-runtime wrapper are separate pieces; no integration callsite between them was established in this candidate source review.

### Hardware boundary — SOURCE-OBSERVED / UNVERIFIED

The candidate firmware README explicitly says:
- a host-buildable portable adapter scaffold exists;
- no vendor FM-1 target, hardware HAL or flashable firmware image exists;
- F0 hardware fact sheet is a blocking prerequisite.

Therefore the evidence ladder is:

| Layer | Status | Evidence |
|---|---|---|
| C decimator/YIN DSP | SOURCE-OBSERVED | Portable DSP source |
| Runtime wrapper | SOURCE-OBSERVED | Direct and decimated adapter APIs |
| Native adapter invocation | SOURCE-OBSERVED | Host runtime test calls decimated wrapper at 65 Hz / both supported rates |
| Actual target caller / DMA integration | UNVERIFIED | No vendor HAL/callsite established |
| Target RAM, stack, linker map and WCET | HARDWARE-PENDING | No target build/measurement |
| Physical FM-1 audio-to-correction path | HARDWARE-PENDING | No hardware validation |

Do not report the adapter API or native test as target firmware integration.

### Integration risks still open

1. Establish verified hardware revision, SDK, ABI and audio callback ownership.
2. Define lifetime and placement for both the 4096-sample input frame and the 16 KiB workspace; prove static/audio-arena allocation and no concurrent mutation.
3. Define channel/downmix policy and assemble 4096-sample analysis windows from negotiated audio blocks.
4. Define 2048-sample hop scheduling, overlap state and discontinuity reset on dropped blocks, source changes and stop/restart.
5. Publish immutable session format snapshots to the realtime path; do not read mutable control-plane state from the callback.
6. Measure target RAM/stack, detector WCET and callback deadline margin on the exact target.
7. Validate the complete hardware input → analysis window → detector → pitch guard/correction path under separate owner-approved hardware procedure.

No production code, existing tests, PR metadata, firmware, hardware or license was changed by this audit.


## 12. End-to-end audio contract audit — channel policy, windowing, discontinuities and correction orchestration

This section is pinned to PR #54 HEAD `314686c12b51a46fef72e20b38cf05e47268963f`. It documents the current WebPlayer implementation separately from the portable firmware scaffold. It does not promote PR #54's detector architecture over the owner-approved direct Option B baseline.

### Exact additional source inspected

- `web-player/worklet/fm1-media-processor.js`, blob `bea250ff3fcafedff7de97210c93851e7e79e5da`.
- `dsp-core/src/fm1_pitch.c`, blob `798ed1ad02eb21075a0ea4d67212ff779e149a98`.
- `firmware/portable/fm1_audio_input.c`, blob `262d1539d277624c9abbf3becbcb7dfe3d1cf705`.
- `firmware/portable/fm1_audio_input.h`, blob `b853931ef2873a81948632320ad73237e785affe`.
- `firmware/tests/test_fm1_audio_input.c`, blob `60fcac9cd7a55889e02d683c09b8a9ffdf79037e`.
- `firmware/portable/fm1_firmware_runtime.c`, blob `a2e4c6b4d5bffa1e899be44f0280f1a28a52a53d`.
- `firmware/portable/fm1_firmware_runtime.h`, blob `73d3007da0ec62e0981c408ff58b8890609ad5e3`.
- `firmware/README.md`, blob `0fef29a0231b9d82a842581d732a1cdfb87f4cf7`.

### A. Input format and channel policy

**SOURCE-OBSERVED — portable input control plane**

`Fm1AudioFormat` accepts:
- nonzero sample rate;
- one or two channels;
- nonzero frames per block;
- Float32 interleaved format.

The input abstraction validates and snapshots metadata; it does not consume PCM, deinterleave channels, downmix, normalize amplitude or feed the detector. Its host test confirms that a stereo format is accepted as metadata, but does not test any stereo sample processing.

**SOURCE-OBSERVED — current WebPlayer Worklet**

The Worklet reads `inputs[0]?.[0]` and processes that one channel array. It does not average or otherwise combine the other input channels in the inspected `process()` path.

**Conclusion**

There is no established shared firmware/WebPlayer channel-normalization contract. The current WebPlayer behavior is first-channel selection, not mono downmix. A firmware implementation must not silently assume that accepting `channels == 2` means that stereo has been converted to mono.

**PROPOSAL — contract to owner-review**

Choose and specify one deterministic policy for stereo sources:
1. select channel 0 (matching current Worklet behavior); or
2. arithmetic downmix with a defined gain/headroom rule; or
3. a source-specific channel map, explicitly identified in the session format.

The policy must define behavior for mono, stereo, invalid channel counts, non-finite samples and channel imbalance. Add identical deterministic vectors for the selected policy in host C and Worklet tests. Until then, stereo-to-mono semantics are **UNVERIFIED** for firmware and not equivalent across the two layers.

### B. Window assembler and hop scheduling

**SOURCE-OBSERVED — current WebPlayer**

- The Worklet allocates an 8192-sample circular analysis buffer.
- Each analysis frame is the latest 4096 processed mono samples.
- The configured hop is 2048 samples.
- The first analysis attempt occurs only after at least 4096 samples have accumulated; later attempts occur every 2048 samples.
- The detector frame is copied from the circular buffer in chronological order before decimation/YIN.
- The analysis signal is written after the Worklet's input dynamics stage. It is therefore not the raw device input; it is the dynamics-processed mono signal.
- The 4096/2048 cadence belongs to the active PR #54 decimated candidate, not the direct Option B 2048-sample architecture.

**SOURCE-OBSERVED — portable firmware**

No corresponding firmware-side PCM window assembler, ring buffer, overlap manager or hop scheduler was found in the inspected portable input/runtime modules. The runtime adapter accepts a caller-supplied pointer and count; the decimated entry point expects the complete 4096-sample frame. The audio-input abstraction stores negotiated block metadata but does not assemble detector frames.

**Conclusion**

The Worklet's frame assembler is browser-side behavior. It is not evidence that the portable firmware has a matching assembler. A firmware caller still has to turn negotiated input blocks into a continuous mono frame with explicit ownership and overlap semantics.

**PROPOSAL — contract to owner-review**

Specify:
- accepted source block sizes and whether they may vary during a session;
- sample continuity and ordering across blocks;
- exact initial-fill rule;
- exact 4096-frame / 2048-hop behavior for the decimated candidate;
- separate 2048-frame behavior for direct Option B;
- frame ownership and when the detector may read it;
- what happens when a block is short, oversized, duplicated, reordered or absent.

Do not reuse the 4096/2048 assembler as an implicit implementation of Option B. They are separate frame contracts.

### C. Dropped blocks, source changes and discontinuity reset

**SOURCE-OBSERVED — input-session abstraction**

- Configure of a changed source or format increments both `generation` and `discontinuities`.
- Stop from STREAMING increments both.
- `fm1_audio_input_mark_discontinuity()` increments both.
- `fm1_audio_input_mark_drop()` increments only `dropped_blocks`; it does not increment generation or discontinuities.
- A session snapshot contains source, state, format and generation, but not the cumulative dropped/discontinuity counters.
- The header requires serialized control-plane mutation and an immutable snapshot for the realtime callback.

The host test checks these counters and state transitions. It does not connect a discontinuity or dropped-block event to detector, pitch-guard, pitch-slew or window-buffer reset.

**SOURCE-OBSERVED — detector/correction state**

- The portable runtime initializes `Fm1PitchGuard` in `fm1_fw_runtime_init()`.
- The inspected runtime API exposes `fm1_fw_runtime_filter_pitch()`, but no dedicated pitch-guard reset or discontinuity handler.
- The pitch-slew state is also part of the runtime aggregate and is initialized by runtime initialization; no explicit session-reset API was found in the inspected runtime interface.
- The Worklet resets shared pitch/guard state at processor initialization and on selected bypass/unvoiced transitions. In the inspected missing-input branch, it writes silence and returns without explicitly resetting the analysis ring, guard or pitch-slew state.

**Conclusion**

The input abstraction can record a discontinuity, but there is no demonstrated end-to-end event path from that record to clearing stale analysis samples and resetting detector/guard/correction state. A drop counter alone is telemetry; it does not guarantee that the next detector frame is valid or that stale pitch state cannot survive a gap.

**PROPOSAL — contract to owner-review**

Define a single session-generation transition contract:
1. The input adapter publishes a new immutable generation at a block boundary.
2. The realtime owner detects a generation change before consuming the next PCM block.
3. The window assembler discards partial pre-change history and restarts its fill count.
4. Detector-local state and pitch guard are reset according to an explicit API.
5. Pitch-slew/correction state returns to the agreed safe state (normally unity ratio) or follows a separately specified recovery ramp.
6. A dropped block must either be represented as a discontinuity or be covered by an explicitly bounded gap policy. It must not be silently counted while the old window remains contiguous.

The exact response to one lost block versus a source/format change remains a design decision. Do not claim reset correctness from the current counters.

### D. Pitch estimate → guard → target → correction chain

**SOURCE-OBSERVED — Worklet sequencing**

The active Worklet:
1. processes the incoming mono sample through input dynamics;
2. writes that post-dynamics sample into the analysis ring;
3. at each analysis hop, runs the active PR #54 decimated YIN estimator;
4. sends the estimate through the shared WASM pitch guard;
5. converts accepted frequency to MIDI and selects an explicit target, sequence target or scale-quantized target;
6. computes a smoothed pitch ratio through the shared WASM pitch-ratio/slew state, using the analysis hop duration as its time step;
7. applies that ratio through the shared pitch shifter on subsequent audio samples;
8. applies EQ and the remaining output/effect/capture stages.

The detector itself is JavaScript in the Worklet. The guard, ratio/slew, pitch shifter, dynamics and EQ are shared WASM DSP exports in this path.

**SOURCE-OBSERVED — portable firmware API**

The portable runtime exposes separate calls for:
- input dynamics configuration/process;
- direct or decimated pitch detection;
- pitch-guard filtering;
- MIDI quantization;
- pitch-ratio/slew calculation;
- pitch-shifter sample processing;
- EQ configuration/process.

These APIs establish reusable components, not an orchestrated audio callback. No inspected firmware callsite wires input blocks through all of those stages in the Worklet's order. In particular, the audio-input session abstraction has no detector or correction callsite.

**Conclusion**

The current WebPlayer has a connected browser audio path. The portable firmware repository has host-testable DSP/runtime components and an input-session model, but the inspected sources do not establish an equivalent end-to-end firmware pipeline. Component presence and individual host tests are not proof of integration.

### E. Risk register update

| ID | Finding | Evidence class | Remaining proof |
|---|---|---|---|
| AUDIO-CHAN-001 | Portable format accepts mono/stereo metadata; Worklet consumes channel 0 only | SOURCE-OBSERVED | Owner-approved stereo policy and matching C/JS vectors |
| AUDIO-WIN-001 | Worklet assembles 4096-sample frames with 2048-sample hop; no portable firmware assembler found | SOURCE-OBSERVED | Firmware assembler contract, ownership and tests |
| AUDIO-DROP-001 | Drop counter does not itself advance generation/discontinuity | SOURCE-OBSERVED | Define drop-to-gap semantics and tests |
| AUDIO-RESET-001 | No inspected firmware callsite resets window, guard and slew state on input discontinuity | SOURCE-OBSERVED / UNVERIFIED | Explicit reset API and integration test |
| AUDIO-PIPE-001 | Firmware exposes separate input/DSP/runtime components; no end-to-end caller established | SOURCE-OBSERVED | Target callback integration and host orchestration test |
| AUDIO-HW-001 | No vendor target/HAL/flashable image exists in the inspected scaffold | SOURCE-OBSERVED | F0 hardware fact sheet, vendor build and hardware validation |

### F. Evidence boundary and guardrails

- **SOURCE-OBSERVED:** statements above describe the named files at PR #54 HEAD.
- **DERIVED:** timing, memory or behavior inferred from those source values must be labelled separately.
- **UNVERIFIED:** stereo processing parity, portable window assembly, gap recovery and end-to-end firmware orchestration.
- **HARDWARE-PENDING:** actual board audio capture, DMA callback, target memory/stack/WCET, physical FM-1 correction path.
- This section is a project-specific design/audit record. It does not change the shared Option B baseline or promote PR #54.
- Documentation-only: no production code, existing tests, PR metadata, firmware, hardware or license changed.


## 13. Audio Pipeline Integration Contract — proposed state machine and ownership rules

Status: **PROPOSAL — owner review required.** This section translates the source findings in §11–12 into a testable integration contract. It is not an implementation instruction to modify production code, and it does not select between direct Option B and the PR #54 decimated candidate.

### 13.1 Scope and invariants

The contract covers the path from a negotiated audio session to a valid pitch-correction ratio:

`source/session → immutable format snapshot → PCM block validation → channel policy → window assembler → detector → pitch guard → target selection → pitch slew → pitch shifter`

Normative invariants proposed for either detector profile:

1. **One session generation:** every accepted PCM block is associated with exactly one immutable session generation.
2. **No cross-generation windows:** a detector frame must contain samples from one generation only.
3. **No silent gaps:** a missing, duplicated, reordered or malformed block cannot be treated as contiguous audio.
4. **No stale correction:** after a declared discontinuity, the old pitch estimate/guard candidate cannot authorize a new correction frame.
5. **Bounded callback:** no allocation, locks, logging, filesystem, network or UI work in the realtime callback.
6. **Single ownership:** each mutable DSP state and scratch buffer has one realtime owner; control/UI code communicates through immutable snapshots or bounded queues.
7. **Profile identity:** frame size, hop, sample-rate support, RMS policy and cycle guard are selected as one named detector profile. Values from different profiles must not be mixed.
8. **Fail-safe output:** invalid input or invalid session state produces a defined safe correction behavior; it must not reuse an unqualified previous estimate indefinitely.

### 13.2 Proposed lifecycle state machine

The following states are logical pipeline states. They are not a claim that the current `Fm1AudioState` enum already implements them.

| Pipeline state | Entry condition | Permitted action | Exit condition |
|---|---|---|---|
| STOPPED | No active capture session | No input consumption; output path follows explicit stopped policy | Valid source/format configured |
| CONFIGURED | Valid immutable session snapshot published | Allocate/assign owned buffers outside callback; initialize selected detector profile | Start accepted |
| PRIMING | First block of current generation accepted | Validate blocks, normalize channels, fill a fresh analysis window | One complete valid frame exists |
| TRACKING | Complete frame and contiguous current-generation stream | Run detector, guard, target and correction stages | Invalid block, gap, generation change, stop or fatal error |
| DISCONTINUITY | Gap, drop, format/source change, sequence error or explicit discontinuity | Reject partial window; invalidate current estimate; move correction toward safe state | Reset completed and new generation confirmed |
| RECOVERY | New generation is valid and reset is complete | Re-prime from new-generation samples; do not use old frame history | Fresh complete frame passes detector/guard |
| ERROR | Unsupported format/profile, buffer invariant failure or unrecoverable adapter error | Stop consuming invalid stream; publish diagnostic; use safe output policy | Explicit reconfigure/restart |

**Transition rule:** TRACKING must not transition directly to a new TRACKING generation. Every generation change passes through DISCONTINUITY and RECOVERY (or CONFIGURED/PRIMING after a full stop/reconfigure). This prevents old and new samples or state from being combined.

### 13.3 Session generation and block descriptor

**PROPOSAL — block descriptor**

Every block delivered to the realtime pipeline should carry, directly or through an immutable queue/session envelope:

- session generation;
- source identity;
- sample rate;
- channel count and channel-layout policy identifier;
- sample representation and interleaving;
- frame count actually delivered;
- monotonic block sequence number;
- discontinuity/drop indication;
- pointer/ownership lifetime contract.

The current `Fm1AudioInputSnapshot` contains source, state, format and generation, but not a block sequence number, per-block frame count, channel-policy ID or discontinuity token. Those additions are proposals, not existing fields.

**Generation rules proposed:**

- A source or format change creates a new generation.
- Stop/restart creates a new generation.
- Any lost, duplicated, reordered or malformed block invalidates continuity. The adapter must publish a discontinuity before any later block is admitted to the current analysis window.
- A drop counter is diagnostic only; it is not a substitute for a continuity event.
- Counter wrap must be handled explicitly. Equality alone is not sufficient if a consumer can retain a snapshot across a full wrap interval; use bounded queue ownership and a documented wrap policy.

The current implementation increments `generation` and `discontinuities` on configure changes, stop from STREAMING and explicit `mark_discontinuity()`. `mark_drop()` increments only `dropped_blocks`. This is the source-observed gap that the proposed block contract must resolve.

### 13.4 Buffer and state ownership

| Resource | Proposed owner | Lifetime / rule |
|---|---|---|
| Mutable `Fm1AudioInput` control object | Serialized control-plane owner | Never read or mutated directly by realtime callback |
| Immutable session snapshot | Realtime session consumer | Published atomically/at a defined block boundary; stable for that generation |
| Incoming DMA/driver block | Platform audio adapter | Must remain valid until copied or consumed; ownership and deadline explicit |
| Channel-normalized PCM | Realtime pipeline | One defined mono representation before detector windowing |
| Analysis ring/window | Window assembler | Realtime-owned; cleared logically on generation change |
| Detector scratch workspace | One detector invocation owner | Preallocated; no stack allocation on a constrained callback; no concurrent reuse |
| Pitch guard and pitch-slew state | One correction-pipeline owner | Reset/invalidated as part of discontinuity transition |
| Pitch-shifter state | Audio-output owner | Reset or transitioned according to a click-safe recovery policy |
| Telemetry snapshot | Producer/consumer boundary | Copy/read without blocking or exposing mutable DSP state |

The portable runtime currently places pitch guard, pitch slew, pitch shifter, dynamics and EQ in one `Fm1FirmwareRuntime` aggregate. The decimated YIN workspace is caller-owned and separate. The proposed ownership model must explicitly decide whether the entire runtime aggregate is callback-owned or whether any stages are split across tasks; concurrent mutation is prohibited unless a synchronization contract is separately proven.

### 13.5 Discontinuity handling sequence

**PROPOSAL — required order before accepting another detector frame:**

1. Detect a generation mismatch, sequence gap, block drop, invalid block metadata or explicit discontinuity before appending that block to the current analysis window.
2. Stop appending samples from the old generation.
3. Invalidate the partially assembled window and reset its fill/hop counters; old ring memory may remain physically allocated but must be logically unreachable.
4. Invalidate the last detector estimate and any pending target derived from it.
5. Reset pitch-guard history, including voiced state, last frequency, candidate frequency and jump-confirmation count.
6. Reset pitch-slew history and define the ratio transition to unity (or another explicitly approved safe ratio). Do not assume that merely changing a target ratio resets internal slew state.
7. Reset or safely transition pitch-shifter history. The exact click-safe behavior requires DSP review and audio tests.
8. Reset any profile-specific filter/decimator history. For the current PR #54 FIR implementation, each frame is filtered independently with truncated edge taps; a future streaming FIR implementation would have additional history that must also be invalidated.
9. Publish a discontinuity diagnostic with old/new generation, cause and affected block sequence.
10. Enter RECOVERY and collect only samples from the new generation. No correction update is authorized until a complete new frame passes the selected detector and guard contract.

The current portable runtime header exposes no dedicated session-discontinuity reset API for pitch guard and pitch slew. Reinitializing the whole runtime would also reset unrelated state (for example dynamics/EQ/sequence), so it must not be assumed to be the correct selective reset without an explicit design decision. The current input-session counters do not perform these resets.

### 13.6 Detector profile binding

The assembler must be parameterized by one immutable profile selected before streaming.

| Profile ID | Input frame | Hop | Detector rate | Cycle rule | Status |
|---|---:|---:|---:|---:|---|
| DIRECT_OPTION_B | 2048 mono samples | To be specified by owner-approved timing contract | Original rate | 2.75 minimum cycles | Owner-approved design baseline |
| DECIMATED_PR54 | 4096 mono samples | 2048 samples | Original rate / 2 after FIR decimation | 3.5 minimum cycles in decimated domain | Separate candidate; not promoted |

For either profile, the implementation must reject or explicitly route unsupported sample rates. PR #54 C accepts exactly 44.1/48 kHz while the active JS path does not apply the same explicit whitelist. A profile cannot be considered portable until C and JS/target sample-rate behavior is identical or the allowed divergence is documented and tested.

The RMS gate and voiced/unvoiced oracle remain separately owner-controlled. PR #54 fixture outcomes at 0.0020/0.0025/0.0030 are candidate test expectations, not a normative change to the acceptance contract.

### 13.7 Required verification matrix

These tests are proposed contract tests. Passing them on a host does not establish hardware behavior.

| ID | Scenario | Required assertion |
|---|---|---|
| AP-01 | Mono contiguous blocks | Correct frame assembly, exact sample order and expected frame/hop boundaries |
| AP-02 | Stereo input | Selected channel policy is deterministic and identical in host C and Worklet tests |
| AP-03 | Source change between blocks | Old-generation samples never appear in a new-generation frame |
| AP-04 | Sample-rate or channel-format change | Old profile/window is invalidated before new-format samples are consumed |
| AP-05 | One dropped block | A continuity event occurs; no frame spans the missing interval |
| AP-06 | Duplicate block sequence | Duplicate is rejected and current window invalidated |
| AP-07 | Reordered block sequence | Reordered block is rejected; no false contiguous frame is emitted |
| AP-08 | Short/oversized block | Explicit reject/fragment policy; no out-of-bounds read or implicit zero padding |
| AP-09 | Stop during partial window | Partial history is invalidated; restart begins from a fresh generation |
| AP-10 | Discontinuity while voiced | Guard and correction state are invalidated according to the approved recovery policy |
| AP-11 | Recovery with insufficient samples | No detector result or stale correction is emitted before a full valid frame |
| AP-12 | Recovery with fresh voiced signal | New estimate is accepted only from new-generation samples |
| AP-13 | Unsupported rate/profile | Deterministic rejection or explicitly specified fallback; no C/JS silent divergence |
| AP-14 | Buffer ownership stress | No concurrent workspace use, mutation-after-publish or callback-stack workspace |
| AP-15 | Invalid/non-finite PCM | Deterministic reject/sanitize behavior and diagnostic; no NaN/Inf propagation |
| AP-16 | Sustained streaming | Bounded callback execution and no allocation/lock/logging in realtime path |

For AP-01 through AP-15, record exact source SHA, compiler/runtime, fixture identity and expected outputs. AP-16 requires target WCET and callback-deadline evidence; host timing is insufficient.

### 13.8 Acceptance gates and evidence ladder

1. **DESIGN PROPOSAL:** state machine, block contract, ownership and reset semantics reviewed and owner-approved.
2. **SOURCE-OBSERVED:** implementation callsites and state transitions inspected at exact commit.
3. **CI-PROVEN:** deterministic host tests pass on the exact candidate SHA; test names and run IDs retained.
4. **TARGET-BUILD-PROVEN:** vendor target compiles and links with exact SDK/ABI; linker map and memory placement retained.
5. **HARDWARE-PROVEN:** verified board revision runs capture-to-correction tests with measured RAM, stack, WCET, latency, dropout recovery and audio quality.

No lower evidence class substitutes for a higher one. In particular, host tests do not establish target integration or hardware timing.

### 13.9 Open owner decisions — no implicit defaults

The following require explicit owner review before implementation:

1. Stereo policy: channel 0, defined downmix or source-specific mapping.
2. Whether block drops always force a new generation or whether a narrowly bounded gap policy is allowed.
3. Exact safe correction behavior during DISCONTINUITY/RECOVERY: immediate unity, bounded ramp to unity or mute/bypass.
4. Whether detector profile is selected at build time or session configuration time; no automatic switch between DIRECT_OPTION_B and DECIMATED_PR54.
5. Exact analysis hop for DIRECT_OPTION_B.
6. Whether dynamics state is preserved or reset across an input discontinuity.
7. Whether the sequence engine continues, pauses or resets when audio capture is interrupted.
8. Which task owns pitch shifter state and how reset avoids clicks.

Until these decisions are approved, the table above is a proposed test contract, not production acceptance criteria.

### 13.10 Guardrails

- No production code or existing test changed.
- No PR was created or merged.
- No firmware was built for or flashed to physical FM-1 hardware.
- No hardware, license or release state changed.
- The owner-approved direct Option B baseline remains unchanged.
- PR #54 remains a separate decimated candidate.


## 14. DSP state recovery — source audit and answers to Claude question set

Date: 2026-12-28  
Status: **SOURCE AUDIT / DESIGN RECOMMENDATIONS. No implementation approval.**  
Candidate: PR #54 HEAD `314686c12b51a46fef72e20b38cf05e47268963f`.

### 14.1 Executive conclusion

The active WebPlayer has component-level reset operations and uses some of them on bypass and repeated-unvoiced transitions. It does **not** implement a unified input-discontinuity recovery transaction. In particular, the missing-input branch returns silence without invalidating the analysis ring/window or resetting the pitch guard, pitch slew, dynamics, EQ or pitch-shifter state. The analysis buffer and hop counters therefore survive an input absence; after input resumes, a later analysis frame can contain pre-gap and post-gap samples. This is a concrete stale-window risk.

The portable firmware runtime is a host-buildable collection of separately callable DSP components. It has no demonstrated end-to-end audio callback and no selective recovery API coordinating its mutable state. Calling `fm1_fw_runtime_init()` would clear the whole runtime, including sequence state and configuration/state in unrelated components; it is not an acceptable implicit selective reset.

No inspected source or test proves click-free recovery, target integration, hardware recovery or real-time deadline compliance.

### 14.2 Candidate identity and evidence scope

Exact candidate HEAD: `314686c12b51a46fef72e20b38cf05e47268963f`.

Relevant source blobs are listed in §14's companion stand-alone Claude brief and were independently fetched at the candidate branch during this review. Principal files:
- `web-player/worklet/fm1-media-processor.js` — active browser pipeline and missing-input branch.
- `dsp-core/src/fm1_wasm.c` — static WASM state and exported reset wrappers.
- `dsp-core/src/fm1_pitch.c`, `fm1_dynamics.c`, `fm1_eq.c`, `fm1_pitch_shifter.c` — component state transitions.
- `firmware/portable/fm1_firmware_runtime.c/.h` — portable aggregate and wrappers.
- `firmware/portable/fm1_audio_input.c/.h` — control-plane generation/drop counters.
- `firmware/tests/test_fm1_firmware_runtime.c`, `dsp-core/tests/test_fm1_pitch.c`, `test_fm1_dynamics.c`, `test_fm1_eq.c`, `test_fm1_pitch_shifter.c` — existing host test scope.

This section distinguishes **SOURCE-OBSERVED** behavior from **DERIVED** consequences and **PROPOSAL**. It does not claim that all test files have been rerun in this documentation turn.

### 14.3 Call-path answers

#### WebPlayer

The source-observed active path is:

`inputs[0]?.[0]`
→ input dynamics
→ mono analysis ring
→ 4096-sample frame / 2048-sample hop
→ active JS FIR decimation and YIN
→ WASM pitch guard
→ MIDI/target and sequence selection
→ WASM pitch-ratio/slew
→ WASM pitch shifter
→ WASM EQ
→ effects/output and record buses.

Important branches:
- If `input` is absent, `process()` fills available outputs with zero and returns immediately. It does not call `advanceSequence()`, dynamics, detector, guard, ratio, shifter or EQ. It does not clear `analysisBuffer`, reset `writeIndex`, `analysisSamples` or `samplesSinceAnalysis`, or reset feedback/effect state.
- With a present input block, sequence advancement occurs using `input.length`, before processing samples. The sequence therefore advances on input frames, not on an independent wall clock.
- Repeated unvoiced detector frames call guard update with zero. After more than three unvoiced frames, the Worklet sets `pitchRatioTarget = 1` and calls `resetPitch()`.
- A bypass-state transition resets the pitch-shifter buffer and EQ filter histories and sets local pitch ratio/target to unity.
- The per-block dynamics configure call is made with `enabled=0` during bypass and `enabled=1` otherwise. A dynamics enabled-state change resets envelopes/gains but does not reset high-pass input/output history.
- EQ is configured and processed only while processing is enabled. The bypass transition's explicit EQ reset clears filter history.

**Finding:** none of these branches is an all-component input-gap recovery path. In particular, the missing-input branch is a silence return, not a DSP-state reset.

#### Portable firmware

The portable runtime exposes separate calls for dynamics configure/process, direct and decimated pitch detection, pitch guard filter, MIDI quantization, pitch ratio/slew, pitch-shifter sample processing, and EQ configure/process. The inspected `Fm1FirmwareRuntime` groups sequence, scale context, slew, guard, shifter, dynamics and EQ.

No inspected callsite connects the audio-input session abstraction to a window assembler, detector, guard, target, slew and shifter as one callback. The portable input module records session metadata and counters; it does not process PCM or invoke DSP reset functions.

`fm1_fw_runtime_tick()` advances sequence state only when its caller supplies nonzero frames and a nonzero sample rate. Whether it is called during capture loss is an external caller policy, not specified by this portable module.

### 14.4 State inventory and exact reset semantics

| Component | Mutable runtime state | Reset/init effect | Configure effect and important limitation |
|---|---|---|---|
| Dynamics | HP previous input/output; gate envelope/gain; compressor envelope/gain | `fm1_dynamics_reset` clears HP history and restores envelopes/gains to neutral values. Init clears full struct and sets gains to 1. | First configure or sample-rate change resets all dynamic state. Enabled toggle resets envelopes/gains only. Same-rate parameter changes preserve HP and envelope history. |
| EQ | Four bands × x1/x2/y1/y2 plus coefficients | `fm1_eq_reset` clears only x/y histories; coefficients and sample rate remain. Init clears the struct. | First configure or sample-rate change resets histories. Same-rate coefficient changes preserve filter histories. |
| Pitch guard | voiced; jump confirmations; last Hz; candidate Hz; enter/exit confidence; max jump ratio | `fm1_pitch_guard_init` clears tracking state and restores thresholds. No separate portable runtime reset wrapper; full runtime init calls guard init. | Filter releases state on invalid/low-confidence input. A large jump may return the old last Hz for up to confirmation frames. |
| Pitch slew | current semitones; target semitones; initialized | No dedicated C reset API in `fm1_pitch.h`. Zero-initialized state starts at unity. WASM reset explicitly zeros current/target and clears initialized. | Each update smooths current toward target. Resetting the guard does not reset slew. |
| Pitch shifter | delay buffer[4096]; sample rate; buffer length; delay span; minimum delay; write index; phase; initialized | Reset clears buffer, write index and phase, preserving configured lengths/rates. Init clears the whole struct and configures delay geometry. | Runtime wrapper initializes if absent or sample rate changes. This is not a coordinated reset of guard/slew/dynamics/EQ. |
| Analysis/window | Worklet ring (8192 floats), analysis frame (4096), decimated frame (2048), write index, analysis sample count, samples-since-hop | No explicit input-discontinuity reset call observed in missing-input branch. | Ring is continuously overwritten only when input exists; pre-gap history can remain available after resume. |
| Sequence | running/index/elapsed samples/last note/target/rest/effect/retune | Explicit stop clears sequence progress/target state; no gap-specific reset. | Worklet advances by input block length; portable runtime advances by externally supplied frames. |

#### WASM versus portable C pitch-slew reset

`fm1_wasm_pitch_ratio_reset()` writes:
- `pitch_state.current_semitones = 0`;
- `pitch_state.target_semitones = 0`;
- `pitch_state.initialized = 0`.

These are exactly the three fields in `Fm1PitchSlew`. The update path calls the same `fm1_pitch_slew_note_ratio()` implementation used by portable C. Therefore the WASM reset's **field-level semantics** match a zero-initialized `Fm1PitchSlew` object. There is no exported wrapper for a caller-owned portable runtime's `pitch_slew`; the portable equivalent would be an explicit selective state reset or safe zero initialization under its owner.

This proves only pitch-slew state equivalence. It does not reset pitch guard, pitch shifter, detector history, dynamics, EQ or sequence.

### 14.5 Input discontinuity and stale-state findings

The portable input abstraction:
- increments generation and discontinuity count on source/format change;
- increments generation and discontinuity count on stop from STREAMING;
- increments both on explicit `mark_discontinuity()`;
- increments only `dropped_blocks` on `mark_drop()`;
- publishes snapshots containing source/state/format/generation, not per-block sequence or drop identity.

The control object is explicitly not thread-safe; its header requires serialized control-plane mutation and immutable snapshots for realtime use.

The WebPlayer Worklet has no corresponding generation token on each PCM block. The absent-input branch does not invalidate its ring or hop counters. Consequently:
1. a gap is not represented as a new analysis generation in the Worklet;
2. pre-gap samples can remain in the circular buffer;
3. the next estimate can be scheduled using the pre-gap hop counter;
4. an analysis frame can combine samples from before and after the gap;
5. the old pitch guard and slew state can remain active until later detector logic changes them.

These are source-based consequences. Whether a particular gap produces an audible pitch error depends on timing and signal; that requires tests.

### 14.6 Output behavior and click/transient risk

There is no single output policy for a declared discontinuity in the current portable runtime.

- Worklet missing-input path: output and record buses are filled with silence for that block. It does not explicitly set the correction ratio to unity or reset the shifter; shifter state simply is not advanced while the early return occurs.
- Worklet unvoiced path: after more than three unvoiced analysis frames, ratio target is set to unity and pitch-slew is reset. This is not an immediate buffer reset.
- Worklet bypass transition: shifter buffer and EQ histories are reset; ratio/target become unity.
- Portable runtime: pitch ratio is whatever the caller last obtained or supplies; pitch-shifter processing is a separate call. No discontinuity policy is encoded.

Resetting at arbitrary nonzero signal phase is not proven click-free:
- dynamics reset changes HP/envelope memory and can change the next output trajectory;
- EQ reset discards biquad history while retaining coefficients, changing the filter's transient response;
- shifter reset discards delayed samples and phase; at non-unity ratio its first output samples may be materially different from uninterrupted processing;
- setting ratio to unity avoids continued pitch displacement but does not itself guarantee phase-continuous transition from an active delay-line trajectory.

**PROPOSAL:** separate *state invalidation* from *audible transition*. On discontinuity, invalidate analysis/estimate/guard/slew so stale correction cannot be authorized. Then use an explicitly specified safe-output transition (for example a bounded ramp toward unity or a short controlled mute/bypass), reset/prime state while output is safely controlled, and only re-enable correction after a complete fresh frame from the new generation passes detector and guard. This is a design option, not an existing behavior or measured click-free guarantee.

### 14.7 Dynamics and EQ recovery policy — recommendation for owner review

A one-block dropout, a long capture stop, a source change and a sample-rate change should not automatically be treated as identical events.

Recommended policy shape:
- **Any continuity break:** invalidate analysis window, pending estimate, guard candidate and old correction target. Never combine pre-gap and post-gap PCM.
- **Short declared gap with same source/rate:** reset or explicitly re-prime input dynamics filter/envelope state under a documented transition; do not silently carry detector state. Whether EQ/shifter history is retained during a very short gap is a separate output-continuity choice and must be measured.
- **Stop/start or source change:** new generation; clear detector/window and pitch tracking; reinitialize/reset dynamics and any source-dependent filter state; keep user parameters and static EQ coefficients/configuration, but clear EQ history at a controlled output boundary.
- **Sample-rate change:** rebuild rate-dependent coefficients and shifter geometry; invalidate all frame, detector, guard, slew and filter histories associated with the previous rate.
- **Bypass:** preserve user parameter values. Reset or safely transition effect histories as current UI semantics require; do not treat bypass as proof of input-session recovery.

No blanket recommendation to reset the entire runtime. Sequence configuration, scale, user parameters and transport intent should be separate from transient audio/DSP history.

### 14.8 Sequence behavior

In the Worklet, `advanceSequence(input.length)` is called only after a valid input channel is obtained. Missing input returns before sequence advancement. Thus sequence progress pauses while the Worklet receives no input channel. If input is present but contains silence, sequence continues advancing.

In portable firmware, `fm1_fw_runtime_tick()` advances by caller-supplied frames; no audio-input generation is passed to it. It may pause or continue depending on its caller.

**Conclusion:** Worklet pause-on-missing-input is observed behavior, not an explicit cross-platform sequence contract. Owner decision required: pause with capture timeline, continue on independent clock, stop, or retain step but invalidate its pitch target. Do not silently force portable firmware to one behavior before this is decided.

### 14.9 Existing test coverage versus missing recovery tests

Existing host tests cover component behavior, not end-to-end discontinuity recovery:
- pitch tests exercise guard entry/exit, jump confirmation and slew convergence; no demonstrated full session-generation recovery.
- dynamics tests exercise filter/gate/compressor behavior and reset to isolate non-finite-input assertions; they do not prove gap recovery or click-free reset.
- EQ tests exercise filter response and reset between measurement cases; they do not prove discontinuity recovery.
- shifter tests exercise unity, octave shift, finite output and reset determinism; they do not measure transient/click behavior when reset during active correction.
- runtime test exercises sequence ticking and individual DSP wrappers; no audio-session-to-runtime recovery orchestration is tested.
- No inspected test proves that pre-gap PCM, guard history, slew target or shifter buffer cannot affect a post-generation frame.

The known PR #54 CI success is evidence for its named workflows on that exact SHA, not a recovery-specific test result. Recovery behavior remains **UNVERIFIED** until dedicated tests exist and run on an identified candidate.

### 14.10 Proposed recovery test matrix

| ID | Test | Host-observable pass criterion | Higher-level evidence |
|---|---|---|---|
| REC-01 | One lost block while voiced | Generation/gap event; no emitted frame spans gap; guard/target invalidated | Target adapter |
| REC-02 | Multiple lost blocks | Same invariant; no stale correction held indefinitely | Target + sustained run |
| REC-03 | Stop/start with partial window | Partial ring logically invalid; fresh full frame required | Target |
| REC-04 | Source change | Old-generation blocks rejected; new source starts with fresh state | Hardware source path |
| REC-05 | Sample-rate change | New coefficients/geometry; no old-rate state reused | Target build + hardware |
| REC-06 | Silence → voiced recovery | No estimate/correction until a full fresh valid frame and guard acceptance | Host + recorded vocals |
| REC-07 | Large pitch jump across gap | Pre-gap last_hz cannot suppress/authorize post-gap candidate | Host |
| REC-08 | Reset while shifter active | Defined safe transition; bounded discontinuity metric; no stale delay samples | Audio capture/hardware |
| REC-09 | EQ reset with nonzero history | Defined output transient bound; coefficients preserved as specified | Host audio metric + listening |
| REC-10 | Dynamics reset with nonzero HP/envelopes | Defined peak/RMS transient and recovery time | Host audio metric + listening |
| REC-11 | Sequence during input loss | Behavior matches owner-approved pause/continue/stop contract | Host + platform clock |
| REC-12 | Cross-generation contamination | Poison pre-gap samples/state; prove none affects first accepted post-gap frame/output | Host + target |
| REC-13 | Drop counter versus continuity | Drop must trigger or be paired with explicit gap/generation event | Host |
| REC-14 | Repeated stop/start and format churn | No stale buffers, races, allocation or unbounded reset work | Target stress |
| REC-15 | Sustained recovery stress | Callback deadline margin and WCET remain bounded | Target hardware only |

For REC-08 through REC-10, measure peak sample discontinuity, short-window RMS envelope, DC offset, settling time and, where possible, a click/transient metric. Listening is useful but does not replace captured measurements. For target claims, retain board revision, SDK/ABI, linker map, buffer placement, callback period and WCET/deadline margin.


### 14.10A Additional coverage and per-test evidence identity

The matrix above is extended by the following explicit case:

| ID | Test | Host-observable pass criterion | Higher-level evidence |
|---|---|---|---|
| REC-16 | Prolonged unvoiced input followed by continued silence and later voiced input | No stale voiced estimate or correction target survives the unvoiced interval; no correction resumes until a complete fresh valid frame passes the detector and guard | Host deterministic fixtures; recorded-vocal replay; target/hardware only for real-time and audible-transition claims |

REC-16 is distinct from REC-06: REC-06 checks silence-to-voiced re-priming, while REC-16 checks the detector/guard/slew lifecycle across a sustained unvoiced interval, including repeated unvoiced frames and the later return of voice. It must observe guard state, last/candidate frequency, confidence/voiced status, pitch-slew current/target/initialized fields, emitted ratio and output samples. It must not assume that the current Worklet's “more than three unvoiced frames” behavior is a cross-platform normative rule.

**Per-test provenance record — required for every future REC run:**

- repository and branch;
- exact candidate commit SHA (full 40-character SHA);
- exact test ID and test/harness path;
- blob SHA for each production source file exercised and each test file;
- fixture identity and SHA-256 for input PCM/configuration vectors;
- build/compiler/toolchain identity and flags for native/target runs;
- target board revision, SDK/ABI and linker-map identity where applicable;
- raw output capture identity and SHA-256 for audio/transient measurements;
- measured values and pass/fail criteria, including callback period/WCET/deadline margin where relevant;
- evidence class, explicitly separating host CI from target-build and physical-hardware proof.

A CI run is **CI-PROVEN only for the exact commit and named workflow/test set actually executed**. A host test must not be relabelled target-proven or hardware-proven. If the tested commit differs from the audited candidate HEAD, record both SHAs and explain the difference; do not silently transfer evidence between commits.


### 14.11 Proposed recovery sequence

**PROPOSAL — not implemented:**

1. Detect a generation change, missing block, drop, sequence error or format mismatch before appending samples.
2. Reject the discontinuous block and stop adding samples to the old window.
3. Invalidate the old window/hop counters, pitch estimate, pending target and guard candidate.
4. Move audible correction toward an owner-approved safe state (bounded unity ramp or controlled mute/bypass); do not assume resetting DSP memory itself is click-free.
5. Reset pitch slew and choose an explicit shifter policy; reset/prime shifter only at a safe output boundary.
6. Reset dynamics state when its input continuity is broken; preserve parameter values. Reconfigure on rate change.
7. Clear EQ history at a controlled boundary while preserving/recomputing coefficients according to the new sample rate and user parameters.
8. Preserve sequence configuration and transport state, but apply the owner-approved pause/continue/stop policy and invalidate any stale note target if required.
9. Publish recovery diagnostics (old/new generation, cause, dropped sequence, selected profile).
10. Re-prime from new-generation PCM only. No correction update until one complete valid frame has passed the selected detector and guard.
11. Ramp back into correction according to the approved transition contract.

### 14.12 Owner decisions still required

1. Does every dropped block force a new generation, or is a bounded gap policy permitted?
2. What is the safe output during DISCONTINUITY/RECOVERY: ramp to unity, controlled mute/bypass, or another defined behavior?
3. Should shifter state be reset while muted, drained, or transitioned through unity? What transient bound is acceptable?
4. Reset dynamics on every gap, or only on longer gaps/source/rate changes? Define the gap boundary in samples/time.
5. Reset EQ history on every gap or preserve it for bounded short gaps? Define output transient criteria.
6. Sequence behavior on input loss: pause, continue on independent clock, stop, or hold step while invalidating target?
7. Does bypass preserve transport and user settings while resetting only effect history?
8. Who owns the atomic generation transition and all mutable DSP state in the future firmware callback?
9. Is recovery required to be bit-identical between WebPlayer and portable firmware, or only behaviorally equivalent under a shared contract?

### 14.13 Evidence ledger

| Claim | Evidence class | Boundary |
|---|---|---|
| Worklet missing-input branch outputs silence and returns without clearing analysis ring/hop counters | SOURCE-OBSERVED | Exact PR #54 Worklet source |
| Worklet sequence advances only when an input channel exists | SOURCE-OBSERVED | Exact Worklet call order |
| WASM pitch-slew reset clears the three Fm1PitchSlew fields | SOURCE-OBSERVED | Exact WASM wrapper and C struct |
| Dynamics enabled toggle resets envelopes but not HP history | SOURCE-OBSERVED | Exact C implementation |
| EQ reset clears x/y histories but preserves coefficients | SOURCE-OBSERVED | Exact C implementation |
| Shifter reset clears buffer/index/phase | SOURCE-OBSERVED | Exact C implementation |
| A resumed analysis can combine pre-gap and post-gap samples | DERIVED | Worklet ring persists and no generation invalidation is present |
| A reset during non-unity shift may cause a transient | DERIVED / UNVERIFIED magnitude | Algorithmic state discontinuity; requires captured audio |
| Existing host tests do not prove end-to-end gap recovery | SOURCE-OBSERVED | Inspected test scope |
| Recovery can be click-free on FM-1 | HARDWARE-PENDING | No target/hardware measurement |
| Complete portable firmware recovery orchestration exists | UNVERIFIED / not found in inspected sources | No callsite/API found; vendor target remains absent |


### 14.15 Minimal future implementation and verification sequence

**Planning only — no implementation is authorized by this audit.** The smallest safe sequence is:

1. **Resolve owner decisions first.** Approve drop-to-generation semantics, safe-output transition, shifter reset/prime behavior, dynamics/EQ gap policy, sequence behavior, realtime state ownership and the required WebPlayer/firmware equivalence level. Freeze the selected detector profile for each implementation target; do not silently replace direct Option B with PR #54 decimation.
2. **Specify the session boundary.** Define the immutable block descriptor and generation transition, including block sequence, gap/drop representation, sample rate, channel policy and ownership. Keep control-plane mutation outside the realtime callback.
3. **Add selective state operations.** Introduce narrowly scoped reset/re-prime operations for analysis window, guard, slew, shifter, dynamics and EQ as approved. Preserve user parameters, scale and sequence configuration unless an owner decision explicitly says otherwise. Do not use whole-runtime initialization as a shortcut.
4. **Implement one recovery coordinator.** It must detect discontinuity before append, invalidate all pre-generation history, apply the approved safe-output transition, reset/re-prime component state and reject correction until a complete fresh frame is accepted.
5. **Prove host behavior before target integration.** Add deterministic REC-01..REC-14 and REC-16 coverage, including REC-12 poisoned pre-generation state. Assert state fields, accepted frame generation, emitted ratio and output samples. Add REC-08..REC-10 transient metrics. Run the existing suite unchanged alongside the new tests.
6. **Integrate only after the hardware contract exists.** Establish exact board revision, vendor SDK/ABI, audio callback and DMA ownership, memory placement and timing budget. Add target build, linker-map, stack/RAM and WCET evidence. The current portable scaffold does not establish this layer.
7. **Run separate physical validation.** Under an owner-approved pre-flash/rollback procedure, validate real input loss, source/rate change, stop/start, recovery audio, sequence behavior and transient limits on the physical FM-1. Hardware evidence must identify the exact firmware image and board revision.

**Stop gates:** do not proceed from step 1 without owner decisions; do not claim portable end-to-end integration before step 4 and its host tests; do not claim target readiness before step 6; do not claim hardware behavior before step 7. These steps do not authorize a merge, firmware flash, release, license change or modification of another project.



### 14.16 Test execution layers and observable pass criteria

The following is an execution plan, not a claim that these tests already exist. “Host first” means a deterministic native C/JS test can validate the contract without a physical FM-1. It does not establish target timing or hardware behavior.

| REC | First executable layer | Required observables and pass evidence | Higher layer still required |
|---|---|---|---|
| REC-01 one lost block while voiced | Host C + Worklet harness | Block sequence/generation; accepted frame generation; window fill/hop counters; guard voiced/last/candidate fields; slew current/target; output ratio. No frame or estimate may consume samples across the declared gap. | Target callback integration |
| REC-02 multiple lost blocks | Host C + Worklet harness | Same state as REC-01 plus gap duration and proof stale correction is not held indefinitely. | Target sustained run |
| REC-03 stop/start with partial window | Host C + Worklet harness | Pre-stop fill count and ring poison pattern; post-start fill count; first accepted frame contains only new-session samples. | Target buffer ownership |
| REC-04 source change | Host input abstraction + orchestration harness | Old/new source IDs and generations; old-generation block rejection; fresh-window priming. Existing input test covers metadata transitions only, not DSP integration. | Physical source switch and capture path |
| REC-05 sample-rate change | Host DSP + orchestration harness | Old/new rate; coefficient and shifter geometry identity; reset histories; no previous-rate samples/state used. | Verified vendor target build and hardware rate change |
| REC-06 silence → voiced | Host deterministic PCM replay | No accepted pitch/ratio until complete fresh frame; voiced decision, confidence, guard output and ratio recorded. | Recorded real vocals; hardware latency |
| REC-07 large pitch jump across gap | Host C + Worklet harness | Pre-gap last/candidate Hz poisoned to old pitch; post-gap candidate/confirmation sequence; prove old guard history cannot suppress or authorize new pitch. | Target numeric parity |
| REC-08 shifter reset during active correction | Host captured-sample test | Pre/post ratio; delay buffer/write index/phase; peak sample delta; short-window RMS; DC offset; settling time; stale-buffer poison test. | Physical listening/capture and approved transient bound |
| REC-09 EQ reset with nonzero history | Host captured-sample test | Biquad x/y histories before/after; coefficients unchanged unless rate changes; peak delta, RMS envelope, DC offset and settling time. | Physical audio-path validation |
| REC-10 dynamics reset with nonzero state | Host captured-sample test | HP x/y memory, gate/compressor envelopes and gains; parameter preservation; peak delta, RMS envelope and settling time. | Physical audio-path validation |
| REC-11 sequence during input loss | Host runtime/Worklet harness with explicit fake clock | Running flag, step index, elapsed samples, last note/target/rest; verify exactly the owner-approved pause/continue/stop behavior. | Target clock source and hardware control |
| REC-12 cross-generation contamination | Host C + Worklet harness | Poison all pre-gap PCM, ring, estimate, guard, slew and shifter history with distinctive sentinels; assert none affects first accepted post-gap frame/output. | Target memory/ownership validation |
| REC-13 drop counter versus continuity | Host input abstraction + orchestration harness | dropped_blocks, generation, discontinuity count and block sequence; every drop must cause a gap transition or satisfy a separately approved bounded-gap contract. | Target transport/drop source |
| REC-14 repeated stop/start and format churn | Host stress harness first | Generation monotonicity; no stale window; no concurrent mutable-state access; no allocation in callback path; bounded reset work. Host race instrumentation is useful but cannot prove target scheduling. | Target concurrency/stress run |
| REC-15 sustained recovery stress | Not meaningfully provable on host | Host may measure algorithmic operation counts, but callback deadline margin and target WCET require target clock, memory and compiler. | Vendor target build and physical FM-1 only |
| REC-16 prolonged unvoiced interval | Host deterministic PCM replay | Repeated unvoiced frames; guard release; last/candidate Hz; slew state; ratio; no stale correction during silence; fresh full-frame acceptance on later voice. | Recorded vocals and hardware transition |

#### Evidence boundaries for the current scaffold

- The current Makefile includes native tests for pitch, pitch shifter, dynamics, EQ, sequence, WASM ABI, firmware runtime, audio input and pitch detection. This is a useful host test base, but none of those listed test targets is an end-to-end recovery coordinator test.
- firmware/tests/test_fm1_audio_input.c can prove control-plane generation/counter semantics on host. It cannot prove that PCM windows or DSP state are invalidated because no such call path is connected in the inspected source.
- firmware/tests/test_fm1_firmware_runtime.c can prove individual portable runtime wrappers and sequence ticking. It cannot prove recovery orchestration or target callback behavior.
- DSP component tests can prove deterministic reset and processing semantics at host level. Captured-sample transient tests can quantify host algorithm output, but they do not prove the physical DAC/codec, output buffering or acoustic click behavior.
- The firmware README states that no vendor FM-1 target, hardware HAL or flashable image exists in this scaffold. Therefore target-build and hardware columns are currently blocked by missing platform facts/toolchain integration, not merely by missing test cases.

**Required run report:** for every REC ID, record NOT IMPLEMENTED, NOT RUN, PASS or FAIL; never collapse these states. For a PASS, include exact candidate commit, source/test blob SHAs, fixture SHA-256, toolchain/build flags, raw measurement artifact hashes and measured values. If a layer is blocked, state the missing prerequisite rather than marking it PASS.


### 14.14 Guardrails

- No production code, existing tests, firmware, PR metadata or hardware changed.
- No merge, flash, release or license change.
- No recovery design is promoted to production acceptance criteria by this audit.
- DIRECT_OPTION_B remains the owner-approved baseline; PR #54 remains a separate decimated candidate.
- Project-specific recovery details stay in FM1UNE documentation. Only generic transport/session-generation conventions should be considered for `fm1-interop-specs`.

### 14.17 REC-12 — deterministic cross-generation contamination contract

**Status: PROPOSAL — test contract only. Not implemented, not owner-approved as production behavior, and not executed.** This section makes REC-12 executable without assuming that a future recovery coordinator or a particular output-transition policy already exists.

#### Objective and falsifiable claim

For a session transition from generation G to generation G+1, the first accepted post-recovery analysis frame and its internal correction state must be independent of all PCM and mutable DSP history belonging to G.

The primary oracle is a differential comparison:

- **Clean control:** initialize a fresh instance, start generation G+1, feed the post-gap fixture and collect the first accepted frame plus its state.
- **Recovery candidate:** initialize an instance, feed a pre-gap poison fixture until every relevant component has non-neutral history, trigger the declared discontinuity/recovery path, then feed the exact same post-gap fixture and collect the first accepted frame plus its state.
- **Pass:** both instances accept the same post-generation frame identity and produce equivalent detector/guard/slew state under the selected numeric tolerance. No value derived from generation G may remain live or affect the G+1 result.

This is not a requirement for bit-identical WebPlayer and C output unless a separate owner-approved cross-platform parity contract says so. The first comparison is within each implementation: clean WebPlayer versus recovered WebPlayer, and clean portable C versus recovered portable C.

#### Required poisoned state

Use deterministic, reproducible pre-gap inputs and state setup. Do not rely on arbitrary uninitialized memory or undefined behavior.

| State domain | Pre-gap poison setup | Required post-recovery assertion |
|---|---|---|
| PCM ring / window | Fill the old ring and partial analysis frame with a deterministic high-amplitude, non-harmonic or out-of-band pattern whose signature is absent from the new fixture | No old sample contributes to the first accepted G+1 frame; frame samples and generation tag match the clean control |
| Detector scratch / estimate | Run a valid pre-gap pitch and retain a distinct frequency/confidence; initialize difference/CMND scratch with non-neutral deterministic values through normal processing | No pre-gap estimate or scratch-derived candidate is accepted; first estimate is computed solely from the new frame |
| Pitch guard | Establish a stable pre-gap pitch deliberately far from the new pitch, then establish a pending jump candidate where supported | Guard's last/candidate/confirmation state is reset or explicitly re-primed per contract; old pitch cannot suppress or authorize the new candidate |
| Pitch slew | Drive current and target semitones away from unity and ensure initialized state is true | Current/target/initialized fields match the specified reset/re-prime state before new correction is enabled |
| Pitch shifter | Process non-unity correction long enough to populate delay history, phase and write index | Old delay-buffer samples and phase cannot enter the new generation's output after the specified reset/prime boundary |
| Dynamics | Drive high-pass history, gate envelope/gain and compressor envelope/gain away from neutral | Fields match the approved gap policy; no pre-gap envelope or filter history influences post-recovery processing |
| EQ | Process a deterministic signal that leaves nonzero biquad x/y histories | Histories match the approved reset policy; coefficients are preserved or recomputed exactly as the rate/profile contract requires |
| Sequence / target | Establish a pre-gap note/target and a nonzero sequence position | Sequence behavior follows its separate owner decision; no stale pitch target is emitted as a G+1 correction |

Where internal state is private, use observable state access already available to tests or narrowly scoped test-only instrumentation. Do not add a production API solely to expose internal buffers, and do not weaken encapsulation in release builds. If a state domain cannot be observed directly, record the indirect observable and its limitation; do not claim direct proof.

#### Deterministic fixture protocol

1. Pin one exact candidate commit and record all source/test blob SHAs before execution.
2. Run the protocol independently for the active WebPlayer path and portable C path. Do not substitute the separate lag-bounded reference implementation for the active detector.
3. Use a pre-gap poison signal with a stable, distinctive pitch (for example 440 Hz) and a post-gap signal with a clearly different pitch (for example 220 Hz). Add a second vector using a non-harmonic or out-of-band poison pattern to detect ring contamination that a pitch-only oracle could miss.
4. Ensure the old window is full and the component histories are non-neutral before triggering recovery. Also run a partial-window variant so stop/start cannot accidentally pass only because the ring was not yet full.
5. Trigger the actual declared discontinuity mechanism: missing input, explicit gap/drop, stop/start or generation change. Record which trigger was used; do not treat these triggers as interchangeable.
6. Confirm that the old partial window is invalidated and that the implementation requires a complete fresh frame under the selected detector profile. For PR #54's decimated candidate, that means the complete 4096-sample raw frame; for direct Option B, use the approved 2048-sample frame. Never mix the two frame contracts in one oracle.
7. Feed a byte-identical post-gap PCM fixture to the clean and recovery instances, with identical rate, channel policy, block partitioning, profile and control parameters.
8. Capture frame contents or a stable frame hash, generation/sequence identity, detector result, guard fields, slew fields, emitted ratio and output samples at the defined observation points.
9. Repeat with at least two block partitionings that produce the same continuous post-gap PCM, to catch block-boundary assumptions. Record any intentionally unsupported partitioning as NOT RUN rather than PASS.

#### Pass/fail rules

**REC-12A — state isolation (host-executable):**

- No accepted frame contains a pre-gap sample or carries the old generation.
- No pitch estimate, guard candidate, target, slew value or correction ratio derived from the old generation is live when G+1 tracking is re-enabled.
- The first accepted G+1 frame identity equals the clean-control frame identity.
- Within the same implementation, detector outputs and specified state fields equal the clean control exactly where deterministic arithmetic permits; otherwise they fall within a predeclared numeric tolerance. The tolerance must be documented before running the test, not chosen after seeing results.
- The test reports each state domain separately. A pass for the ring does not imply a pass for the shifter, dynamics or EQ.

**REC-12B — output equivalence (host-executable only after output policy is approved):**

- The safe-output transition, shifter reset/prime point and re-entry ramp are identical in clean and recovery runs.
- Compare captured output from the first defined post-recovery output boundary. Report peak absolute sample delta, RMS delta, DC offset, short-window RMS envelope and settling time.
- Pass only against numeric limits approved before execution. Listening may supplement these measurements but cannot replace them.
- Until the output policy and limits are owner-approved, mark REC-12B **BLOCKED — OWNER DECISION**, not PASS.

**Negative controls — required to prove test sensitivity:**

- Run a deliberately faulty test-only variant that retains the old ring/window. REC-12A must fail.
- Run a deliberately faulty test-only variant that retains at least one selected stale correction state (guard or slew). The corresponding state assertion or differential oracle must fail.
- Keep negative-control mutations isolated to the test harness; never commit them as production behavior. If a negative control does not fail, the test is insufficient and REC-12A cannot pass.

#### Required report

For every run, record:

- REC-12A or REC-12B and individual state-domain result;
- status: NOT IMPLEMENTED / NOT RUN / PASS / FAIL / BLOCKED;
- repository, branch and exact 40-character candidate SHA;
- source and test paths plus blob SHAs;
- detector profile, sample rate, channel policy, block partitioning and generation transition trigger;
- fixture-generation method, PCM format, sample count and SHA-256;
- numeric tolerances and output limits fixed before execution;
- clean-control and recovery outputs, captured state snapshots and hashes;
- toolchain/runtime version and build flags;
- evidence class: host CI, target build or physical hardware, never combined into one label.

#### Limits of what REC-12 proves

A host pass establishes only the tested host implementation and the observed state domains. It does not prove target DMA ownership, interrupt/concurrency safety, callback WCET, physical codec/DAC behavior, audible click-free recovery or FM-1 hardware integration. Those require a verified vendor target and separate hardware evidence. The current portable scaffold has no vendor FM-1 target/HAL/flashable image, so those layers remain blocked.

REC-12 must not be used to select PR #54 decimation over direct Option B, to alter the owner-approved detector baseline, or to authorize implementation, merge, release or firmware flash.

### 14.18 REC-12 implementation feasibility against the inspected candidate

**Status: SOURCE-OBSERVED feasibility note, pinned to PR #54 HEAD `314686c12b51a46fef72e20b38cf05e47268963f`.** This section identifies what a host harness can inspect today and what is still absent. It does not assert that REC-12 has been implemented or run.

#### Portable C: state is directly inspectable

The public headers expose the state needed for direct host assertions:

| Domain | Public type / fields | Source blob |
|---|---|---|
| Guard | `Fm1PitchGuard`: `voiced`, `jump_confirmations`, `last_hz`, `candidate_hz`, confidence and jump thresholds | `dsp-core/include/fm1_pitch.h` — `7c4939d06b7b093835270a0c7925e106cc730720` |
| Slew | `Fm1PitchSlew`: `current_semitones`, `target_semitones`, `initialized` | same `fm1_pitch.h` blob |
| Shifter | `Fm1PitchShifter`: full fixed delay buffer, sample rate/geometry, write index, phase and initialized flag | `dsp-core/include/fm1_pitch_shifter.h` — `a0a4825c2bbb5a555eba04bb6915b6db68da7e52` |
| Dynamics | `Fm1DynamicsState`: high-pass history, gate/compressor envelopes and gains, parameters and lifecycle fields | `dsp-core/include/fm1_dynamics.h` — `49c0c85ab578fcec01ae9bf5dbbfa79e98863bc3` |
| EQ | `Fm1EqState` / `Fm1Biquad`: coefficients and each band's x1/x2/y1/y2 histories | `dsp-core/include/fm1_eq.h` — `86eae732b667996ebd8c95eadeaa298e080df4d9` |
| Aggregate | `Fm1FirmwareRuntime` embeds sequence, scale, slew, guard, shifter, dynamics and EQ | `firmware/portable/fm1_firmware_runtime.h` — `73d3007da0ec62e0981c408ff58b8890609ad5e3` |
| Detector workspace | Caller-owned decimated[2048], difference[1024], cmnd[1024] | same runtime header blob |

This means a native C test can snapshot these public structs and compare the recovered instance against a fresh control without adding a production introspection API. The runtime aggregate does **not** embed the detector workspace; the caller owns it separately. The workspace is scratch, not long-lived session history: test that each detector call fully initializes every element it subsequently reads, and poison-fill it before the call to expose incomplete writes. Do not describe scratch-array contents as persistent DSP state.

The current `firmware/tests/test_fm1_firmware_runtime.c` (blob `76662401d097d14d6a862a92885a4313b9c2b1d0`) already instantiates the public aggregate and drives the detector, guard, shifter and dynamics wrappers. It has no generation transition, recovery coordinator or clean-versus-recovered differential oracle. Existing public state visibility makes REC-12 host assertions feasible, but it does not supply the missing orchestration.

#### WebPlayer: analysis state is instance-owned and test-observable

At the same candidate, `web-player/worklet/fm1-media-processor.js` (blob `bea250ff3fcafedff7de97210c93851e7e79e5da`) allocates instance fields for `analysisBuffer`, `writeIndex`, `samplesSinceAnalysis`, `analysisSamples`, `analysisFrame`, `decimatedFrame`, `difference` and `cmnd`. The active processing method fills the difference/CMND ranges before reading them. The worklet's early missing-input path outputs silence and returns without clearing the ring/window counters or resetting the correction state.

A Node/Worklet harness can therefore inspect the instantiated processor's own fields and compare clean/recovered instances. Keep this inspection in test code; do not make a new runtime UI or public diagnostics surface solely for the test. The shared WASM DSP state is separate from the JavaScript analysis arrays and must be observed through the existing exports or through output/state effects. A worklet-only ring reset assertion does not prove that WASM guard, slew or shifter state was invalidated.

#### Specific test-design corrections

1. **Do not poison state by writing arbitrary invalid values into live production structs.** First drive each component into a valid, non-neutral state through its normal configure/process API. Snapshot it. Then invoke the candidate recovery operation and assert the documented postcondition.
2. **Use sentinel prefill for scratch buffers only as a completeness check.** The active detector writes the used difference/CMND ranges before consuming them; verify all consumed indices are overwritten for each supported rate/profile.
3. **Treat dynamics and EQ policy as unresolved.** Their state is publicly inspectable, but the owner has not yet selected whether a short gap resets or preserves each component. The test can verify the selected policy only after that decision is explicit.
4. **Treat shifter reset and output re-entry separately.** The C reset clears the delay buffer, write index and phase while preserving configured geometry. That is state-reset evidence, not proof that resetting during active correction is click-free.
5. **Do not call whole-runtime initialization as a recovery shortcut.** The aggregate also contains sequence and user/session configuration. A test that passes only after full `fm1_fw_runtime_init()` would not prove selective recovery or preservation of unrelated state.
6. **Keep the missing integration boundary explicit.** The audio-input abstraction is not connected in the inspected source to a PCM window assembler and the runtime aggregate's detector/guard/slew/shifter calls. REC-12 cannot pass as an end-to-end portable pipeline test until that coordinator/call path exists.

#### Feasibility conclusion

- **REC-12 state oracle:** feasible on host without new public production introspection APIs; not yet implemented.
- **WebPlayer ring/window oracle:** feasible in a processor-instance harness; not yet implemented.
- **Portable C component oracle:** feasible through public state structs and the existing runtime aggregate; no cross-generation coordinator exists.
- **End-to-end output oracle:** blocked until output transition and reset policies are owner-decided and implemented.
- **Target/hardware oracle:** blocked by the absence of a vendor FM-1 target/HAL/flashable image in the inspected scaffold.

No source code, tests, PR metadata, firmware or hardware was modified by this feasibility inspection.

### 14.19 Selective reset API gap matrix

**Status: SOURCE-OBSERVED inventory plus PROPOSAL.** Source inventory is pinned to PR #54 HEAD `314686c12b51a46fef72e20b38cf05e47268963f`. The proposals below are not approved production semantics and no code was changed.

#### Existing operations and their actual scope

| Component | Existing operation | Observed semantics | REC-12 assessment |
|---|---|---|---|
| Pitch guard | `fm1_pitch_guard_init()` | Clears voiced, jump confirmations, last Hz and candidate Hz; restores confidence and jump thresholds | **Existing reset is sufficient for guard-local state**, provided it is called at the approved generation boundary. No runtime recovery coordinator currently calls it. |
| Pitch slew | No dedicated C reset function | State is exactly current semitones, target semitones and initialized. The WASM `fm1_wasm_pitch_ratio_reset()` clears these three fields | **C API gap:** add a narrowly scoped reset helper or have the coordinator explicitly clear the three documented fields. Prefer a named helper for parity/readability; preserve scale and sequence configuration. |
| Pitch shifter | `fm1_pitch_shifter_reset()` | Clears full delay buffer, write index and phase; preserves sample rate, buffer geometry and initialized flag | **Existing reset is sufficient for state invalidation**, but it does not specify when to reset relative to audible output or guarantee click-free re-entry. |
| Dynamics | `fm1_dynamics_reset()` | Clears high-pass previous input/output and gate/compressor envelopes and gains; preserves configured parameters, sample rate and enabled state | **Existing reset is sufficient for full dynamics-history invalidation.** Whether every gap should trigger it remains an owner policy decision. |
| EQ | `fm1_eq_reset()` | Clears all four bands' x1/x2/y1/y2 histories; preserves coefficients, sample rate and initialized flag | **Existing reset is sufficient for filter-history invalidation.** Whether short gaps reset EQ remains an owner policy decision. |
| Analysis ring/window | No dedicated portable C API or connected assembler found | Worklet stores ring, write index, analysis sample count and hop counter as instance fields; missing-input branch does not clear them | **API/ownership gap:** future coordinator needs a window invalidation/re-prime operation that resets validity and counters, and ensures no old samples can enter the first new frame. |
| Detector scratch | Caller-owned `Fm1PitchDetectWorkspace` | Decimator/YIN writes workspace during detection; workspace is not embedded in runtime | **No persistent reset required** if every element read is overwritten on every call. Add poison-prefill completeness tests; do not zero 16 KiB on every gap without evidence it is necessary. |
| Runtime orchestration | No selective recovery function in `fm1_firmware_runtime.h` | Public runtime wrappers expose detector, guard, slew/ratio, shifter, dynamics, EQ and sequence operations separately. `fm1_fw_runtime_init()` memsets the aggregate and initializes guard | **Central API gap:** a recovery coordinator is absent. Whole-runtime init is not an acceptable selective reset because it also destroys sequence and other state. |
| Audio input generation | `fm1_audio_input_mark_discontinuity()`, `mark_drop()`, configure/start/stop | Generation/discontinuity counters change on some control transitions; `mark_drop()` increments dropped count only | **Contract gap:** a drop must either cause a generation/gap event or be explicitly governed by an approved bounded-gap policy. No DSP coordinator consumes this event in the inspected source. |
| Worklet correction control | WASM exports for pitch ratio reset, guard reset, shifter reset, dynamics reset and EQ reset | Exports are collected and validated at construction; resets are called in selected unvoiced/bypass paths, not in missing-input early return | **Operations exist, orchestration gap remains.** Missing input currently outputs silence and returns without clearing analysis state or resetting the correction chain. |

#### Source identities used for this matrix

- `dsp-core/src/fm1_pitch.c`: blob `798ed1ad02eb21075a0ea4d67212ff779e149a98`.
- `dsp-core/include/fm1_pitch.h`: blob `7c4939d06b7b093835270a0c7925e106cc730720`.
- `dsp-core/src/fm1_pitch_shifter.c`: blob `0ae223312ede7f1fc7baaa24331a9e6a413560a8`.
- `dsp-core/src/fm1_dynamics.c`: blob `08f440d1a9baf3c2e9f7901c7028775c3bca5e99`.
- `dsp-core/include/fm1_dynamics.h`: blob `49c0c85ab578fcec01ae9bf5dbbfa79e98863bc3`.
- `dsp-core/src/fm1_eq.c`: blob `50ddf88ff285317bf9992f1655196af748f844d3`.
- `dsp-core/include/fm1_eq.h`: blob `86eae732b667996ebd8c95eadeaa298e080df4d9`.
- `firmware/portable/fm1_firmware_runtime.c`: blob `a2e4c6b4d5bffa1e899be44f0280f1a28a52a53d`.
- `firmware/portable/fm1_firmware_runtime.h`: blob `73d3007da0ec62e0981c408ff58b8890609ad5e3`.
- `firmware/portable/fm1_audio_input.c`: blob `262d1539d277624c9abbf3becbcb7dfe3d1cf705`.
- `firmware/portable/fm1_audio_input.h`: blob `b853931ef2873a81948632320ad73237e785affe`.
- `web-player/worklet/fm1-media-processor.js`: blob `bea250ff3fcafedff7de97210c93851e7e79e5da`.

#### Additional WebPlayer state outside shared DSP resets

The active Worklet also owns mutable state that is not covered by the five shared WASM reset exports:

- analysis ring, write index, fill count and hop counter;
- `pitchRatio`, `pitchRatioTarget` and `unvoicedFrames`;
- feedback buffer and feedback index;
- robot phase;
- telephone filter input/high/low histories;
- meter accumulators and peak state.

These fields do not all necessarily need resetting for every kind of gap. They must, however, be classified by owner and continuity policy. In particular, if feedback is enabled, pre-gap feedback-buffer contents can persist across a missing-input return; if the robot or telephone algorithm is active, their phase/filter history also persists. The existing bypass transition resets the shared shifter and EQ and sets pitch ratios to unity, but does not establish a general generation-recovery contract for every effect state.

#### Minimal proposed implementation surface — not approved

Avoid a large generic reset that blindly clears every field. The minimum design surface should be:

1. **Window/session invalidation:** one owner-controlled operation to invalidate the old generation, clear ring validity/fill/hop metadata, and require a complete fresh frame for the selected detector profile.
2. **Pitch-control reset:** one portable runtime operation that resets guard and slew state and invalidates the current pitch estimate/target. The slew reset should be explicit and named rather than duplicated field assignments at multiple call sites.
3. **Shifter reset boundary:** reuse the existing shifter reset primitive, but call it only at the separately approved safe-output boundary. Do not equate state reset with click-free transition.
4. **Dynamics/EQ reset policy:** reuse existing component resets when the owner-approved gap class requires them; preserve coefficients and user parameters as currently defined.
5. **Effect-state policy in Worklet:** explicitly classify and selectively reset/prime feedback, robot and telephone state, alongside meter counters. Do not silently include or exclude these from a session transition.
6. **Recovery coordinator:** a single orchestration owner consumes generation/drop/discontinuity metadata, invalidates the window and stale target, applies the approved output policy, invokes the selected component operations and gates re-entry until a full fresh frame is accepted.
7. **Sequence policy:** keep sequence state outside the generic DSP reset. Apply the separately approved pause/continue/stop behavior and explicitly invalidate stale note targets if required.

The coordinator should be callable by the portable firmware path and mirrored by the Worklet, but this does not imply a shared implementation language or identical internal representation. Both must satisfy the same approved observable session contract.

#### Owner decisions that block final API signatures

- Which gap classes trigger a generation transition: one lost block, multiple blocks, missing input, stop/start, source change and sample-rate change?
- Does every gap reset dynamics and EQ, or only selected classes/durations?
- What is the safe output transition and exact shifter reset/prime boundary?
- Which Worklet character-effect histories (feedback, robot, telephone) reset on each gap class?
- Does sequence pause, continue on an independent clock or stop during input loss?
- Is cross-platform recovery required to be bit-identical or behaviorally equivalent?

Until those decisions are made, the operations above are a source-grounded gap inventory, not an instruction to implement one fixed reset sequence.


### 14.20 Recovery coordinator — proposed ownership and transition contract

**Status: PROPOSAL only.** This section turns the source-observed gaps in §14.19 into a candidate orchestration contract. It is not owner-approved behavior, not an implementation plan authorization and not evidence that a recovery path currently exists. Candidate source baseline remains PR #54 HEAD `314686c12b51a46fef72e20b38cf05e47268963f`.

#### Design objective

A recovery coordinator must ensure that no PCM, detector result, pitch-control state or effect history from an invalidated input generation can influence accepted tracking or output in a later generation. It must do so while preserving unrelated configuration and sequence state according to separately approved policies.

The coordinator is an orchestration boundary, not a new DSP algorithm. It must not choose between direct Option B and PR #54 decimated YIN. The selected profile is supplied by the session/configuration owner and remains fixed for the lifetime of a generation unless a profile change itself creates a new generation.

#### Proposed ownership split

| Owner | Owns | Must not do |
|---|---|---|
| Control plane | Source/format configuration, session generation, start/stop requests, policy selection | Mutate live DSP state concurrently with the audio callback |
| Audio callback / Worklet process turn | Current generation observed by DSP, PCM assembly, analysis window, detector invocation, guard/slew/shifter state and per-sample output state | Lock, allocate, wait for control-plane work or read a mutable control object |
| Recovery coordinator | Transition state, invalidation ordering, selected reset operations, re-prime gate and recovery diagnostics | Own or silently reset unrelated user configuration or sequence state |
| Test harness | Clean-control instance, fault injection, snapshots, frame/output capture and deterministic fixtures | Add test-only state mutation to production paths |
| Hardware/board adapter (future) | DMA block ownership, physical source identity, actual sample format/rate and discontinuity reporting | Claim support for an unverified source such as FM1 USB host |

The control plane remains serialized as required by the existing audio-input header. The realtime side consumes immutable session/block metadata. No callback should dereference the mutable audio-input control object.

#### Proposed block/session identity

Every PCM block admitted to the pipeline should carry, directly or through an immutable descriptor:

- session generation;
- monotonically advancing block sequence within that generation;
- source identity;
- sample rate and channel policy;
- PCM representation/interleaving and frame count;
- explicit discontinuity/drop indication;
- buffer ownership/lifetime sufficient to prevent reuse while consumed.

Generation comparison should use equality to detect a change; do not rely on ordinary greater-than ordering across integer wrap. Sequence-gap detection must be defined within a generation and must not silently infer that a missing sequence is harmless.

A generation change, explicit discontinuity, unsupported format, or detected sequence gap invalidates the current partial window. The policy for whether a single dropped block increments generation or emits a separate gap event remains an owner decision; regardless of representation, the DSP must receive an unambiguous invalidation event before it can accept later PCM.

For the WebPlayer missing-input case, the present early return is not sufficient. A proposed implementation should detect the transition into missing input once, invalidate the current window and stale correction state, and require a fresh complete frame after input resumes. It should not repeatedly perform full reset work on every silent callback. Whether the Worklet creates a local generation token or uses a separate gap epoch is an implementation choice, provided the observable contract is satisfied.

#### Proposed logical states

These are coordinator states, not replacements for the existing `Fm1AudioState` enum:

1. **TRACKING** — blocks match the active generation and format; the selected window can accept samples.
2. **INVALIDATING** — a gap, generation change, stop or invalid block has been detected; no further old-generation samples may be appended.
3. **SAFE_OUTPUT** — output is placed into the owner-approved safe state. Exact policy is unresolved; candidates such as unity, ramp-to-unity or mute must not be selected implicitly.
4. **RESETTING** — selected detector/control/effect histories are invalidated according to the approved gap-class policy.
5. **PRIMING** — only new-generation PCM is accepted; no estimate is eligible until a complete fresh frame for the selected detector profile exists.
6. **TRACKING** — re-entry is permitted only after the first valid new-generation estimate passes the approved detector/guard rules.
7. **ERROR** — invalid or contradictory metadata, unsupported format, queue overflow or failed reset prevents tracking until an explicit recovery action.

The transition must be monotonic within one recovery event. A second gap during PRIMING restarts invalidation and priming; it must not allow a partially accumulated frame to survive.

#### Proposed transition ordering

At the first callback boundary where a discontinuity is observed:

1. **Close admission:** stop appending samples from the old generation and reject any queued block whose generation does not match the active session.
2. **Invalidate the analysis window:** clear validity/fill/hop metadata and ensure old ring contents cannot be included in a future accepted frame. A full memory clear is not inherently required if indices and validity prevent every old sample from being read; prove this with poisoned-ring tests.
3. **Invalidate stale pitch decisions:** clear current estimate validity, pending target and unvoiced/jump confirmation state. Reset guard and slew through explicit component operations; do not reset scale or sequence configuration.
4. **Enter safe output:** apply only the owner-approved output transition. Until approved, output policy and REC-12B remain blocked.
5. **Reset dependent histories:** reset shifter, dynamics, EQ and Worklet effects only according to the selected gap class and their separately approved policies.
6. **Record transition evidence:** record old/new generation, trigger, sequence gap, selected profile, reset mask and recovery outcome using bounded diagnostics.
7. **Prime from new input:** accept only blocks with the new generation and valid metadata. Require the complete profile-specific frame before running the detector.
8. **Re-enable correction:** accept the first new-generation estimate, then resume the approved output ramp/transition. Do not reuse the previous generation's target as a starting estimate.

This order is a proposed dependency order, not a mandate to execute every operation synchronously in one callback. The implementation may split bounded work across callbacks or perform non-realtime preparation outside the callback, provided the output remains safe and the admission gate remains closed until all required resets are complete.

#### Realtime budget and large-buffer handling

The callback must have a documented upper bound for every recovery action. In particular:

- The existing pitch-shifter reset clears its fixed delay buffer. The operation is finite, but its worst-case cost must be measured on the actual target and must not be assumed negligible.
- The Worklet feedback buffer can be substantially larger than the pitch-analysis arrays. Clearing it in one callback may create a deadline spike. A reset policy may instead invalidate it logically, clear it in bounded chunks while feedback is disabled, or use another proven method that guarantees stale samples cannot be read after re-entry.
- Robot phase and telephone filter histories are small but still require an explicit continuity/reset policy.
- Detector scratch does not need blanket clearing if all consumed elements are overwritten before read; prove this with poison-prefill tests.
- No allocation, blocking lock, unbounded loop, logging I/O or wait for control-plane completion is permitted in the realtime callback.

A bounded chunked clear is not automatically safe: the coordinator must prevent reads from uncleared regions until the clear is complete. A logical generation tag is also not automatically safe unless every read checks it. These mechanisms require tests for wraparound, partial clear, repeated gaps and re-entry.

#### Sequence and configuration preservation

Recovery must not call whole-runtime initialization as a shortcut. It must preserve scale, user parameters, selected source/configuration intent and unrelated state unless the owner explicitly defines otherwise. Sequence behavior is a separate owner decision: pause, continue on an independent clock or stop. The recovery coordinator must not choose one by accident, and it must prevent stale sequence-generated pitch targets from bypassing the generation gate if sequence and audio tracking share correction state.

#### Failure handling

The coordinator should fail closed:

- unsupported rate/channel/format: reject the block and remain out of TRACKING;
- generation mismatch: discard the block, do not append it;
- queue overflow or unreported block loss: mark a discontinuity and invalidate the window;
- second gap during priming: discard partial new-generation frame and restart priming;
- reset operation not completed within its declared bounded schedule: keep correction disabled and report ERROR;
- missing/invalid detector result: do not promote a stale estimate or target.

The exact output on ERROR remains subject to the owner-approved safe-output policy.

#### Minimum coordinator observability

A host test harness should be able to observe, without adding a production UI:

- coordinator state and active generation;
- accepted/discarded block generation and sequence;
- window fill count and first/last contributing sequence;
- profile identity and frame sample count;
- current estimate validity and generation;
- guard/slew/shifter reset completion flags or directly inspectable state;
- output-policy phase;
- reset mask and bounded recovery-work count.

Diagnostics must be bounded and must not introduce callback blocking. Test-only introspection is preferred where possible over permanent public runtime API expansion.

#### Proposed acceptance tests

| Test | Required observable pass condition |
|---|---|
| RC-01 generation mismatch | No mismatched block contributes to an accepted frame |
| RC-02 sequence gap | Gap invalidates the partial window before later PCM is admitted |
| RC-03 repeated missing input | One transition is recorded per gap edge; no repeated unbounded reset loop |
| RC-04 gap during priming | Partial frame is discarded; a complete fresh frame is required |
| RC-05 repeated generation changes | No old or intermediate generation contributes to the first accepted frame |
| RC-06 profile isolation | Direct Option B and PR #54 decimated frame sizes/guards are never mixed |
| RC-07 stale target isolation | Old estimate, guard candidate and slew target cannot affect G+1 correction |
| RC-08 reset mask | Only components selected by the approved gap policy are reset; preserved configuration remains unchanged |
| RC-09 feedback/effect isolation | No pre-gap feedback or effect history is audible/read after re-entry when policy requires reset |
| RC-10 bounded recovery work | Per-callback recovery work stays within a predeclared budget on target |
| RC-11 queue overflow | Overflow becomes an explicit discontinuity; no silent sample concatenation |
| RC-12 clean/recovery differential | First accepted new-generation frame and defined post-recovery output match the clean control within predeclared tolerances |
| RC-13 negative controls | Deliberately retaining old ring or stale guard/slew state makes the corresponding test fail |
| RC-14 configuration preservation | Scale, user parameters and other explicitly preserved state survive recovery |
| RC-15 sequence policy | Observed behavior matches the separately owner-approved sequence policy |

REC-12A/12B in §14.17 remain the state-isolation/output-equivalence definitions; RC-12 is the coordinator-level integration test and must not be used to weaken them.

#### Open decisions before API freeze

1. Gap classes and whether each creates a new generation or a same-generation discontinuity epoch.
2. Whether a single dropped block is always fatal to the current analysis window.
3. Safe output behavior and numeric re-entry/ramp criteria.
4. Dynamics and EQ reset/preserve policy by gap class.
5. Shifter reset/prime boundary and target WCET budget.
6. Worklet feedback, robot and telephone state policy.
7. Sequence behavior and ownership of pitch targets during input loss.
8. Required cross-platform equivalence: bit-identical state/output or bounded behavioral equivalence.
9. Exact metadata transport and queue ownership for a future vendor FM-1 target.

**Conclusion:** the source supports a clear coordinator boundary and testable host contract, but not a final API signature. The coordinator must own generation admission, window invalidation, stale-target invalidation, policy-selected component resets and fresh-frame re-entry. Output behavior, effect continuity, sequence semantics and target callback budget remain unresolved owner/hardware decisions.

No production code, tests, PR metadata, firmware, hardware or licenses were changed by this proposal.


### 14.21 Recovery coordinator API contract matrix — proposal

**Status: PROPOSAL / API-shaping only.** This matrix identifies the minimum operations, ownership, inputs, postconditions and verification needed to implement §14.20. It deliberately does not freeze C function names, struct layouts, queue implementation, reset policy or output semantics. Source baseline: PR #54 HEAD `314686c12b51a46fef72e20b38cf05e47268963f`.

#### Operation matrix

| Logical operation | Proposed owner / caller | Inputs | Required postcondition | Existing source/API status | Minimum proof |
|---|---|---|---|---|---|
| Publish session configuration | Serialized control plane; consumed by callback | Source, rate, channel policy, format, selected detector profile, generation | Immutable snapshot is internally consistent and remains valid for its documented lifetime | Audio-input control object and snapshot API exist; snapshot currently does not carry all block/gap metadata | Snapshot immutability and concurrent handoff test |
| Report discontinuity | Audio adapter/control plane; consumed by coordinator | Generation or gap epoch, reason, affected block sequence/range | DSP receives an unambiguous gap before any later PCM can be accepted | `mark_discontinuity()` exists; `mark_drop()` only increments dropped count in inspected source | One-block drop, multiple-drop and missing-input tests |
| Admit PCM block | Callback / Worklet process turn | Immutable block descriptor and owned PCM span | Block is either accepted wholly under active generation/format or rejected wholly; no partial silent coercion | No complete portable assembler/admission coordinator found | Generation mismatch, invalid format, short/oversized block and ownership tests |
| Invalidate analysis window | Coordinator, executed by callback owner | Gap event and current window state | No old or partial frame can be emitted; fill/hop metadata is reset; next accepted estimate requires a complete fresh profile frame | Worklet ring fields exist but missing-input path does not invalidate them; portable assembler not found | Poisoned pre-gap ring and REC-12A |
| Invalidate estimate/target | Coordinator / pitch-control owner | Current generation and estimate-valid flag | No estimate, pending target or jump candidate from old generation remains eligible | Guard reset primitive exists; Worklet has local ratio/target fields; no single runtime operation joins them | Stale-target differential and guard-state assertions |
| Reset pitch guard | Pitch-control owner, invoked by coordinator | Existing guard state | Guard returns to documented initial tracking state and configured thresholds | `fm1_pitch_guard_init()` exists; no recovery callsite found | Guard primed before gap, then post-reset field assertions |
| Reset pitch slew | Pitch-control owner, invoked by coordinator | Existing slew state | Current and target semitones are neutral and initialized flag is cleared, without changing scale/sequence configuration | WASM reset clears three fields; dedicated portable C reset helper absent | C/WASM field-level reset parity test |
| Apply safe output | Output owner, invoked by coordinator | Approved gap class, current ratio/shift state, selected output policy | Output follows approved mute/unity/ramp behavior and does not reuse stale correction | No approved policy or complete recovery API found | REC-12B with predeclared numeric limits |
| Reset/prime shifter | Shifter owner, invoked at approved output boundary | Existing shifter state and output-transition phase | Old delay history cannot affect post-recovery output; configured geometry is preserved or reinitialized by explicit policy | `fm1_pitch_shifter_reset()` exists; runtime selective wrapper and click-free boundary are not established | State reset test plus output transient/settling test |
| Reset dynamics | Dynamics owner, invoked according to gap policy | Gap class and current dynamics state | HP/gate/compressor history follows the approved reset-or-preserve policy; parameters remain intact | `fm1_dynamics_reset()` exists; policy unresolved | Reset and preserve-policy tests per gap class |
| Reset EQ | EQ owner, invoked according to gap policy | Gap class and current EQ state | Biquad history follows approved policy; coefficients/rate remain intact | `fm1_eq_reset()` exists; policy unresolved | History and coefficient-preservation assertions |
| Reset Worklet effects | Worklet effect owner, invoked by coordinator | Gap class and effect enable/state | Feedback/robot/telephone histories cannot leak across a gap when policy requires reset | No common effect-recovery operation identified | Effect-specific poison/history isolation tests |
| Advance/re-prime | Window owner, invoked by coordinator | New-generation PCM blocks and selected profile | No detector invocation before a complete valid frame; frame contains one generation only | Worklet has its own ring/hop logic; portable equivalent not found | Exact frame identity and fresh-frame threshold tests |
| Resume tracking | Coordinator after all gates pass | New-generation valid estimate and reset-completion state | Correction becomes eligible only for the active generation and approved output re-entry | No central coordinator exists | REC-12A/12B and RC-12 |
| Sequence disposition | Separate sequencer owner | Gap class and sequence clock policy | Pause/continue/stop behavior matches owner decision; stale sequence targets cannot bypass generation gate | Sequence API exists independently; recovery interaction unresolved | RC-15 and target timing test |
| Emit bounded diagnostics | Coordinator / telemetry owner | Transition reason, generations, sequence and reset mask | Diagnostics are bounded, non-blocking and attributable to one recovery event | Telemetry exists elsewhere; no recovery event schema established here | Queue saturation and diagnostic-overflow tests |

#### Suggested portable API layers — no signatures frozen

Keep the public surface small and separate policy from mechanics:

1. **Session/block metadata layer:** immutable session snapshot plus a block descriptor carrying generation, sequence, source, rate, channel/format and gap indication.
2. **Window assembler layer:** append/admit, invalidate and query-ready operations. It owns frame assembly and profile-specific priming; it does not own DSP correction state.
3. **Component reset layer:** narrowly named operations for guard, slew, shifter, dynamics and EQ. Existing component primitives should be reused where their semantics match.
4. **Recovery coordinator layer:** consumes metadata/events, owns transition state and reset mask, gates block admission and estimate eligibility, and reports completion/error.
5. **Output policy layer:** owns safe-output and re-entry behavior. It must remain replaceable/configurable until the owner selects a policy.
6. **Sequencer integration layer:** handles sequence clock and target arbitration independently from generic DSP reset.

The coordinator should not expose raw pointers to mutable control-plane objects. If a queue is used, it must be bounded and have an explicit overflow-to-discontinuity rule. A single-producer/single-consumer queue is a candidate only if the real producer/consumer topology proves that ownership model; do not assume it from the current host scaffold.

#### Worklet mapping

The Worklet should implement the same observable contract, not necessarily mirror C struct names:

- session/gap epoch and block sequence identify continuity;
- analysis ring/write/fill/hop fields belong to the window assembler;
- `pitchRatio`, `pitchRatioTarget`, `unvoicedFrames` and WASM guard/slew belong to pitch-control recovery;
- WASM shifter reset belongs to the output/shifter boundary;
- dynamics/EQ reset exports are policy-selected;
- feedback buffer/index, robot phase and telephone filter histories belong to effect-state policy;
- meters and telemetry counters are diagnostics, not pitch-control state, unless an explicit product requirement says otherwise.

The current missing-input early return must not remain the only discontinuity behavior. The exact Worklet event path must guarantee one invalidation transition per gap edge and fresh-frame priming before tracking resumes.

#### Required invariants across all API layers

- **Single-generation frame:** every sample in an accepted analysis frame belongs to the same active generation.
- **No stale estimate:** estimate, guard candidate and target carry or are checked against active generation.
- **No stale output history:** shifter/effect histories are reset or logically invalidated according to approved policy before they can be read.
- **Configuration preservation:** recovery does not erase scale, user parameters, selected profile or unrelated configuration.
- **Bounded callback:** all callback-side work has a declared maximum and no blocking/allocating operation.
- **Explicit failure:** queue overflow, unsupported metadata or incomplete reset prevents tracking and is observable.
- **Profile isolation:** direct Option B and PR #54 decimated frame/guard contracts cannot be mixed.
- **Testable ownership:** each mutable state domain has one writer at a time and a documented lifetime.

#### API freeze checklist

Do not freeze signatures until these are resolved:

1. Whether generation alone represents every gap, or whether a separate discontinuity epoch is required.
2. Whether block sequence is assigned by the hardware adapter, audio-input layer or callback ingress.
3. Exact block descriptor representation, ownership and lifetime.
4. Channel policy and conversion location (including stereo-to-mono behavior).
5. Gap-class reset masks for dynamics, EQ and effects.
6. Safe output and shifter reset/prime boundary.
7. Sequence clock and target ownership during audio loss.
8. Callback WCET budget and which reset work may be deferred.
9. Queue topology, overflow behavior and memory placement on the eventual vendor target.
10. Required cross-platform equality/tolerance contract.

#### Implementation order after owner approval

1. Add host-only tests for metadata admission, generation mismatch and window invalidation using current public types where possible.
2. Add the smallest missing portable window assembler and explicit pitch-slew reset primitive; avoid changing detector selection.
3. Add coordinator state transitions and recovery-mask tests, retaining clean-control and negative-control cases.
4. Mirror the observable contract in the Worklet and test missing-input, repeated-gap and effect-history behavior.
5. Add output-policy implementation only after owner approval; prove REC-12B separately.
6. Integrate with a verified vendor adapter only after board/SDK/audio/DMA ownership is established.
7. Measure target WCET/RAM and physical recovery behavior; do not infer them from host CI.

**Conclusion:** most low-level reset primitives already exist, but there is no end-to-end admission, window invalidation, selective recovery or re-entry API. The primary implementation gap is orchestration and state ownership, not a need to rewrite every DSP component. This conclusion is source-observed at the pinned candidate and remains subject to a fresh audit before implementation.

No production code, tests, PR metadata, firmware, hardware or licenses were changed by this proposal.
