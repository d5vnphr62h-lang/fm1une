# FM Tune / FM1UNE — isolated FM-1 target bring-up proof

Date: 27 December 2026  
Parent architecture PR: #24 — `architecture/firmware-first-feature-parity-2026-12-20`  
Status: **Proposal / documentation-only execution plan**  
Baseline PR HEAD inspected: `c523773a9357ea28e00687c84713aef727dec02b`

## 1. Purpose and isolation

Prove that a minimal, independently buildable FM-1 application can initialize the target platform, drive the physical audio DMA safely, expose USB audio in/out, and report timing and memory evidence **before** any FM Tune DSP is integrated.

This is a platform bring-up proof, not an FM Tune firmware candidate and not a DSP performance claim. It must remain isolated from the portable FM Tune runtime and WebPlayer. The bring-up application must not import or link `dsp-core/`, `Fm1FirmwareRuntime`, WebPlayer code, presets, or project-specific pitch logic.

Leading platform candidate for evaluation: `tidelands/fm1-base` + its `hugelton/felucca-bsp` submodule. This is not a final platform selection. The source baseline inspected on 27 December 2026 is `fm1-base` commit `ef33f45cd9ed0b999e897378cb549922cf6f0176` (MPL-2.0) with BSP submodule commit `5e54988edf17cb2c189de1c1abbfcbbc92541824`. These are audit pins, not an instruction to build from a moving `main` branch; verify the checkout, submodule and all transitive dependencies before execution. The `fm1-base` README states that its platform API is beta and may change before 1.0. Do not copy code from GPL/proprietary projects into this proof.

## 2. Scope boundaries

### Included
- Reproducible PI32v2 toolchain discovery and version/hash recording.
- Minimal platform configuration for audio, USB Audio, USB-MIDI (enumeration only initially), panel/display and timer diagnostics.
- Compile and link a minimal target application.
- Linker map, section sizes, stack watermark and free-RAM evidence where the platform exposes it.
- Read-only SoC/clock identification and runtime clock report.
- ALNK0/DMA silence test followed by a generated low-level test tone.
- USB Audio host-playback-to-FM-1 and FM-1-recording-to-host loopback, with bounded buffers and counters. Note: `fm1-base` names these from the device interface perspective: `usb_audio_out` is the computer-playback stream received/mixed by the FM-1; `usb_audio_in` is the FM-1 capture stream recorded by the computer. Do not reverse these based on the words input/output alone.
- TIMER4-based per-block timing, late/overrun counters and worst-case observations.
- Physical key/encoder/display smoke test only after safe audio bring-up.

### Explicitly excluded
- FM Tune DSP, pitch detector, pitch shifter, EQ, dynamics, correction algorithms or WebPlayer parity work.
- Bluetooth audio or BLE-MIDI implementation in this first proof.
- Second-core dependency or overclocking.
- Firmware flashing to the user's FM-1, bootloader replacement, recovery testing that writes flash, or any change to stock firmware.
- Merging, release, licence changes, or edits to product implementation repositories.

## 3. Proof stages and gates

### B0 — Source/toolchain lock
Deliver:
- Exact upstream repository URLs and immutable commit SHAs for `fm1-base`, `felucca-bsp`, submodules and toolchain.
- Licence inventory for every included component and build dependency.
- Compiler, assembler, linker and SDK versions; download source and SHA-256 for each toolchain archive.
- Exact build command, environment variables, configuration and reproducible build instructions.
- Board/SoC identity assumptions and known hardware revision uncertainty.

Pass only if every dependency is pinned and its licence/use is acceptable. No product source is copied at this stage.

### B1 — Compile/link proof (no hardware execution)
Deliver:
- Successful PI32v2 compile and link of the minimal application.
- ELF, map file, section report and disassembly artifact.
- Undefined symbol report and helper-call audit, especially 64-bit division helpers such as `__divdi3`.
- RAM accounting separating .data, .bss, code copied to RAM, DMA buffers, stacks, platform/RTOS reservations and remaining headroom.
- Build log and exact commit identity.

Pass only if the target image links cleanly, all memory sections are accounted for, and no unsupported runtime helper or unresolved symbol remains. A successful object compile alone is not a pass.

