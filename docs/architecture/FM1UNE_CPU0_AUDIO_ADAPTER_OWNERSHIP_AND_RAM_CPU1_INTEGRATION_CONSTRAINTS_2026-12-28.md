# FM1UNE CPU0 audio adapter ownership and RAM/CPU1 integration constraints — 2026-12-28

Status: DESIGN PROPOSAL / SOURCE-INSPECTED. Not owner-approved implementation requirements. No product implementation or target validation.

## 1. Exact source baseline

fm1-base: tidelands/fm1-base@ef33f45cd9ed0b999e897378cb549922cf6f0176
- device/main_fm1.c: aa44ab6ab649cc2edbff05ac2e4c784928f9916b
- include/plat.h: ecb572674df5611e60394f05931ffe12bc7fe7db
- device/plat_fm1.c: source inspected at the same commit
- tools/ramcode.py: 9bbe43c627570aa923f0e34d60a7922be246b1d0
- tools/build.py: c250729ec0e5977b197ebe7c2bb54c855bcec3a7
- docs/SECOND-CORE.md: source inspected at the same commit

BSP: hugelton/felucca-bsp@5e54988edf17cb2c189de1c1abbfcbbc92541824
- boards/fm1/fm1_audio.h: 4a40b36ecfaa86fab2061100059b43e93f8d81a8

FM1UNE:
- current CI-only probe app.h/app.c/fm1.toml were inspected on the documentation branch; the probe does not integrate the DSP runtime, USB route or CPU1.

## 2. CPU0 execution context and lifecycle

The platform's normal audio path is:
ALNK0 interrupt -> fm1_alnk0_irq() -> render_block() -> app_render().

The source sets REND_FRAMES = HALF_FRAMES. In the current probe APP_BLOCK is 256 frames, but the actual generated candidate configuration must still be confirmed from its build output. In the default non-aside path, render_block writes directly into the free half of the DMA buffer. It measures the render duration and increments late/xrun counters if DMA has advanced.

app_init() runs during startup before the platform starts USB and before normal main-loop operation. app_frame() and app_input_only() are called by the main loop. Therefore the proposed ownership split is:
- app_init(): one-time construction/initialization of the runtime and all persistent workspaces; no audio processing.
- app_render(): sole CPU0 owner of mutable DSP runtime state and all callback-time DSP processing.
- app_frame()/app_input_only(): UI, input and control-event handling; must not directly mutate objects currently owned by app_render().
- Any lifecycle reset/reconfiguration that clears or replaces DSP state must be serialized with the audio callback and must not run concurrently with it.

The USB playback pointer returned by plat_usb_audio_in() is callback-scoped: it is non-null only during app_render() when APP_USB_ROUTE is enabled and routing is active. The app must consume the block synchronously and must not retain the pointer, pass it to asynchronous work, or use it after the callback returns.

## 3. CPU0 control-state handoff proposal

The portable Fm1FirmwareRuntime is a mutable aggregate. Functions such as sequence lifecycle, EQ/dynamics configure/process, pitch guard and pitch-shifter initialization/process must not be called concurrently against the same aggregate.

Proposed ownership:
1. Main-loop handlers update a small pending control model (desired parameters, preset selection, mode flags).
2. Before the next audio callback, the main loop publishes a bounded immutable render-configuration snapshot.
3. app_render() reads the published snapshot and applies any DSP configuration changes itself at a controlled block boundary, then processes audio.
4. Only app_render() mutates per-block DSP state and the persistent workspaces while audio is running.

The pinned plat.h documents plat_lock()/plat_unlock() as a nested interrupt mask that restores the prior interrupt state. This can serialize a short CPU0 main-loop publication against the audio ISR. It is not a queue, does not make arbitrary objects thread-safe, and must not be used to protect long DSP work. One possible implementation is to prepare an inactive, fixed-size snapshot in the main loop and switch a small active-slot index under plat_lock(). This is a proposal only; exact ownership of app_tick, fast MIDI callbacks and any future timer callbacks must be included before implementation.

No C11 atomic, generic SPSC queue, or ISR-to-worker publication contract is established by the inspected platform source. Do not infer one from volatile or from the CPU0/CPU1 mailbox's csync.

