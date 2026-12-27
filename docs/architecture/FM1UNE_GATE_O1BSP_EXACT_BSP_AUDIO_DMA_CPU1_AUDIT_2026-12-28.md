# FM1UNE Gate O1-BSP — exact Felucca BSP audio, DMA and CPU1 synchronization audit

**Date:** 28 December 2026  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Status:** Documentation-only source audit; not an implementation authorization  
**Docs branch:** `architecture/interspecs-runtime-ownership-2026-12-27`  
**Previous docs commit:** `9995825a8bcec8bd5767bee829d97d4c5ce5c2b3`  
**fm1-base:** `tidelands/fm1-base@ef33f45cd9ed0b999e897378cb549922cf6f0176`  
**Exact BSP gitlink:** `hugelton/felucca-bsp@5e54988edf17cb2c189de1c1abbfcbbc92541824`

## 1. Scope and source identity

The `fm1-base` tree at the pinned commit contains a `bsp` gitlink (mode `160000`) whose exact commit is `5e54988edf17cb2c189de1c1abbfcbbc92541824`. Its `.gitmodules` URL is `https://github.com/hugelton/felucca-bsp`. This resolves the exact BSP source baseline used by the T0 workflow; it is no longer an unspecified submodule revision.

This audit inspected the exact BSP versions of:

- `boards/fm1/fm1_audio.h`
- `chip/fm1_irq.h`
- `chip/fm1_cpu1.h`
- `chip/fm1_cpu1_stop.h`
- `chip/fm1_time.h`
- `docs/BOARD_IO.md`

and the pinned fm1-base `include/plat.h`, `device/main_fm1.c`, `device/plat_fm1.c`, and `docs/SECOND-CORE.md`.

This is source inspection only. It is not a hardware test, target WCET measurement, RAM-map proof, or authorization to implement/flash.

## 2. Important correction: FM-1 ALNK0 is output-only

The exact BSP header identifies the FM-1 ALNK0/I2S path as **audio output to the external codec**, double-buffered DMA. Its fixed format is stereo L/R interleaved signed Q23 in `int32_t` words. The FM-1 board implementation is output-only; the BSP's separate Pocket AMP example adds an input channel, but that is a different board and cannot be transferred to FM-1.

Therefore:

- ALNK0 proves the real-time output/render DMA path.
- It does **not** prove an FM-1 physical microphone/line-in audio ADC path.
- The USB playback route from the computer into `app_render()` remains a separate, proven app-level ingress route.
- The FM-1 ADC facilities described in `plat.h` are for battery/panel sensing and do not establish audio-rate capture.

This resolves the physical audio-input question more strongly than the earlier application-API-only audit: the pinned FM-1 board audio driver is explicitly output-only.

**Sources:**
- https://github.com/hugelton/felucca-bsp/blob/5e54988edf17cb2c189de1c1abbfcbbc92541824/boards/fm1/fm1_audio.h
- https://github.com/hugelton/felucca-bsp/blob/5e54988edf17cb2c189de1c1abbfcbbc92541824/docs/BOARD_IO.md

## 3. Exact DMA buffer and half-buffer contract

The BSP's checked initialization API, `fm1_audio_init_checked()`, validates:

- buffer alignment and capacity;
- placement in ordinary FM-1 SRAM, excluding the reserved boot-info/mailbox/vector area;
- even sample-word count and maximum hardware length;
- the fixed nominal audio rate and recognized stock audio PLL;
- a valid ALNK0 ISR wrapper and interrupt priority 0..7;
- that DMA is not already running.

On successful initialization it masks the ALNK0 source, clears both halves, configures the peripheral and DMA address/length, attaches the ISR, executes `csync` before starting DMA, and returns a status. New callers are expected to check that status.

The application owns the two-half buffer allocation. DMA continuously consumes one half while the ISR/application fills the other. The ISR reads the free-half selector as a snapshot; that snapshot is valid only while DMA is consuming the other half. Rendering must complete within one half-buffer period, including interrupt latency and higher-priority interrupts.

Acknowledgement executes `csync` to publish sample stores before clearing the half event. It does not pause DMA or extend the deadline. If refill is late, hardware repeats stale samples; a late write can overlap DMA reads and create mixed old/new output. Pending bits may coalesce. There is no automatic silence, software underrun counter or queued callback in this BSP driver. Comparing the free-half snapshot before and after render detects some late refills but cannot prove absence of underruns.

Stopping is serialized: `fm1_audio_stop()` must run with global interrupts disabled and against the ISR. It masks ALNK0, disables DMA, executes `csync`, clears pending bits, and returns only after DMA is disabled. The application allocation remains application-owned and can be reused/replaced after stop. This is a concrete buffer contract for output DMA, not a generic input DMA lease.

### 3.1 Rate correction

The BSP calls the supported mode nominal 44.1 kHz, but documents the physical divider ratio as:

`24,000,000 / 544 = 44,117.647...` Hz

