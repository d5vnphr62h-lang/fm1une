# FM1UNE CPU0 target adapter — preliminary RAM and render-deadline budget — 2026-12-28

Status: SOURCE-INSPECTED / DERIVED ESTIMATE. Not target-linker evidence, not measured RAM high-water, not WCET, not hardware validation, and not an implementation authorization.

Repository: d5vnphr62h-lang/fm1une
Branch: architecture/interspecs-runtime-ownership-2026-12-27
Parent HEAD: b717b9b854cb87c9b0303e496cc75bcbdaf8f769

## 1. Purpose

Estimate the known fixed-memory floor and nominal render deadline for the proposed single-CPU0 DSP-owner adapter. Identify what can and cannot be established from source before any implementation.

## 2. Source identity

Runtime:
- firmware/portable/fm1_firmware_runtime.h — blob 384cf622d31af10157c482d89d8d4995e20773a6
- firmware/portable/fm1_firmware_runtime.c — blob 7b047b943a68ea749d368d789261d64b692b6670

DSP headers:
- dsp-core/include/fm1_sequence.h — dfd3e0f040ce172374bf33ac109cc108b1d4a278
- dsp-core/include/fm1_pitch.h — 7c4939d06b7b093835270a0c7925e106cc730720
- dsp-core/include/fm1_pitch_shifter.h — a0a4825c2bbb5a555eba04bb6915b6db68da7e52
- dsp-core/include/fm1_dynamics.h — 49c0c85ab578fcec01ae9bf5dbbfa79e98863bc3
- dsp-core/include/fm1_eq.h — 86eae732b667996ebd8c95eadeaa298e080df4d9

Platform/probe:
- ci/fm1-bringup/app.h — 78b3a572d5ac260d3924064f6c75eed0b2a6263c
- ci/fm1-bringup/fm1.toml — 53c670ceb81f0bf5b14ab059d0b97d696250ea31
- ci/fm1-bringup/README.md — 1ff6fb8b263d6f85819dfccdd9f9a37ee4783b09
- Exact BSP and fm1-base identities are recorded in the preceding O1 audit documents.

## 3. Known object-size estimate

A host-side C layout calculation using the declared fields and conventional 32-bit float / structure alignment gives the following estimates. These are not PI32v2 compiler sizeof results; padding/alignment must be confirmed by the target compiler.

| Object | Estimated bytes | Notes |
|---|---:|---|
| Fm1Sequence | 208 | 32 steps × 6 bytes plus aligned header |
| Fm1ScaleContext | 8 | Scale configuration |
| Fm1PitchSlew | 12 | Two floats plus state |
| Fm1PitchGuard | 24 | State and five floats |
| Fm1PitchShifter | 16,412 | 4096 floats (16,384 bytes) plus metadata |
| Fm1DynamicsState | 88 | Mutable filter/envelope/configuration state |
| Fm1EqState | 152 | Four 9-float biquads plus metadata |
| Runtime timing/flags/notes and aggregate padding | included | Includes uint64_t step_elapsed_samples |
| **Fm1FirmwareRuntime total** | **16,920** | Approx. 16.52 KiB |
| Fm1PitchDetectWorkspace | 8,192 | Two 1024-float arrays, separate from runtime |
| **Known DSP object subtotal** | **25,112** | Approx. 24.52 KiB |

The runtime total includes the pitch-shifter buffer. Do not count that 16 KiB twice.

The YIN workspace size is based on the PR #25 header contract recorded in the earlier ownership audit. The current docs branch does not contain that header at the queried path; the exact candidate integration must re-fetch and pin the actual header before using this as an implementation build input.

This subtotal excludes:
- stereo USB ingress scratch (2 × REND_FRAMES int32 samples in the platform pool);
- app-owned ALNK0 stereo output DMA buffer;
- any explicit input copy, block queue, or double-buffered configuration snapshots;
- stack for app_render(), detector, math routines and interrupt nesting;
- UI, display, touch, MIDI, transport and platform state;
- any additional detector, resampler, monitor, recording or effect-return buffers;
- alignment gaps and linker-section placement effects.

## 4. Ingress and output buffer examples

These are arithmetic examples only, not evidence that the current candidate allocates these additional copies.