## 4. RAM-resident callback integration conflict

The platform's PLAT_RAM_CODE places app functions in .app_ram. The build checker recursively follows their disassembly and rejects:
- a RAM-code call or jump into XIP code;
- an indirect call/jump from RAM code unless explicitly vouched for by ram_code_allow;
- a direct XIP-to-RAM call, because XIP and RAM code may be outside direct-call reach.

The current FM1UNE app.h declares app_render() as an ordinary function; it does not mark it PLAT_RAM_CODE or provide a PLAT_FAR dispatch wrapper.

There is a second concrete conflict if app_render() is later marked PLAT_RAM_CODE: plat_usb_audio_in() is implemented in device/plat_fm1.c as an ordinary, non-PLAT_RAM_CODE function (at the pinned source, the implementation returns uac_in_now). A RAM-resident app_render() that directly calls this API would have a RAM-to-XIP call edge and should fail the RAM-code audit. The pointer's callback-scoped lifetime does not change this code-placement fact.

This leaves an explicit design decision before implementation:
- Keep app_render() and its DSP call graph in XIP, and measure whether the real-time deadline is met with the actual USB/audio configuration; or
- obtain a platform-supported RAM-safe callback dispatch and USB-input accessor/parameter path, then place the complete hot call closure in RAM; or
- revise the platform API so the callback receives its input pointer without an XIP accessor call.

The latter two require platform integration changes and are not authorized by this documentation-only audit. Do not add a ram_code_allow exception merely to suppress a real hot-path XIP dependency.

Also note .app_ram and .c1_text share the same 32 KiB RAMTEXT region in the fixed map. CPU1 hot code competes with CPU0 RAM-resident callback code for that same region. The build checker and linker map must account for both together.

## 5. CPU1: defer partitioning until CPU0 baseline exists

The pinned platform documents CPU1 as a synchronous render worker:
- cpu2 must be enabled in fm1.toml and started once in app_init().
- Each render may submit one job, do a separate CPU0 portion, wait, then combine results.
- There is only one outstanding job.
- Each job must return within 8 ms; the audio half-buffer deadline may be shorter.
- CPU0 and CPU1 must not write the same output region concurrently; use separate buffers and combine after wait.
- With cpu2_fallback enabled, a failed/dropped job returns -1 and the render must perform the missing work on CPU0. Without fallback, a worker fault/timeout can restart the FM-1.
- plat_cpu2_sync() is a barrier for the CPU0/CPU1 job's shared data, not a general queue or ISR synchronization primitive.
- The default CPU1 job stack is 2816 bytes; plat_cpu2_stack() exposes measured depth.

Recommendation for this proposal: keep CPU1 disabled until a single-core CPU0 integration has a measured worst-case render time and a stable ownership map. Only then identify an independent, bounded DSP partition whose state and output buffers are disjoint, and measure both normal completion and CPU0 fallback against the audio deadline. Do not split the current shared Fm1FirmwareRuntime aggregate across cores.

## 6. Required evidence before implementation

A later target candidate should separately prove:
1. Exact fm1-base/BSP pins, feature flags, linker layout and generated audio block size.
2. Runtime/workspace sizes, alignments, addresses and section placement in the exact ELF/map.
3. DMA output buffer passes fm1_audio_buffer_valid() for the complete two-half span.
4. app_render() and all DSP callees meet the measured callback deadline under USB playback, MIDI/control load and worst-case pitch/dynamics paths.
5. The selected XIP or RAM callback strategy passes the exact build's ramcode.py audit; if RAM, include platform callback dispatch and USB input access.
6. Stack-depth analysis covers the interrupt call path and any CPU1 job stack separately.
7. If CPU1 is later enabled: exact disjoint-buffer ownership, 8 ms worker limit, fallback replay semantics, CPU1 stack high-water and measured audio deadline.
8. No install, flash, release packaging or hardware write occurs as part of these compile/link-only probes.

## 7. Change control

This document is a design proposal and source audit only. It does not approve any product implementation, platform API change, CPU1 enablement, feature flag change, or firmware operation. No product code, product tests, existing CI workflow, PR, branch topology, license, release artifact or stock firmware was changed. No target build, install, flash or hardware test was performed.