### B2 — Boot and clock observability
On a controlled test device only after separate authorization:
- Start the minimal image using an already approved, reversible development procedure.
- Report SoC/board identifier, core clock and audio clock using the platform's supported read-only APIs.
- Report boot reason and platform initialization status.
- Confirm watchdog and failure behaviour; no bootloader modification.

Pass only if the observed clock is measured rather than assumed, the image starts reliably, and the recovery route is documented. This plan itself does not authorize flashing.

### B3 — Audio DMA silence and tone
- Initialize ALNK0 and the platform DMA path using the platform API.
- Output digital silence first; count callbacks, block sequence, buffer ownership transitions, underruns and late refills.
- Output a deterministic generated tone after silence stability is established.
- Verify left/right channel order, clipping, expected frequency and stable amplitude using an external capture/measurement path.
- Record actual sample clock and frame count; do not label 44,117.647 Hz as exact 44,100 Hz.
- Keep audio callback allocation-free, lock-free and free of logging, UI, filesystem and USB control work.

Pass only if callback cadence is stable, no late/overrun counter increments occur in the defined run, and the captured tone matches the expected rate within instrument tolerance. A tone heard by a person alone is insufficient evidence.

### B4 — USB Audio ingress/egress
- Verify descriptors and negotiated format/rate/channel configuration.
- Prove the computer's playback stream reaches the FM-1 through the platform's USB audio output/playback path (`usb_audio_out` in `fm1-base` configuration terminology).
- Prove the FM-1's capture stream is recorded by the computer through the platform's USB audio input/recording path (`usb_audio_in` in `fm1-base` configuration terminology).
- Confirm the exact API callback/buffer ownership for both directions from the pinned source; the README's stream names are not substitutes for source inspection.
- Record packet/block counters, sequence discontinuities, ring occupancy, minimum/maximum occupancy, drops, underruns and reconnect behaviour.
- Use bounded preallocated buffers; no allocation or blocking inside the audio callback.
- Test host disconnect/reconnect and host sleep/resume where supported.

Pass only if both directions work on the selected host and the measured packet/ring behaviour remains within the documented bounds. USB enumeration alone is not a pass. iPhone host compatibility is a separate hardware/OS test and must not be inferred from a desktop host test.

### B5 — Worst-case timing and memory evidence
- Use a free-running hardware timer (TIMER4 if supported by the selected platform) to time the audio block and each bring-up stage.
- Record min/mean/p95/p99/max block execution time, deadline, margin, late refills and underruns.
- Run a defined stress matrix: USB ingress+egress, display refresh, key/encoder scan and MIDI enumeration/service concurrently.
- Capture stack watermark, static section sizes, DMA footprint and available heap/arena if present.
- Repeat after warm-up and under sustained operation; report sample count and duration.
- Keep core 1 disabled for the baseline. A second-core experiment, if ever needed, must be a separate later proof with deterministic single-core fallback.

Pass only if worst observed execution time remains below the actual DMA half-buffer deadline with a declared safety margin, no underrun/late-refill occurs, and memory headroom is quantified. Average CPU load is not an acceptance criterion.

### B6 — Panel/display smoke test
Only after B3–B5 pass:
- Verify all 27 physical key events, every encoder/button event and display initialization.
- Log raw input IDs and normalized semantic events; do not assign musical functions in this platform proof.
- Render a static diagnostic screen with clock, audio rate, callback count, peak block time, underruns and USB state.
- Measure display transfer duration and ensure it does not block audio.

Pass only if the observed physical event inventory matches the board mapping and display work remains outside the audio deadline.

## 4. Initial quantitative reference values

These are planning references from the platform audit, not values to hard-code before runtime measurement:

| Item | Reference | Required proof |
|---|---:|---|
| Internal SRAM | 512 KiB physical | Actual free/usable RAM from linker map and platform reservations |
| Audio clock | approximately 44,117.647 Hz | Read/measure exact runtime clock or supported rational model |
| 128-frame stereo half-buffer | approximately 2.90 ms | Actual callback cadence and deadline |
| 256-frame stereo half-buffer | approximately 5.80 ms | Only if selected platform uses 256 frames |
| CPU clock | may be 320 or 360 MHz depending on boot path | Read-only runtime measurement |
| USB audio | 44.1 kHz profile documented by candidate platform | Confirm descriptors and negotiated host stream |

