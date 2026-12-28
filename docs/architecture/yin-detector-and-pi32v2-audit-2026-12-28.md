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
