# FM1UNE O1 render callback and CPU1 execution-context audit — 2026-12-28

Status: SOURCE-INSPECTED / DESIGN EVIDENCE. Documentation-only. This is not a product implementation, concurrency proof, WCET result, or hardware validation.

## 1. Exact pinned source identity

Platform:
- tidelands/fm1-base@ef33f45cd9ed0b999e897378cb549922cf6f0176
- device/main_fm1.c blob aa44ab6ab649cc2edbff05ac2e4c784928f9916b
- device/plat_fm1.c blob 8a1da27fd740ee305690dcb4e716d6e792760be0
- include/plat.h blob ecb572674df5611e60394f05931ffe12bc7fe7db

BSP:
- hugelton/felucca-bsp@5e54988edf17cb2c189de1c1abbfcbbc92541824
- chip/fm1_cpu1.h blob fbedc1a668bd386a491b7278b999bda5e394f61b
- chip/fm1_irq.h blob 1794f33b5a84cb97609ceb61194066436f7b1ecb

FM1UNE bring-up branch inspected:
- architecture/interspecs-runtime-ownership-2026-12-27
- ci/fm1-bringup/app.h blob 78b3a572d5ac260d3924064f6c75eed0b2a6263c
- ci/fm1-bringup/fm1.toml blob 53c670ceb81f0bf5b14ab059d0b97d696250ea31

## 2. Source-proven render execution chain

The pinned device/main_fm1.c defines fm1_alnk0_irq() as the ALNK0 interrupt handler. In the ordinary render path it calls render_block() directly. render_block() iterates through HALF_FRAMES in chunks of REND_FRAMES and calls app_render(..., REND_FRAMES, ...) for each chunk.

For the pinned source:
- REND_FRAMES = HALF_FRAMES.
- HALF_FRAMES is derived from the app block configuration; source comments describe the default 256-frame half, but a candidate's actual generated configuration must still be inspected.
- The USB input pointer is installed immediately before app_render() and cleared immediately after it returns.
- plat_usb_audio_in() returns that callback-scoped pointer.
- Therefore app_render() executes synchronously inside the ALNK0 audio interrupt call chain, and the USB input pointer is valid only for that callback invocation.

Call chain:

    ALNK0 interrupt
      fm1_alnk0_irq()
        render_block()
          uac_route_in(uac_in, REND_FRAMES)  [only when USB route is enabled]
          uac_in_now = uac_in
          app_render(output, REND_FRAMES, gain)
          uac_in_now = NULL
          uac_mix(...)

This is not a main-loop callback or a separately scheduled application task. The audio ISR is responsible for meeting the DMA half-buffer deadline. The source comments describe a default 256-frame half as approximately 5.8 ms at nominal 44.1 kHz; the actual clock and render configuration must be used for candidate-specific timing.

## 3. CPU1 is an explicitly dispatched worker, not the app_render caller

The pinned platform contract documents CPU1 (plat_cpu2_*, backed by BSP fm1_cpu1_*) as a worker for part of the render:
- CPU1 is started once from app_init() if enabled by the build.
- The render caller submits a function and 32-bit argument through plat_cpu2_run().
- CPU0 performs its own share, then calls plat_cpu2_wait().
- Only one job may be outstanding.
- plat_cpu2_run() returning 0 means the caller must do the work itself.
- With fallback enabled, a failed/dropped CPU1 job is not replayed; the render must perform the work itself.
- Without fallback, a worker fault, misread, timeout or failed start can cause restart.
- CPU1's loop polls a mailbox; it executes the submitted function and then publishes completion.
- CPU1's interrupt bank is disabled by the BSP worker setup; CPU1 is not an independent audio-IRQ consumer in this documented model.

The csync barrier in the BSP is scoped to the CPU0↔CPU1 mailbox and shared state of a submitted job. It is not a general-purpose SPSC queue contract and does not prove arbitrary producer/consumer publication, ISR-to-worker atomics, or cache coherence for unrelated buffers.

Consequently, a future CPU1 split could be a synchronous fork/join inside the render deadline, not a freely running asynchronous ingress consumer. Any job arguments and shared sample buffers require an explicit ownership/lifetime proof spanning plat_cpu2_run() through plat_cpu2_wait().

## 4. Current FM1UNE CI bring-up probe is not evidence of this integration

The inspected ci/fm1-bringup/app.h declares app callbacks and APP_CPU_KHZ, but does not define APP_USB_ROUTE or a CPU2 app feature. Its fm1.toml is explicitly CI-only and does not set cpu2 = true. The app is a target bring-up probe, not the FM1UNE product application or its audio ingress integration.

Therefore:
- The source proves how the pinned platform would call app_render().
- It does not prove that the current FM1UNE CI probe receives USB playback input.
- It does not prove that FM1UNE currently enables CPU1.
- It does not prove an FM1UNE producer/consumer topology.

## 5. Consequences for ingress architecture

### Synchronous callback path
The callback can copy the callback-scoped input into app-owned storage before returning. However, that copy consumes CPU0 audio-render budget and must be included in the measured worst-case callback cost. If the DSP is also run synchronously, the complete DSP path must fit the remaining render deadline.

A queue is not required merely to preserve the input pointer: a direct bounded copy into a preallocated, exclusively owned buffer is sufficient if processing is synchronous and ownership is clear.

### CPU1 fork/join path
If a future product build enables CPU1 and submits a DSP job from the render:
- CPU0 and CPU1 may process separate regions or separate stages only with explicitly partitioned, non-overlapping mutable state.
- CPU0 must not reuse or mutate a buffer until CPU1 completion is observed.
- CPU1's single-job mailbox does not provide multiple queued blocks or independent stream buffering.
- The job must finish within the audio deadline; the BSP's 8 ms worker timeout is a fault threshold, not an acceptable audio latency budget.
- Fallback behaviour and job-drop handling must preserve deterministic output and runtime state.
- Existing runtime ownership constraints still apply; a single mutable Fm1FirmwareRuntime must not be concurrently mutated by both cores.

### Main-loop consumer
A main-loop consumer would be asynchronous relative to the render callback, but no generic real-time queue or scheduling primitive has yet been proven for that route. It would also add queueing latency and needs an explicit bounded producer/consumer mechanism. Do not assume that plat_yield, APP_LOOP or the CPU1 mailbox supplies that queue.

## 6. Required follow-up evidence

Before selecting a topology:
1. Inspect the exact generated candidate fm1.toml and build macros to establish APP_BLOCK, HALF_FRAMES, REND_FRAMES, FM1B_USB_ROUTE and FM1B_CPU2.
2. Inspect the actual FM1UNE app entry points and confirm whether it defines APP_USB_ROUTE, enables CPU1, and invokes any plat_cpu2_* APIs.
3. Trace every CPU1 job argument and shared buffer to prove lifetime and single-writer ownership.
4. Obtain target measurements for copy cost, CPU0 callback duration, CPU1 job duration, maximum interrupt nesting/latency, and deadline margin.
5. Establish the exact queue or direct-buffer synchronization contract only after those facts are known.
6. Confirm physical host playback and disconnect/reconnect behaviour on hardware before treating the path as hardware-proven.

## 7. Conclusion

Source-inspected conclusion: app_render() is called synchronously from the ALNK0 audio interrupt on the render path. CPU1 is an optional, explicitly dispatched one-job worker used by the render caller, not an automatically scheduled asynchronous consumer. The current CI bring-up probe does not establish USB route or CPU1 product integration.

No queue topology is selected. No product code or tests were changed. No firmware was built for installation, installed, flashed or hardware-tested. No PR, branch topology, release artifact, license or stock firmware was changed.
