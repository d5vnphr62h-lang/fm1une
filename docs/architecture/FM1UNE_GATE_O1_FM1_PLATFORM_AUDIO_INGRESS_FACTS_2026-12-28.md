# FM1UNE Gate O1 — FM-1 platform facts and audio-ingress primitives

**Date:** 28 December 2026  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Status:** Documentation-only platform source audit; not an implementation authorization  
**Docs branch:** `architecture/interspecs-runtime-ownership-2026-12-27`  
**Audited branch HEAD before this document:** `2035c11f2052770407b55ef7798ac24e2ec57fc4`  
**Platform baseline:** `tidelands/fm1-base` at `ef33f45cd9ed0b999e897378cb549922cf6f0176`  
**T0 workflow:** `.github/workflows/fm1une-t0-runtime-compile.yml` on `ci/fm1une-t0-runtime-link-probe-2026-12-27`

## 1. Scope and evidence rules

This audit identifies primitives actually documented or implemented in the pinned fm1-base/Felucca platform baseline. It distinguishes:

1. **Platform API documented** — declared by fm1-base's application-facing interface.
2. **FM-1 implementation source-inspected** — the pinned device-side source shows the concrete call path.
3. **BSP/SDK primitive** — a lower-level facility whose exact semantics must be checked in the pinned BSP/SDK source before relying on it.
4. **FM1UNE integration proven** — a complete product call path, ownership model and timing/memory behaviour demonstrated for FM1UNE.

The first three categories do not automatically establish the fourth. In particular, the audit does not infer a general-purpose RTOS, lock-free queue, atomic publication protocol or arbitrary DMA buffer ownership model from the presence of audio interrupts or a second core.

No product source, product tests, existing PR, firmware image or hardware state is changed by this audit.

## 2. Pinned platform identity and app execution contract

The T0 workflow checks out `tidelands/fm1-base` at the exact commit above, recursively checks out its BSP submodule, and runs the pinned JieLi toolchain / AC79 SDK setup. The workflow's source manifest records the resolved fm1-base and BSP commits. The workflow is explicitly compile/link-only and contains no install or flash step.

The pinned fm1-base porting guide documents the application contract:

- `app_init()` runs at boot.
- `app_render(int32_t *lr, uint32_t n, uint32_t master_q12)` runs in the audio interrupt.
- The render receives interleaved stereo frames in 24-bit sample representation.
- The application render must be short and runs on an **8 KiB stack**.
- UI frame/input functions run in the main-loop/UI context, separately from the audio interrupt.

This is a material constraint for FM1UNE: the 8 KiB audio stack is not an appropriate place for the existing 8 KiB `Fm1PitchDetectWorkspace`, and the 16 KiB pitch-shifter delay line is persistent state rather than stack scratch. Any future detector workspace must have an explicit persistent owner and target RAM placement.

**Evidence:** pinned `skill/felucca-to-fm1-base/PORTING.md`; exact file URL:  
https://github.com/tidelands/fm1-base/blob/ef33f45cd9ed0b999e897378cb549922cf6f0176/skill/felucca-to-fm1-base/PORTING.md

## 3. Audio execution path found in the FM-1 device implementation

The pinned `device/main_fm1.c` shows the following concrete output-render path:

1. `audio_init()` allocates/clears the platform's two-half audio buffer and calls `fm1_audio_init(..., isr_alnk0, 3)`.
2. The ALNK0 interrupt reaches `fm1_alnk0_irq()`.
3. On a completed/free half, the handler calls `render_block()`.
4. `render_block()` invokes the app's `app_render()` for `REND_FRAMES` chunks.
5. The default `HALF_FRAMES` is 256 frames at 44.1 kHz (approximately 5.8 ms per half); the application render chunk follows `APP_BLOCK`.
6. The code measures render duration and records late halves / audio xruns.

The normal path renders directly into the currently free half of the DMA-backed audio buffer. Optional `audio_aside` modes render into a separate buffer and commit/copy later. These are output-render mechanisms; they are not, by themselves, a generic FM1UNE input queue.

The same file documents TIMER5 at 10 kHz and USB service/poll work within that interrupt path. USB audio servicing may run nested in the audio render for particular channel configurations. The source comments explicitly describe the interleaving constraints for the USB audio service and consumer ring. This proves that the platform has carefully arranged specific interrupt/service paths; it does not authorize FM1UNE to add arbitrary nested ISR work or to reuse those internal rings.

**Evidence:** pinned `device/main_fm1.c`; exact file URL:  
https://github.com/tidelands/fm1-base/blob/ef33f45cd9ed0b999e897378cb549922cf6f0176/device/main_fm1.c

## 4. USB audio ingress: what exists and what it means

The pinned fm1-base README and `include/plat.h` describe several distinct USB-audio directions:

