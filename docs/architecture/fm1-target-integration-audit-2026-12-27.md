# FM Tune / FM1UNE — FM-1 target integration audit

Date: 27 December 2026  
Repository: `d5vnphr62h-lang/fm1une`  
PR: #24 — `architecture/firmware-first-feature-parity-2026-12-20`  
Source baseline before this document: `495e9fcafd5534a238a4ebd4827613213baf5940`  
Status: architecture / source audit only. No target firmware image, flash operation or hardware test was performed.

## 1. Executive conclusion

The FM-1 is a viable target for a firmware-first FM Tune implementation, but it is not a generic audio-interface MCU with an analog microphone input.

The strongest current path for a custom FM Tune firmware is:

- use the open `fm1-base` + `felucca-bsp` platform as the leading integration candidate;
- use USB Audio Class playback from an external host as the documented primary audio-ingress path, and USB Audio capture for corrected output back to that host;
- keep the portable C DSP independent of platform headers;
- run bounded sample processing in the audio render path;
- move pitch analysis, parameter preparation, UI and storage outside the hard audio deadline;
- add a real PI32v2 target build and target timing diagnostics before claiming the DSP fits.

This is a candidate recommendation, not an approved platform selection or an implementation instruction. `fm1-base` is beta and its platform API is still evolving. FM1 Open is a useful reference for the RTOS, audio APIs and Bluetooth audio ingress, but its proprietary binary engine SDK, linking terms and Windows-only build route make it a less suitable default for a portable custom DSP product.

## 2. Device and audio facts

### 2.1 MCU, clock and memory

The community hardware reference identifies the FM-1 SoC as JieLi AC791N / PI32v2 and documents 512 KiB internal SRAM, with no external SDRAM present on the FM-1 board. The actual free RAM is less than the physical SRAM total because the boot information, interrupt vectors, stacks, application sections, DMA buffers and platform reservations consume part of it.

The CPU clock is not safe to infer from the product or firmware version alone:
- the stock V15 boot area was measured handing the application 360 MHz;
- the stock V16 boot area was measured handing it 320 MHz;
- current m-bootloader 2.3 was measured handing it 360 MHz;
- JieLi's SDK tables state a maximum of 320 MHz, while community firmware has measured 360 MHz on hardware.

The user has previously reported FM-1 firmware V16. That makes a 320 MHz entry clock a material possibility, but it is not a verified reading from the user's unit. A firmware must read/normalize or explicitly validate the clock at startup; it must not silently budget against 360 MHz. The community `fm1-base` startup path restores its chosen 360 MHz clock. Do not select 396 MHz overclocking for the first FM Tune target.

The chip has a hardware single-precision FPU. M-VAVE's published FM1 Open build explicitly compiles with `-target pi32v2 -mcpu=r3 -mfprev1` and `-O2`. Some older project notes describe integer-only paths or say “no FPU”; do not generalize those notes to every toolchain/build. The exact target flags and emitted assembly are the evidence that matters.

### 2.2 Audio engine and DMA

The established FM-1 audio path is ALNK0 (I2S-style serial audio link) with double-buffered DMA. Each half contains interleaved stereo frames. The common open firmware contract is signed Q23 in two 32-bit words per frame, L then R; clip before writing. It is not generic float PCM, and the board driver does not convert or resample for the application.

Block sizes differ by firmware base:
- Felucca since 1.0: 128 frames, approximately 2.90 ms at the measured 44.1176 kHz hardware rate.
- M-VAVE FM1 Open: 128 frames.
- fm1-base template and Dinghy: 256 frames, approximately 5.80 ms.

At the nominal 44.1 kHz label, these are often described as 2.9 ms and 5.8 ms. The hardware audio clock has been measured at approximately 44,117.647 Hz (24 MHz / 544), about +400 ppm relative to 44,100 Hz. USB packet cadence follows the crystal, not a fictional exact 44,100 Hz clock. The DSP's sample-rate-dependent coefficients and pitch calculations must use the actual supported rate or a carefully specified rational rate model; the USB transport must handle the asynchronous clock correctly.

The audio half is a hard deadline. The interrupt fills the half the DMA has just released while the other half plays. Late writes can overlap DMA reads and create mixed old/new audio. A free-half transition check detects some late refills but cannot prove that no underrun occurred; pending events can coalesce. Add independent elapsed-time and late/overrun counters.