At 256 frames:
- stereo int32 input scratch = 256 × 2 × 4 = 2,048 bytes;
- one copied stereo int32 block = another 2,048 bytes;
- stereo float working block = 256 × 2 × 4 = 2,048 bytes;
- mono float detector block = 256 × 4 = 1,024 bytes.

If all four existed simultaneously, they would add 7,168 bytes (7 KiB) beyond the 25,112-byte subtotal. The design should avoid accidental duplicate copies and should decide whether the detector consumes a view, a downmixed block, or a separately staged mono buffer.

A platform-owned uac_in scratch buffer and app-owned ALNK0 output DMA storage have different ownership/lifetime rules. Do not count or alias them as one allocation. The USB input pointer is valid only inside app_render(); any processing that outlives the callback needs an explicit copy or ownership transfer.

## 5. Render deadline

The CI probe declares APP_BLOCK=256u. The exact generated HALF_FRAMES / REND_FRAMES for a product integration candidate is not yet proven by a linked ELF/config report.

For the nominal FM-1 ALNK0 output rate from the pinned BSP audit:
- physical rate = 24,000,000 / 544 = 44,117.647... frames/s;
- 256 frames / rate = approximately 5.803 ms per half-buffer.

This is the nominal deadline for a 256-frame half, not an end-to-end latency claim. The actual candidate's generated block size, IRQ latency, higher-priority interrupt interference and physical clock must be verified.

The render callback must finish all work needed to refill the free DMA half before the DMA reaches it. The source audit established that late refill can repeat old samples and late writes can overlap DMA reads. There is no automatic silence insertion or generic queued callback recovery in the examined ALNK0 driver.

No measured CPU cycle or WCET value is available for the integrated FM1UNE DSP path. Host benchmarks cannot be substituted for PI32v2 render-time measurement.

## 6. CPU1 is not part of this budget

The current CI-only probe does not enable CPU1 and its fm1.toml has no cpu2=true. The first adapter proposal therefore budgets a CPU0-only DSP owner.

If CPU1 is later enabled, account separately for:
- CPU1 worker stack (BSP default 2816 bytes, configurable);
- mailbox/shared-state storage and alignment;
- CPU1 code/data sections;
- CPU0 wait and fallback cost;
- CPU1 job WCET and worst-case completion latency.

The BSP's default 8 ms worker timeout is a fault threshold, not a valid audio-block budget. Do not infer that CPU1 work fits a 5.8 ms render period.

## 7. Immediate conclusions

1. The known persistent DSP state floor is approximately 24.52 KiB before ingress/output buffers and stack.
2. The 16 KiB pitch-shifter buffer is inside Fm1FirmwareRuntime and is a dominant fixed allocation.
3. The 8 KiB YIN workspace is additional and must be placed in persistent storage, not a small callback stack.
4. A naive stereo-copy + float-working-block + mono-detector-block implementation can add another 7 KiB at 256 frames. The dataflow should minimize copies while preserving ownership and format correctness.
5. The 5.803 ms nominal period is a hard real-time budget boundary for the 256-frame example, but actual candidate configuration and timing are not yet proven.
6. No conclusion can yet be made about total RAM fit, stack fit, CPU0 WCET, or whether CPU1 is necessary.

## 8. Evidence needed to close the budget

A separate target candidate must produce, on the exact candidate HEAD:
- target-compiler sizeof / _Alignof output for all persistent DSP objects;
- ELF section report and linker map, with .bss, .data, .pool, stack and DMA allocations separated;
- static stack-depth report plus measured or conservatively bounded interrupt nesting;
- exact generated APP_BLOCK, HALF_FRAMES, REND_FRAMES, CPU clock and audio-rate configuration;
- disassembly/undefined-symbol report for all integrated DSP sources;
- CPU cycle/timing instrumentation for the complete callback under worst-case active DSP configuration;
- stress evidence for USB ring starvation, callback deadline misses and recovery.

Until those exist, this remains a preliminary budget only.

## 9. Change-control statement

Documentation-only. No product source, tests, app configuration, target workflow, PR, branch topology, release artifact, license or stock firmware changed. No target build, install, flash or hardware test was performed.