### 4.1 Computer playback delivered into the FM-1 app

With the relevant USB-audio output feature enabled, `APP_USB_ROUTE` exposes the computer's USB playback stream as the app's input:

- `plat_usb_audio_route(on)` enables/disables the route.
- `plat_usb_audio_in()` returns the current interleaved stereo 24-bit input block **during `app_render()`**.
- The pointer is zero when routing is off, outside `app_render()`, or when the required USB-audio output feature is absent.
- The platform source stages a render-sized block in `uac_in` (in the platform `.pool` section), sets the current input pointer for the duration of `app_render()`, then clears that pointer.

This is a concrete USB audio ingress path from a computer into the FM-1 app. Its documented API lifetime is callback-scoped. FM1UNE must not retain the returned pointer after the render call or assume it is a persistent DMA buffer.

### 4.2 FM-1 audio captured by the computer

The USB audio input/capture direction exposes the FM-1's own output or app-provided channels to the computer for recording. Optional `APP_USB_CAPTURE` / `app_usb_capture` provides app-owned channels (2, 4 or 8 subject to format limits). This is an outbound capture/recording path from the FM-1 to the computer, not an external microphone ingress path into FM1UNE.

### 4.3 What is not established

The inspected API does not establish a general-purpose physical microphone/line-in ADC stream for FM1UNE. The platform does contain ADC support for other functions (for example battery and panel sensing), but that is not proof of an audio-rate ADC capture path. The USB-audio route is host-computer playback into the FM-1, not proof that the FM-1 can act as a generic USB Audio Class host for arbitrary USB microphones.

The separate `usb_host` feature described by `plat.h` is a USB-MIDI/controller and optional USB-drive host path. Its documented restrictions say the FM-1 cannot simultaneously be in the computer/device USB role with USB audio, backup or mirror. Do not equate USB-MIDI host support with USB-audio host support.

**Evidence:** pinned `README.md`, `include/plat.h`, `device/main_fm1.c` and `device/plat_fm1.c`. Exact source URLs:
- https://github.com/tidelands/fm1-base/blob/ef33f45cd9ed0b999e897378cb549922cf6f0176/README.md
- https://github.com/tidelands/fm1-base/blob/ef33f45cd9ed0b999e897378cb549922cf6f0176/include/plat.h
- https://github.com/tidelands/fm1-base/blob/ef33f45cd9ed0b999e897378cb549922cf6f0176/device/plat_fm1.c

## 5. Second core: available primitive and limits

The pinned fm1-base `docs/SECOND-CORE.md` documents an optional second-core worker:

- Enabled at build time with `cpu2 = true`.
- Started during `app_init()`, before audio and timers.
- One job can be submitted with `plat_cpu2_run(fn, arg)`.
- The first core performs its own work and calls `plat_cpu2_wait()` before combining results.
- A job must complete within 8 ms; the interface takes one job at a time.
- The worker is intended for a bounded part of the render, with separate output buffers and explicit ownership.
- For shared flags/counters, the guide calls for `volatile` and `plat_cpu2_sync()` between a write and a dependent read on the other core.
- Settings read by an active worker must not be changed by the main loop until the worker has finished; update them in the render before handing off the next job.

This is a specific two-core render-worker contract, not evidence of a general task scheduler, arbitrary background analysis service, multi-producer command queue or lock-free queue library. It is also not a reason to run YIN concurrently with the live render without measuring its execution time and respecting the one-job/8-ms limit.

The guide's stated `volatile` + `plat_cpu2_sync()` recipe is specific to its documented second-core use. It must not be generalized into a C11 atomic or cross-ISR publication guarantee. The exact barrier, interrupt and memory-order semantics must be verified in the pinned BSP implementation before use in a new handoff design.

**Evidence:** pinned `docs/SECOND-CORE.md`; exact file URL:  
https://github.com/tidelands/fm1-base/blob/ef33f45cd9ed0b999e897378cb549922cf6f0176/docs/SECOND-CORE.md

## 6. Synchronization and concurrency findings