Do not treat these planning references as a target configuration or evidence of hardware operation.

## 5. Evidence package

Each stage must produce:
1. Exact source commit(s) and toolchain hashes.
2. Build configuration and complete command line.
3. Build logs and exit status.
4. ELF/map/section/disassembly outputs where relevant.
5. Machine-readable timing/counter CSV or JSON with units and sample count.
6. Hardware identity, host OS/device and connection topology for every physical test.
7. Explicit result classification: `SOURCE-INSPECTED`, `HOST-BUILT`, `TARGET-BUILT`, `HARDWARE-TESTED`, `FAILED`, or `NOT-RUN`.
8. Known limitations and raw evidence links.

No stage may inherit a pass from another stage. In particular, host simulator success does not imply target build success; target build success does not imply hardware boot; hardware audio output does not imply USB input; USB loopback does not imply FM Tune DSP real-time feasibility.

## 6. Stop conditions

Stop and report, without trying speculative workarounds, if:
- exact toolchain or SDK provenance cannot be pinned;
- the selected platform requires an incompatible licence or proprietary component;
- target linker output reveals unresolved helper calls, unexplained RAM sections or insufficient headroom;
- audio callback ownership or DMA half-buffer semantics are unclear;
- USB Audio direction/format cannot be established from source and descriptors;
- the hardware recovery route is unknown before any write/flash action;
- physical validation would require an unapproved flash, bootloader or firmware change.

## 7. Relationship to FM Tune implementation

Only after this proof has a documented B0–B5 result should a separate integration design map the portable FM Tune runtime onto the verified platform. That later design must independently establish:
- exact target `sizeof(Fm1FirmwareRuntime)` and all nested state;
- actual target sample-rate and block-size contract;
- pitch-analysis placement outside the hard audio callback or a proven bounded schedule;
- per-block WCET for each DSP stage and the complete chain;
- parameter/event ownership and audio/control concurrency;
- target/host numerical parity and deterministic fixtures.

A successful bring-up proves the platform path, not the FM Tune DSP. No DSP integration or product-code modification is authorized by this document.

## 8. Source baseline identified (B0 partial; not a build approval)

- Candidate repository: [tidelands/fm1-base](https://github.com/tidelands/fm1-base), commit [`ef33f45cd9ed0b999e897378cb549922cf6f0176`](https://github.com/tidelands/fm1-base/commit/ef33f45cd9ed0b999e897378cb549922cf6f0176), repository licence MPL-2.0.
- BSP submodule: [hugelton/felucca-bsp](https://github.com/hugelton/felucca-bsp), pinned gitlink [`5e54988edf17cb2c189de1c1abbfcbbc92541824`](https://github.com/hugelton/felucca-bsp/commit/5e54988edf17cb2c189de1c1abbfcbbc92541824).
- `fm1-base` README confirms the project is beta; it documents a pinned toolchain path through `tools/setup_toolchain.sh` and `tools/toolchain.lock`, as well as a faster unpinned fetch path. The proof must use the pinned path and inspect the lock file before any build.
- `fm1-base` README terminology: `usb_audio_out` is host-computer playback into FM-1; `usb_audio_in` is FM-1 audio recorded by the host. This distinction is explicitly recorded in B4 above.
- Exact SDK payload files, toolchain lock contents, compiler versions and hashes, build config, RAM/section layout, and complete transitive licence inventory remain to be extracted from the pinned source checkout. B0 is therefore **PARTIAL**, not passed.

## 9. Current status

- B0: PARTIAL — candidate commits identified; full dependency/toolchain/licence lock not yet completed.
- B1: NOT RUN.
- B2–B6: NOT RUN.
- Platform: `fm1-base` + `felucca-bsp` is the leading candidate only; not selected.
- Target hardware validation: NOT RUN.
- Flash authorization: NOT GRANTED.
