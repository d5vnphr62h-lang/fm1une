# FM1UNE O1 candidate configuration and app-entrypoint integration audit — 2026-12-28

Status: SOURCE-INSPECTED. Documentation-only. The inspected branch is an architecture/audit branch, and the target probe is CI-only. No target product application or DSP integration is claimed.

## 1. Branch and source identity

Repository: d5vnphr62h-lang/fm1une
Branch: architecture/interspecs-runtime-ownership-2026-12-27
Branch HEAD inspected: 1cbe4b295c505fc7bc0a91b24fe179f517df4d5e

Relevant exact blobs:
- ci/fm1-bringup/app.h: 78b3a572d5ac260d3924064f6c75eed0b2a6263c
- ci/fm1-bringup/app.c: a78dc2cc98d9f992073c10bca0905bbc06466087
- ci/fm1-bringup/fm1.toml: 53c670ceb81f0bf5b14ab059d0b97d696250ea31
- ci/fm1-bringup/README.md: 1ff6fb8b263d6f85819dfccdd9f9a37ee4783b09
- .github/workflows/fm1-target-bringup.yml: 53a8658714b47551c0a2e815da4ea1948a223afe
- firmware/README.md: 0fef29a0231b9d82a842581d732a1cdfb87f4cf7
- firmware/portable/fm1_firmware_runtime.h: 384cf622d31af10157c482d89d8d4995e20773a6

## 2. CI probe compile-time configuration

The CI probe app header defines:
- APP_BLOCK = 256u
- APP_CPU_KHZ
- APP_TOUCH

It does not define:
- APP_USB_ROUTE
- APP_PROBE_TONE in the checked-in header (the workflow appends this macro only to a separate staged tone copy)
- any app CPU2 feature macro

The checked-in fm1.toml contains no cpu2 = true and no USB route enable. It sets BLE and companion off, and is explicitly labelled CI-only / never a release configuration.

The target workflow:
1. Checks out fm1-base at ef33f45cd9ed0b999e897378cb549922cf6f0176, including submodules.
2. Stages two copies of ci/fm1-bringup: silence and tone.
3. Appends APP_PROBE_TONE to the staged tone copy only.
4. Builds both using the pinned target toolchain.
5. Retains ELF and diagnostic evidence, excluding installable firmware package, raw app image and update loader.
6. Has no install, flash or release step.

Therefore, the current CI probe has no enabled FM1UNE USB playback route and no CPU1 worker integration. APP_BLOCK=256 is source-declared for the probe. A generated target ELF/build manifest would still be needed to independently confirm the final derived HALF_FRAMES/REND_FRAMES values for a specific run.

## 3. App entrypoint inspection

The probe app.c:
- app_init() initializes only local key/button/redraw state and optional tone phase.
- app_render() writes stereo zeros in the default profile, or a deterministic low-level triangle tone in the separate CI tone profile.
- app_render() does not call plat_usb_audio_in().
- app_render() does not call any plat_cpu2_* API.
- app_render() does not include or call Fm1FirmwareRuntime or any dsp-core function.
- app_input_only() polls touch keys, physical buttons and encoders, and updates LEDs.
- app_frame() performs input polling and redraw in the UI/main-loop path.

The CI README explicitly states that neither probe profile links dsp-core, Fm1FirmwareRuntime, the WebPlayer, Bluetooth or experimental transport code. It also says the probe does not establish USB streaming or real-time performance.

## 4. Portable runtime is not a target app adapter

The firmware/README.md describes the repository status as a host-buildable portable firmware adapter scaffold, with no vendor FM-1 target, hardware HAL or flashable firmware image. The portable runtime header exposes one caller-owned Fm1FirmwareRuntime aggregate containing sequence, scale, pitch slew/guard, pitch shifter, dynamics, EQ and timing state.

No source inspected in this branch connects that aggregate to:
- app_init();
- app_render();
- the platform USB playback input;
- a CPU1 job;
- a main-loop consumer;
- a target audio output path.

This is consistent with the earlier O1 product audio-path audit: the repository has a portable runtime and isolated target probe, not a complete FM1UNE target app integration.

## 5. Exact integration matrix

| Question | Finding | Evidence class |
|---|---|---|
| Does the probe define APP_BLOCK? | Yes, 256u | Source-inspected |
| Is the final generated REND_FRAMES independently confirmed? | Not from the inspected source alone | Unverified per build |
| Does the probe define APP_USB_ROUTE? | No | Source-inspected |
| Is FM1B_USB_ROUTE enabled for this probe? | No, because the app route macro is absent | Source-derived |
| Does the probe call plat_usb_audio_in()? | No | Source-inspected |
| Does the probe enable CPU1 in fm1.toml? | No cpu2=true setting | Source-inspected |
| Does app.c call plat_cpu2_run/wait? | No | Source-inspected |
| Does app.c invoke Fm1FirmwareRuntime? | No | Source-inspected |
| Does the probe provide an ingress queue? | No | Source-inspected |
| Is there a current target product app adapter? | Not established; firmware README explicitly says none exists | Repository status declaration |
| Is USB input hardware-proven in FM1UNE? | No | Hardware-pending |

## 6. Architecture consequence

The previous render-context audit describes how a correctly configured fm1-base app callback would execute. This integration audit shows that the current FM1UNE CI probe does not exercise that ingress route and does not dispatch CPU1 work.

Accordingly:
- Do not use the probe's target build as evidence of USB ingress integration.
- Do not use its silence/tone callback as evidence of DSP integration or CPU1 scheduling.
- Do not design a producer/consumer queue around this probe.
- Do not infer that the portable runtime's mutable state is safe to split across cores.
- Keep the next target task as a separate, explicit adapter design after the product ingress topology and target execution plan are owner-approved.

A future target app adapter would need to define, explicitly and in one place:
1. USB route enable and supported host-attached operating mode;
2. app callback sample format, frame count and sample-rate contract;
3. runtime/workspace owner and lifecycle;
4. CPU0/CPU1 dispatch model, if any;
5. bounded callback work and measured deadline;
6. output routing and failure/bypass behaviour;
7. diagnostics and hardware validation gates.

## 7. Conclusion and change boundary

Source-inspected conclusion: the current branch's CI probe uses APP_BLOCK=256u but does not enable APP_USB_ROUTE, does not enable CPU1, does not read USB input, and does not link or call the portable FM1UNE runtime. It is an isolated platform compile/render/input probe only.

No product source, tests, target config, CI workflow, PR, branch topology, release artifact, license or stock firmware changed. No target build was run as part of this audit. No install, flash or hardware test was performed.