### 2.3 Input is the main hardware constraint

The FM-1 board does not expose a documented analogue microphone/line input. M-VAVE's FM1 Open board header explicitly states that RX supplies the ALNK interrupt clock and that the FM-1 has no connected analogue input. The 3.5 mm TRS jack is MIDI IN, not an audio input.

There are three materially different ingress options:

1. **USB Audio Class from an external host — preferred for low-latency evaluation.**  
   `fm1-base` documents both directions: the host can play audio into the FM-1 and the FM-1 can return its processed master audio to the host. Its optional USB audio channels are 44.1 kHz. M-VAVE FM1 Open exposes `fm1_usb_audio_read()` for host-to-FM-1 playback and `fm1_usb_audio_write()` for FM-1-to-host capture. These calls copy bounded PCM blocks and do not retain caller buffers, wait or allocate. A phone/DAW/app must act as the USB host and send the microphone stream to the FM-1; the FM-1 cannot obtain a microphone signal merely by enabling its own firmware.
2. **Bluetooth A2DP sink — available in M-VAVE's SDK.**  
   FM1 Open exposes Bluetooth audio input as 16-bit PCM blocks for the app to mix, alongside BLE MIDI. This is a useful compatibility/reference path, but no verified end-to-end live-vocal latency or jitter measurement was found. Do not select it as the primary pitch-correction input until measured. The community `fm1-base` own Bluetooth stack provides A2DP source (FM-1 to headphones), not A2DP sink; it is not interchangeable with the M-VAVE SDK direction.
3. **External USB microphone plugged into the FM-1 — not established.**  
   `fm1-base` has optional USB host support for USB-MIDI devices, but that is not proof of USB Audio Class host support or bus power for a microphone. No evidence in the inspected sources establishes a supported USB Audio host stack on the FM-1.

Consequently, a standalone FM-1 with no external host or audio transport cannot perform live microphone pitch correction from an internal analogue input. The product architecture must explicitly choose the host-to-device USB audio path (or separately validate the M-VAVE A2DP sink path).

## 3. Platform and project comparison

| Project | What source establishes | Relevance to FM Tune | Limitation / caution |
|---|---|---|---|
| `felucca-bsp` | Shared chip/board layer: clocks, interrupts, timers, flash, USB, UART, audio, panel | Useful low-level hardware boundary | BSP only; application architecture and audio product logic remain ours |
| `fm1-base` | MPL-2.0 platform above BSP; host simulator, browser emulator, installer; USB MIDI, USB audio in/out, display/panel, optional BLE/Wi-Fi and second core | Best candidate integration layer for a new custom portable-DSP firmware | Beta; `plat.h`/config evolving; optional features consume material RAM/flash; target build still required |
| Dinghy | Minimal working FM-1/SMK-37 firmware; audio ISR, USB-MIDI, USB audio output to host, controls/display/settings/recovery | Excellent minimal hardware/interrupt reference | GPL-3.0-only; 256-frame block; documented USB audio direction is FM-1-to-host, not the host-to-FM-1 ingress required for the preferred FM Tune path |
| Felucca / SLOOP family | Mature bare-metal ALNK0/DMA and input scanning; many working firmware derivatives | Performance, interrupt and recovery reference | Felucca is legacy / not actively maintained; GPL-3.0-only; do not fork it as the default base |
| Optimist | Modular fm1-base firmware, build-time resource budgets, CPU guard, sample-streaming patterns, diagnostics | Strong reference for memory admission, worst-block protection and optional-feature shedding | GPL-3.0-only; its cost model partly derives from emulator estimates and is not an FM Tune target WCET measurement |
| M-VAVE FM1 Open | Official application source plus proprietary binary engine SDK; JieLi RTOS, 128-frame Q23 audio, USB audio in/out, Bluetooth A2DP sink + BLE MIDI | Best reference for the official SDK audio and task-context APIs | GPLv3 + SDK linking exception; proprietary binary engine; Windows x64 build route; engine cannot simply be removed from its SDK profile |
| h1 | MIT portable C core; same core used on FM-1, host and browser simulator; display snapshots and diagnostics | Useful architecture pattern for code parity and testability | Not a direct audio-ingress solution; inspect current branch before reuse |
| FMEL-1 / FM Lab / other community firmwares | Real-world custom instruments show the FM-1 can host varied firmware architectures | Useful proof of ecosystem activity and UI/engine patterns | A Reddit announcement or browser demo alone is not target validation; verify repository source and hardware test evidence per claim |