| Primitive / property | Evidence found | O1 conclusion |
|---|---|---|
| Audio interrupt | ALNK0 IRQ invokes render path | Proven platform execution context |
| Main loop / UI | Main-loop UI and input polling documented | Proven separate context |
| TIMER5 interrupt | 10 kHz timer IRQ, USB service and app tick hooks | Proven additional interrupt context |
| USB audio ingress ring/service | Implemented in platform/BSP and exposed as callback-scoped input block | Proven for the specific USB route; internal ring ownership is platform-owned |
| Second core worker | One submitted job, wait/result handoff, max 8 ms | Proven optional primitive with narrow contract |
| General RTOS task API | Not identified in inspected fm1-base app API/docs | Not established; do not assume |
| Generic SPSC/MPMC queue API | Not identified in inspected app API/docs | Not established |
| C11 atomics / lock-free widths | No app-level guarantee identified in inspected sources | Not established |
| Critical-section API for FM1UNE publication | No suitable contract identified in inspected sources | Not established |
| Cross-context memory barriers | `plat_cpu2_sync()` documented for second-core job handoff only | Exact semantics and ISR applicability require BSP inspection |
| DMA buffer lease/ownership API for FM1UNE | Platform audio output buffer is BSP-owned; no general app-facing input DMA lease found | Not established |
| Stack size | App render has 8 KiB stack; CPU2 has configurable separate stack | Proven documented limits; actual high-water remains unmeasured |
| Audio deadline | 256-frame half ≈5.8 ms at 44.1 kHz by default; second-core job max 8 ms | Render deadline is tighter than CPU2 maximum job limit; WCET must be measured |

No generic queue or atomic implementation should be selected from this evidence. The existing ownership contract's proposed SPSC queue, double-buffer or versioned snapshot remains a design option only, not a platform fact.

## 7. Implications for FM1UNE's ownership contract

1. **Keep the real-time render small.** The app callback is in the audio interrupt and has an 8 KiB stack. The current 8 KiB YIN workspace must not be put on that stack.
2. **Treat USB route input as a borrowed block.** Consume/copy it inside the callback or define a separate bounded transfer whose ownership and copy timing are proven. Do not keep `plat_usb_audio_in()`'s pointer after `app_render()`.
3. **Do not assume generic physical audio input.** The pinned platform evidence proves computer-to-FM-1 USB playback routing, not FM-1 microphone/line-in ADC streaming or arbitrary USB microphone hosting.
4. **Do not assume a general background worker.** The second core is one bounded render job at a time. If analysis is offloaded there, the complete job and data ownership must fit the documented timing and concurrency rules.
5. **Keep UI/control out of live mutable DSP state.** The existing `Fm1FirmwareRuntime` still requires one owner. The platform API evidence does not provide a ready-made FM1UNE command queue or atomic snapshot.
6. **Measure under the actual USB configuration.** USB audio servicing can nest with render for some channel configurations. The target call graph must include these interactions and cannot be modelled as a simple isolated audio callback.

## 8. Open evidence required before O1 can be fully closed

The following have not been proven by the inspected fm1-base application-facing sources:

- exact FM-1 hardware revision and exact target chip variant used by the intended device;
- exact resolved Felucca BSP submodule commit for the audited workflow run (the workflow records it in its generated source manifest, but that artifact has not been used here to assert a specific SHA);
- lower-level BSP implementation details for ALNK0/DMA half-buffer ownership, USB Audio rings and interrupt priorities;
- whether the SDK exposes any additional RTOS, atomic or critical-section facilities that are safe for this exact application/ISR context;
- memory-ordering semantics of `plat_cpu2_sync()` and whether it is valid in any interrupt context;
- exact app render stack high-water and total target RAM map under FM1UNE's complete feature configuration;
- actual physical audio input route needed by FM1UNE product scope (built-in ADC, USB playback route, or external host path);
- measured block cadence, worst-case USB service interference and FM1UNE DSP WCET on hardware.

These are explicit evidence gaps, not proof that the capabilities do not exist below fm1-base.

## 9. Gate O1 result

**Result: PARTIALLY ESTABLISHED — platform execution and USB route facts proven; synchronization/physical ingress details still open.**

Established:
- FM-1 audio render runs in ALNK0 interrupt context.
- Default half-buffer is 256 frames at 44.1 kHz (about 5.8 ms).
- App render stack is documented as 8 KiB.
- Computer USB playback can be routed into the app during `app_render()`.
- FM-1 output/app channels can be captured by the computer through the separate USB capture direction.
- An optional second-core, one-job-at-a-time render worker exists with a documented 8 ms job ceiling.

Not established:
- generic physical audio ADC ingress for FM1UNE;
- arbitrary USB Audio Class host input;
- general-purpose task scheduler/queue/atomic primitives appropriate for this design;
- complete DMA/ring ownership and memory-ordering guarantees;
- actual FM1UNE target call graph, RAM headroom or WCET.

**O1 is not closed.** Next evidence step is a lower-level BSP/SDK audit of the exact submodule revision: ALNK0 and USB audio implementation, interrupt priorities/nesting, CPU2 barrier implementation, and any available synchronization primitives. This must remain source inspection/documentation-only until a separate implementation authorization.

## 10. Change control

This file is a documentation-only audit. No product source, tests, target probe source, workflow, PR or firmware image was changed. No branch was created or retargeted; no merge, rebase or cherry-pick was performed. No package was installed or flashed. No licence or stock firmware change was made.
