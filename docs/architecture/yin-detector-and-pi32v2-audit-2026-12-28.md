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