A 256-frame half therefore lasts approximately 5.803 ms. Exact 44,100 Hz and 48 kHz are not supported contracts by this driver. The previous O1 summary's “44.1 kHz” should be read as nominal only; timing and pitch calibration must use the documented physical ratio where appropriate. This ratio was corroborated by earlier DMA-event measurements recorded in the BSP documentation, not newly measured in this audit.

**Source:** `docs/BOARD_IO.md` and `boards/fm1/fm1_audio.h` at the exact BSP commit above.

## 4. Interrupt contract and nesting

The BSP interrupt HAL defines ALNK0 as IRQ 11 and TIMER5 as IRQ 63. The application attaches the ALNK0 ISR through an assembly wrapper at a configured priority. The pinned fm1-base setup passes priority 3. Interrupt priorities are 0..7 in the BSP API; the source inspected here does not provide a blanket application guarantee that arbitrary ISR nesting or blocking operations are safe.

The BSP's panel/audio board contract states that applications serialize access to each peripheral; the drivers do not supply locks or a scheduler. The ALNK0 output path has explicit DMA-half timing and recovery constraints. It must not be used as evidence that the app can do unbounded work, wait on a worker indefinitely, or manipulate another peripheral from a nested ISR.

The exact `fm1_irq.h` primitives include `fm1_irq_off()`, `fm1_irq_on()`, `fm1_irq_mask()` and `fm1_irq_unmask()`. These are low-level interrupt controls, not a general application queue. A critical section that globally masks interrupts has direct audio-deadline implications and cannot be adopted for a producer/consumer handoff without bounding its duration and checking priority/context requirements.

**Sources:**
- https://github.com/hugelton/felucca-bsp/blob/5e54988edf17cb2c189de1c1abbfcbbc92541824/chip/fm1_irq.h
- https://github.com/hugelton/felucca-bsp/blob/5e54988edf17cb2c189de1c1abbfcbbc92541824/docs/BOARD_IO.md

## 5. CPU1 worker: exact implementation and corrected limits

The pinned BSP `chip/fm1_cpu1.h` implements CPU1 as a polled worker:

- CPU1's interrupt bank is disabled; it does not run an independent interrupt-driven RTOS task.
- CPU0 publishes one function pointer, one 32-bit argument, a check word and a monotonically incremented request.
- CPU1 polls the mailbox, validates the check word, runs the job, then publishes completion.
- CPU0 and CPU1 use single-writer mailbox words arranged on separate cache lines.
- `FM1_CPU1_SYNC()` is exactly `asm volatile("csync" ::: "memory")`, used around mailbox publication/observation.
- `fm1_cpu1_run()` refuses a new job if CPU1 is off or a prior job remains outstanding.
- `fm1_cpu1_wait()` spins until completion or the timeout; the default is 8,000 microseconds.
- The default CPU1 user/job stack is 2,816 bytes, configurable by build macro; fm1-base's documented `cpu2_stack` setting accepts 1,024..16,384 bytes in multiples of eight. Stack high-water is available through `plat_cpu2_stack()`.
- CPU1 must be started at power-on before audio and timers, with interrupts off. fm1-base wraps this with `plat_cpu2_set()` during `app_init()`.

### 5.1 Reliability qualification

The BSP documents a real second-core shared-memory read problem on some FM-1 units. CPU1 therefore validates the mailbox check word before executing each job. A misread, fault, missed start response or job exceeding the 8 ms timeout is treated as a worker failure.

With the default no-fallback configuration, such a failure holds CPU1 and restarts the FM-1 with a crash record. With fallback enabled, CPU1 is retired and CPU0 continues alone; the in-flight job is dropped, not automatically replayed by the BSP. The app must execute its own fallback work exactly once if it chooses that configuration.

This is a material risk for a live audio product: the second-core path is optional, device-dependent and has failure modes that must be included in the product acceptance and recovery plan. Do not silently make CPU1 mandatory for the only viable audio path.

### 5.2 What `csync` does and does not establish

The source explicitly documents `csync` as a barrier between the two cores' shared-memory reads and writes. That is concrete evidence for the CPU0↔CPU1 mailbox protocol implemented by this BSP.

It does **not** establish:
- a C11 `stdatomic.h` implementation or lock-free guarantees;
- a portable acquire/release model for arbitrary shared objects;
- safety for publication between the main loop and arbitrary ISRs;
- a generic SPSC/MPMC queue;
- that `volatile` alone is sufficient for a new FM1UNE cross-context protocol.

Therefore `plat_cpu2_sync()` can only be considered for the documented CPU0↔CPU1 domain after the exact call context and ownership protocol are designed. It must not be reused as a general interrupt-safe publication primitive.

**Sources:**
- https://github.com/hugelton/felucca-bsp/blob/5e54988edf17cb2c189de1c1abbfcbbc92541824/chip/fm1_cpu1.h
- https://github.com/hugelton/felucca-bsp/blob/5e54988edf17cb2c189de1c1abbfcbbc92541824/chip/fm1_cpu1_stop.h
- https://github.com/tidelands/fm1-base/blob/ef33f45cd9ed0b999e897378cb549922cf6f0176/docs/SECOND-CORE.md

## 6. RTOS/task and lock observations