### 3.1 Recommended candidate: fm1-base + felucca-bsp

Why:
- It separates the portable application from the board layer.
- The same app can be built for device, host simulator and browser emulator.
- It provides the USB Audio host-playback ingress and capture egress needed for a host-assisted vocal processor.
- It provides USB-MIDI, screen/panel and optional BLE MIDI.
- It supports a 1 kHz app tick and separate UI frame callback; the audio render remains isolated in the audio interrupt.
- It permits an application licence independent of the platform (subject to each imported source's own licence).
- Its build checks prohibit `double`, direct hardware access outside the platform/BSP and calls into chip ROM.

Use a minimal configuration first: USB audio in/out, USB-MIDI and panel/display only. Do not enable Wi-Fi, Bluetooth audio, sample streaming or second-core features until measured need and RAM/flash budget justify them. If BLE MIDI is required, choose one stack deliberately and account for its resource cost.

### 3.2 FM1 Open as a reference, not the default base

The official SDK is valuable because its public headers define explicit execution contexts:
- `fm1_engine_render()` is called only from the I2S/DMA audio interrupt, once per 128-frame block.
- USB and Bluetooth PCM read calls are audio-ISR-only, bounded copies.
- MIDI output, Bluetooth configuration, panel reads, screen transfers and flash access belong to the control task.
- Flash operations are prohibited in audio/timer/MIDI callbacks.
- Audio code and every callee must be safe from flash programming; the SDK marks audio code into a volatile RAM-code section.
- Audio timing diagnostics expose block count, short intervals, overruns and peak timer ticks.

This is a useful contract to compare against, even if the project does not adopt the proprietary engine library. The FM1 Open linker layout reserves internal RAM and cache RAM, and its SDK requires matching binary engine, SDK ABI, toolchain and block format. Do not mix its headers, library or boot assets into FM Tune without a separate licence and ABI review.

## 4. Scheduling and real-time integration

### 4.1 Bare-metal fm1-base / Felucca-family shape

The common shape is:
- ALNK0 audio interrupt: render one DMA half;
- TIMER5 at up to 10 kHz: key matrix scan, USB polling and millisecond clock;
- main/control loop: UI, settings, storage and slower tasks.

The input scan timer has higher priority than audio on documented configurations so keys and encoders continue scanning even when audio is busy. At 10 kHz the scan work is estimated around 7.5% of core 0. Slowing it reduces load but increases key/encoder/LED latency. The FM-1's physical surface is 27 note keys, 14 buttons, 7 encoders and a MASTER pot.

Do not run YIN analysis, screen drawing, MIDI serialization, storage or USB control work inside the audio ISR. The current WebPlayer runs a complete 2048-sample YIN analysis synchronously inside AudioWorklet `process()`; that design must not be copied literally into the MCU audio interrupt.

Recommended first target topology:
- audio ISR owns live DSP state and performs only bounded per-sample processing and DMA output;
- input audio is copied from the USB playback ring into a fixed input block without waiting;
- a lower-priority analysis worker consumes an immutable analysis window or a copied snapshot and publishes a pitch result;
- control task validates/coalesces parameter changes and publishes a complete snapshot for adoption at an audio block boundary;
- display reads compact telemetry snapshots;
- MIDI/control events are bounded and cannot block the audio path.

The analysis worker may run incrementally from the main loop, or on a second core only after single-core correctness and target stability are proven. The second core is not a free performance multiplier: some FM-1 units have shared-RAM misread issues, job handoff/timeout handling is required, and the firmware must fall back to one core without losing sound.

### 4.2 RAM-resident hot code and flash contention

The FM-1 executes code from flash through an instruction cache. Community target measurements found that flash/XIP code layout can make peak audio render time erratic even when average CPU load appears acceptable. A DUB-1 A/B test moved a roughly 55 KiB hot path into a 64 KiB SRAM region and measured lower peaks and no dropouts in the reported scenarios. M-VAVE FM1 Open also marks its audio functions and callees as required SRAM code.

For FM Tune, the eventual target linker map must prove that the audio callback, all transitively called DSP functions and required lookup tables are placed in the intended fast/RAM sections. Merely marking the top-level callback is insufficient if a callee remains in flash. This is a linker/disassembly check, not a browser benchmark.

### 4.3 Timing instrumentation

Use TIMER4, sourced from the 24 MHz reference crystal, as the primary elapsed-time measurement. It runs independently of CPU clock and does not require enabling the core cycle counter. For each block, record:
- total ISR time and peak over a rolling window;
- per-stage maxima: input copy, dynamics, pitch shift, EQ, output mix/clip;
- analysis-worker execution time and backlog;
- DMA late/overrun count and free-half transition anomalies;
- input ring underrun/overrun and USB stream restart counts;
- build identity, clock, sample rate and block size.

Measure with the busiest screen active and with USB/MIDI traffic, not only in a quiet bench test. Keep peak and percentile values, not just average load. Do not rely on the core stall counters until their enable/safety behaviour is confirmed on the exact build.

## 5. FM Tune source gaps found against the target contract

### P0 — no FM-1 target integration exists yet

The repository's firmware README explicitly says there is currently no vendor FM-1 target, hardware HAL or flashable image. The current CI builds native C tests and WebAssembly; it does not compile the firmware adapter with the PI32v2 toolchain, link a device image, inspect a target linker map or validate SRAM placement.

Therefore the existing passing host/WASM tests prove portable logic on those targets only. They do not prove FM-1 target compatibility, RAM fit, audio deadline fit or hardware behaviour.

### P0 — pitch detector is browser-only

The repository's firmware README and feature-parity matrix state that the F0 estimator remains browser-only. The portable C runtime contains pitch guard, quantization, pitch-ratio slew and pitch shifting, but no portable YIN/F0 detector. This is a direct firmware-first feature gap: the firmware cannot independently determine the incoming vocal fundamental until a target-suitable detector is implemented and tested.

The YIN detector should be extracted into portable C with deterministic fixtures, bounded analysis work and a separate scheduling contract. It should not be inserted as a full-window blocking loop into the audio ISR.

### P1 — sequence timing currently uses `double`

`dsp-core/src/fm1_sequence.c::fm1_sequence_step_samples` uses `double` arithmetic and division. The documented `fm1-base` build policy rejects `double` in application code. If this function is used in the audio interrupt, it can also introduce avoidable expensive software-double work into the block path. Precompute step duration when the sequence or sample rate changes, or replace the calculation with a validated integer/fixed-point representation. Preserve exact rounding, BPM/swing boundaries and C/WASM parity with test vectors.

### P1 — coefficient configuration is still called every WebAudio block

The current worklet configures dynamics and EQ on every `process()` call. The portable C implementations recalculate exponential/power/trigonometric coefficients on each configure call. A firmware adapter should detect parameter/sample-rate changes and prepare a complete coefficient snapshot outside the audio hot path, then adopt it atomically at a block boundary.

### P1 — current DSP hot path has expensive math

Source inspection found `log10f()` and `powf()` in per-sample compressor processing, `sinf()` in active pitch-shifter processing, and four cascaded biquads per sample. These may or may not fit the FM-1 at the required block size. The hardware has a single-precision FPU, but transcendental library functions still need target profiling. Do not assume host timings or average CPU estimates transfer to PI32v2.

### P1 — target sample-rate contract is not yet explicit

The DSP APIs accept a broad sample-rate range, while the FM-1 hardware audio path is a fixed 44.1-family clock with a measured physical rate around 44,117.647 Hz in the inspected BSP. The firmware adapter must select and document its actual rate model, including USB clock drift/packet pacing. A nominal 44,100 constant is not sufficient for indefinite asynchronous stream alignment.

### P2 — target memory/linker budget is absent

The existing 16 KiB pitch-shifter delay line is persistent state. The browser analysis and feedback typed arrays are not firmware memory and must not be charged to the MCU. Before selecting a target buffer plan, obtain:
- target `sizeof(Fm1FirmwareRuntime)` and nested state sizes;
- linker `.data` / `.bss` / RAM-code / DMA section sizes;
- stack watermark for audio, control and system tasks;
- SDK/RTOS, USB ring, display and reserved memory;
- actual free SRAM after the chosen platform features are linked.

Do not assume the nominal 512 KiB SRAM is all application-available RAM.

## 6. Build and licence implications

- Current FM Tune `Makefile` provides native C tests and Emscripten/WASM builds only. No PI32v2 target build is present.
- The official FM1 Open build uses a Windows x64 PowerShell flow and a matched SDK/toolchain/native binary set. Its application is GPLv3 with an SDK linking exception; the proprietary engine binary has separate FM-1-only terms.
- `fm1-base` is MPL-2.0 and its app can use another licence, but imported code retains its own licence. The platform is beta and its API may change.
- Dinghy and Optimist are GPL-3.0-only. They are valuable references, but copying code from them may impose licence obligations. This audit copies no source code and makes no licence change.
- The user has no desktop computer. The future target build should therefore be run through a reproducible repository CI/cloud build once the chosen base and toolchain are approved; the user should not be asked to install a desktop toolchain just to establish basic build evidence.

## 7. Reddit and community evidence — how it was weighted

Recent r/MVaveFM1 posts show a substantial and active firmware ecosystem: FMEL-1, FM Lab, h1, FM1 Open, multitrack grooveboxes, USB-audio companion devices and other custom builds. These posts are useful discovery leads, not proof of target performance.

One community discussion specifically recommends the PI32v2 FPU compiler flags `-mcpu=r3 -mfprev1` and discusses 64-bit arithmetic pitfalls. The official FM1 Open build script independently confirms those target flags, so the flags are source-backed; the Reddit advice itself is not treated as an authoritative benchmark.

A recent Reddit CPU-overload report describes a firmware distorting after adding only two tracks. That is consistent with the broader source-level evidence that the FM-1 has limited peak headroom and that specific expensive blocks, XIP contention and concurrent work can cause dropouts. It is anecdotal and does not quantify FM Tune's available budget.

A Reddit firmware announcement can also be explicitly unvalidated: Ravel's author stated that the browser emulator ran the same C code but that the firmware had not yet run on a physical FM-1. This is why simulator parity must not be labelled hardware-tested.

## 8. Proposed target acceptance gates

| Gate | Required evidence | Exit condition |
|---|---|---|
| T0 — exact target facts | board/flash revision, bootloader, measured CPU clock, audio clock, SDK/toolchain/ABI, linker map | hardware fact sheet complete; no unsupported assumptions |
| T1 — target build | PI32v2 compile/link, warnings-as-errors, no forbidden double/soft helpers, map and section checks | firmware adapter compiles and link map is inspectable |
| T2 — audio bring-up | Q23 loopback, USB audio input/output, DMA ownership, sample-rate measurement, ring telemetry | stable audio I/O with no DSP enabled |
| T3 — portable DSP parity | same canonical C fixtures on host and target; numeric tolerances and boundary cases | pitch ratio, dynamics, EQ and detector parity within declared limits |
| T4 — detector scheduling | bounded YIN/incremental analysis, backlog and maximum execution time | detector never blocks audio deadline; defined pitch latency |
| T5 — worst-case realtime | TIMER4 stage timing at 128-frame blocks, full processing, USB/MIDI, display, control bursts | peak load below a documented ceiling with margin and zero unexplained late blocks |
| T6 — stability | 60-minute minimum soak per worst-case profile, build stamp, underrun counters, clock/temperature/power notes | no unaccounted dropouts, memory corruption or worker fallback failure |
| T7 — recovery | verified backup, update path, rescue and rollback on exact device revision | owner-approved recovery checklist; no flash until explicit authorization |

## 9. Recommended next actions

1. Keep `fm1-base + felucca-bsp` as the leading platform candidate, pending owner approval; use FM1 Open as a source of API/RTOS/audio-ingress reference.
2. Produce a small **target-only bring-up branch or isolated proof build** that does not alter the portable DSP: read clock/timer, initialize audio DMA, fill silence, expose controls and USB audio loopback, and report a linker map.
3. Before any target integration, remove the `double` dependency from the sequence timing path or precompute it outside audio processing, with parity tests.
4. Port the F0 detector to portable C as a separately tested component and define its incremental/bounded execution contract.
5. Profile the existing DSP on the actual FM-1 with TIMER4 before attempting approximations or algorithm substitutions.

These are proposed next steps only. No new branch, target build, firmware image, product code change, merge, flash, bootloader change or licence change was performed as part of this audit.