The inspected platform exposes a separate network task only for the optional Wi-Fi/lwIP feature (`plat_net_task`); the `plat.h` documentation says socket calls wait and the main loop must not. This is not a general-purpose audio worker API and does not establish that FM1UNE can schedule DSP work there. The FM-1's CPU1 worker remains the only explicitly documented second-core job interface found in this path.

The board driver documentation says no locks or scheduler are supplied. Peripheral access is an application serialization responsibility. Existing platform-specific rings and lock helpers serve particular MIDI/USB paths and are not an application-level general queue contract. No generic FM1UNE-safe critical-section/atomic queue contract was identified in the inspected source closure.

## 7. Updated primitive matrix

| Primitive / property | Exact evidence | O1-BSP conclusion |
|---|---|---|
| FM-1 ALNK0 audio | FM-1 BSP driver | Output-only stereo Q23 double-buffer DMA |
| Physical audio ADC ingress | No FM-1 audio-input driver; ALNK0 output-only | Not established; current board path points against it |
| Computer USB playback ingress | fm1-base `APP_USB_ROUTE` / `plat_usb_audio_in()` | Proven callback-scoped app input |
| DMA half ownership | BSP `fm1_audio.h` / `BOARD_IO.md` | Application owns output buffer; DMA consumes one half, app fills free half |
| Half deadline | Physical divider and 256-frame half | ~5.803 ms nominal configuration; underruns repeat stale samples |
| ISR controls | BSP `fm1_irq.h` | Low-level mask/global interrupt controls; not a queue |
| CPU1 job handoff | BSP `fm1_cpu1.h` | One job, polled CPU1, mailbox + `csync` barrier |
| CPU1 timeout | BSP default 8,000 us | Timeout can trigger worker retirement/restart |
| CPU1 stack | 2,816-byte default; build-configurable 1,024..16,384 | Must measure actual high-water for selected build |
| CPU1 interrupt use | CPU1 interrupt bank disabled | Worker is not an interrupt-driven general task |
| Generic RTOS task | Only feature-specific Wi-Fi network task found | No general audio task API established |
| C11 atomics / generic lock-free queue | Not established in inspected sources | Do not assume |
| Generic DMA input lease | Not present in FM-1 app-facing API | Do not assume |

## 8. Implications for FM1UNE

1. The real-time output render and input capture must be treated as separate paths. The FM-1's onboard ALNK0 is not a physical audio-input peripheral.
2. If the intended live vocal source is a microphone, its supported ingress route must be explicitly identified. Current platform evidence supports computer USB playback routed into the app; it does not prove direct mic/line ADC capture.
3. Any audio output processing must meet the approximately 5.8 ms half-buffer deadline, including interrupt latency and USB service interference. An 8 ms CPU1 timeout is longer than one audio half and is therefore not a usable deadline target for work that must complete in the same half.
4. CPU1 can potentially run bounded work concurrently with CPU0, but its mailbox, job ownership, no-overlap rule, device-specific memory-read reliability and failure mode require an explicit design and target validation. Do not use it as an unqualified worker for the current pitch detector.
5. The 8 KiB CPU0 app-render stack and configurable CPU1 job stack must be budgeted separately. The existing 8 KiB YIN workspace and 16 KiB pitch-shifter delay storage require persistent, explicitly owned placement; neither should be casually allocated on the render stack.
6. No generic app-level queue/atomic publication mechanism has been proven. The ownership contract must remain conservative until a supported handoff primitive is chosen and its context-specific semantics are demonstrated.

## 9. Gate O1-BSP result

**Result: BSP facts established; product ingress and integration remain open.**

Established from exact source:
- Exact BSP commit: `5e54988edf17cb2c189de1c1abbfcbbc92541824`.
- FM-1 ALNK0 is output-only stereo Q23 DMA.
- Output DMA is double-buffered with an application-owned allocation and a free-half refill deadline.
- The nominal 44.1 kHz mode physically runs at approximately 44,117.647 Hz on the documented stock PLL; 256 frames take approximately 5.803 ms.
- The CPU1 worker is a polled, one-job mailbox using `csync` for its two-core shared-memory protocol.
- CPU1 timeout/fault/misread handling can retire the worker or restart the FM-1 depending on build configuration.
- CPU1's default job stack is 2,816 bytes and is measurable/configurable.

Still open:
- product decision and actual supported route for the FM1UNE vocal/microphone input;
- actual FM1UNE task/ISR call graph on the device;
- target RAM placement/headroom and stack high-water;
- worst-case render and USB-interference WCET;
- proof that any chosen CPU1 job fits the audio deadline with acceptable fallback behaviour;
- physical hardware validation on the intended FM-1 revision.

**O1-BSP is source-audit complete for the inspected primitives, but overall Gate O1 remains open** until the product input route, complete integration graph and target timing/memory evidence are settled.

## 10. Change control

Documentation-only. No FM1UNE product source, product tests, T0 source or workflow, PR, firmware image or device state changed. No branch operation, merge, rebase or cherry-pick was performed. No install or flash occurred. No licence or stock firmware change was made.
