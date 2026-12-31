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

## 8. B0/B1 source and upstream CI evidence (27 December 2026)

### 8.1 Pinned dependency and toolchain review

The candidate source baseline was inspected directly:

- `tidelands/fm1-base`: `ef33f45cd9ed0b999e897378cb549922cf6f0176`, MPL-2.0.
- `hugelton/felucca-bsp` submodule gitlink: `5e54988edf17cb2c189de1c1abbfcbbc92541824`, declared MPL-2.0 by fm1-base's licensing inventory.
- JieLi toolchain lock entry: clang 4.0.1 for PI32v2, release `20260730.1`, SHA-256 `a1545cddbc451a06bac43eb5cd96d831470c42a97c5c0b1f98879a20fc7647bd`. The lock comments explicitly say the upstream archive is not signed; the hash is the maintainer's recorded fetched artifact.
- AC79 SDK: tag `AC79NN_SDK_V1.2.1_2023-12-13`, commit `d179b4484759423312073f5fbb232501aa491047`. The setup script sparse-checks out only `uboot.boot`, `cfg_tool.bin` and `eq_cfg_hw.bin`; the build script verifies these against its own SDK hash declarations.
- Python build tooling: Python `>=3.11`, Pillow `13.0.0`; `uv.lock` pins package artifacts by hashes. The lock also includes optional groups for device MIDI tools, extras and workflow audit; these are not all needed for the minimal target build.
- The device build on Linux x86-64 uses the pinned JieLi toolchain directly. The pinned distroless container is for non-x86/macOS toolchain execution, not required by the Linux x86-64 CI runner.
- Node, Zig and fm1-reader are required for browser/emulator and related tests, not for the minimal device package build. They remain part of the repository's wider pinned build/test supply chain.

The repository's licensing inventory identifies the main platform and BSP as MPL-2.0, with selected third-party components retaining Apache-2.0, BSD-2-Clause, SIL OFL and other declared licences. Optional Ableton Link is GPL-3.0-only and is excluded unless explicitly enabled. JieLi Bluetooth/Wi-Fi binary libraries are only included by corresponding optional configurations; the upstream CI template build explicitly uses `--no-ble`. The default minimal bring-up must keep Link, Bluetooth, Wi-Fi, and all optional GPL/proprietary integrations disabled. Before adopting or redistributing any actual firmware package, re-audit the exact files selected by its configuration and generated package manifest; repository-level MPL-2.0 alone is not a complete firmware SBOM.

### 8.2 Upstream target-build evidence

The exact `fm1-base` baseline commit `ef33f45cd9ed0b999e897378cb549922cf6f0176` has a successful upstream GitHub Actions run:

- Workflow: `host tests`
- Run: `52141722105`
- Job: `161232010749`
- Commit: `ef33f45cd9ed0b999e897378cb549922cf6f0176`
- Result: success, 27 December 2026.
- Step 6: pinned JieLi toolchain and SDK setup completed successfully.
- Step 7: `tools/build.py template --no-ble` completed successfully. This is the actual PI32v2 device package build step, not merely a native host compile.
- Step 9: host tests completed successfully.

This upgrades the platform baseline from “target build not demonstrated” to **TARGET-BUILT (upstream template only)**. It does not prove that FM Tune's application compiles, that a separate isolated bring-up application exists, that the target image boots, or that audio/USB/peripheral behaviour works on hardware. The CI job summary does not provide the detailed linker map, section report, disassembly or stack watermark as retained evidence in this audit. No claim is made about those metrics.

### 8.3 B0/B1 status correction

- B0: **PARTIAL / candidate baseline pinned**. Toolchain and SDK identities/hashes and major licence boundaries have been inspected. A complete generated firmware SBOM and package-specific licence report remain outstanding.
- B1: **PARTIAL / upstream template target build proven**. The pinned upstream CI successfully builds a PI32v2 template package. The isolated bring-up app and its map/section/helper-call evidence have not been built or captured.
- B2–B6: NOT RUN; no physical hardware test or firmware flash was performed.

## 9. Source baseline identified (B0 partial; not a build approval)

- Candidate repository: [tidelands/fm1-base](https://github.com/tidelands/fm1-base), commit [`ef33f45cd9ed0b999e897378cb549922cf6f0176`](https://github.com/tidelands/fm1-base/commit/ef33f45cd9ed0b999e897378cb549922cf6f0176), repository licence MPL-2.0.
- BSP submodule: [hugelton/felucca-bsp](https://github.com/hugelton/felucca-bsp), pinned gitlink [`5e54988edf17cb2c189de1c1abbfcbbc92541824`](https://github.com/hugelton/felucca-bsp/commit/5e54988edf17cb2c189de1c1abbfcbbc92541824).
- `fm1-base` README confirms the project is beta; it documents a pinned toolchain path through `tools/setup_toolchain.sh` and `tools/toolchain.lock`, as well as a faster unpinned fetch path. The proof must use the pinned path and inspect the lock file before any build.
- `fm1-base` README terminology: `usb_audio_out` is host-computer playback into FM-1; `usb_audio_in` is FM-1 audio recorded by the host. This distinction is explicitly recorded in B4 above.
- The lock file and toolchain/SDK identifiers have been inspected, but the SDK payload SHA-256 declarations in the build script, complete generated package manifest/SBOM, and exact target RAM/section report still need a package-specific extraction. B0 is therefore **PARTIAL**, not passed.

## 10. Current status

- B0: PARTIAL — candidate commits and major toolchain/SDK/licence boundaries inspected; package-specific SBOM remains outstanding.
- B1: PARTIAL — upstream template PI32v2 target package build passed; isolated bring-up application, map and section evidence NOT RUN.
- B2–B6: NOT RUN.
- Platform: `fm1-base` + `felucca-bsp` is the leading candidate only; not selected.
- Target hardware validation: NOT RUN.
- Flash authorization: NOT GRANTED.


## 11. Upstream linker and memory-budget source inspection (27 December 2026)

A further source-level inspection was completed against the pinned `fm1-base` commit `ef33f45cd9ed0b999e897378cb549922cf6f0176`. This is a review of the upstream template configuration and linker/build machinery; it is not a map report for an FM Tune image.

### 11.1 Default template memory layout

The pinned `template/fm1.toml` does not set `ram_layout`, so it uses the documented default `fixed` layout and `device/app.ld`. That linker script declares these regions:

| Region | Address range | Declared size | Intended use |
|---|---:|---:|---|
| XIP | `0x02000120` onward | `0x9DFBC` linker window | Flash-resident code/constants and load images; app slot is separately bounded |
| RAMTEXT | `0x01C00000–0x01C08000` | 32 KiB | Code copied to SRAM for flash-independent / latency-sensitive execution |
| RAM | `0x01C08000–0x01C20000` | 96 KiB | `.data` and `.bss` |
| POOL | `0x01C20000–0x01C74000` | 336 KiB | Large zero-initialized buffers in `.pool` |
| Stack window | `0x01C74000–0x01C7C000` | 32 KiB | Main and interrupt stacks, separated by 256-byte guard bands |
| NOINIT | `0x01C7C000–0x01C7FD50` | 15,696 B | Reset-persistent records and spare section |
| CACHE | `0x01F28000–0x01F2F000` | 28 KiB | Data-cache ways repurposed as RAM only when configured and the runtime cache-RAM test succeeds |

These are linker-defined address windows, not a measurement of free RAM. They must not be summed naively as independent physical SRAM: CACHE is a cache-way alias/use case, and the platform has reserved areas and stack/boot records. The 512 KiB physical-SRAM figure remains a platform-level reference; usable app RAM must be derived from the exact selected layout and target map.

### 11.2 Stack and build accounting

The build configuration documentation gives defaults of 9,216 bytes for the main stack and 6,400 bytes for the interrupt stack, with 256-byte guard bands. It also documents an optional static stack-depth check (`stack_check = true`): this analyses optimized IR and interrupt/fault nesting against configured bounds. This is stronger than merely reading stack sizes, but it is not a runtime stack watermark and does not prove actual target high-water under every interrupt path.

The build script's `write_sizes()` emits `OUT/sizes.json` with:
- `flash`: linked application image length;
- `ram`: `_bss_end - _data_start` (combined `.data + .bss`);
- `pool`: `_pool_end - _pool_start`;
- `ramtext`: `_rt_end - _rt_start`;
- `app_slot`: allowed application slot size.

That summary does not by itself include all stack reservations, NOINIT, cache-RAM use, DMA ownership, platform/SDK reservations or runtime free-memory evidence. The upstream CI run inspected earlier did not retain `sizes.json`, ELF, map or disassembly as downloadable evidence in the audit. Consequently no actual template byte counts, FM Tune headroom or target free-RAM figure are claimed here.

### 11.3 Architectural consequences for FM Tune

1. The default 336 KiB `.pool` is a distinct linker region, not a generic proof that 336 KiB is free for FM Tune. Platform buffers and objects may already consume it.
2. FM Tune's persistent 16 KiB pitch-shifter delay line cannot be treated as reusable scratch. It must remain live for the runtime lifetime.
3. FM Tune's worklet-only arrays are browser allocations and must not be copied into a firmware RAM estimate. Firmware and WebPlayer require separate budgets.
4. Any future arena must be explicitly placed and bounded within the selected target layout, after accounting for platform/DMA objects, voice/runtime state, stacks and safety margin. No arena is justified by this upstream template map alone.
5. The `packed` layout is an alternative single-SRAM-budget linker arrangement, not a free-memory expansion. It has different constraints and is not selected for this proof.

### 11.4 Evidence status update

- **SOURCE-INSPECTED:** pinned `device/app.ld`, `template/fm1.toml`, `template/app.h`, `tools/build.py` memory-layout documentation and `write_sizes()`.
- **TARGET-BUILT:** upstream template package only, from CI run `52141722105`.
- **NOT AVAILABLE:** exact linked template `sizes.json`, ELF/map/disassembly artifacts, target runtime free-RAM and stack watermark.
- **NOT RUN:** isolated FM Tune bring-up application build and all hardware stages B2–B6.

This inspection narrows the next proof requirement: produce and retain the actual target build outputs for the isolated bring-up app, including `sizes.json`, ELF/map, section and symbol reports, stack-check output, and a documented accounting of DMA/platform reservations. It does not authorize an FM Tune firmware build or any hardware write.


## 12. SDK payload hashes and stack-check mechanics (27 December 2026)

The pinned upstream build script was inspected further.

### 12.1 SDK payload SHA-256 declarations

For AC79 SDK commit `d179b4484759423312073f5fbb232501aa491047`, `tools/build.py` declares these exact payload hashes:

| SDK file | SHA-256 |
|---|---|
| `uboot.boot` | `4e3b4c220dc96641cb5a723f41e68ce41d5261ae9434bb33fbd7f2c59976ded4` |
| `cfg_tool.bin` | `276579954f076886a6a7694f65dc71c034a63a2c204b76749065c0ac7b010d1b` |
| `cfg/eq_cfg_hw.bin` | `41167491bffed4651750719c973d2758adeb9021a5670d02d6a53c85ed80ea7d` |

The build compares each checked-out SDK file with these declarations and warns if a file differs. This is a useful provenance check, but the code path shown is a warning rather than a hard build failure. For a reproducible proof, capture the actual comparison output and treat any mismatch as a stop condition. The three hashes do not constitute a complete SDK SBOM or a hash inventory of every source/library linked into the image.

### 12.2 Stack analysis is static, not a runtime watermark

When `stack_check` is enabled, the build emits optimized LLVM IR per compilation unit, then `tools/stack_depth.py` analyses call paths, indirect-call targets, interrupt nesting and fault-path contribution. It reports a static maximum for the main and interrupt stacks, compares each with its configured size, and applies a documented safety margin. Unbounded recursion, variable-sized stack behaviour or unresolved indirect-call cases can be reported as errors.

This is valuable build-time evidence, but it is not a runtime stack watermark and does not replace target stress testing. The CI job's retained summary did not expose the per-function IR, stack report or final stack margin, so we cannot claim the exact template's static stack result from the run alone.

### 12.3 Link output and evidence retention

The build links the target ELF using the selected linker script, extracts symbol/disassembly/section information for internal checks, writes `sizes.json`, then runs its memory, RAM-code, helper and related validation checks. The upstream workflow step only records that `tools/build.py template --no-ble` completed; it does not upload the ELF, linker map, `sizes.json`, optimized IR or check report as an Actions artifact in the inspected workflow.

Therefore:
- the upstream build is credible **TARGET-BUILT** evidence for its template package;
- it is not inspectable retained memory evidence for this audit;
- the next isolated build must explicitly archive the full build output and logs, not merely report a green exit status.

### 12.4 Updated B0/B1 evidence

- **SOURCE-INSPECTED:** all three SDK payload hash declarations; SDK mismatch handling; static stack-analysis mechanism; target link/check sequence.
- **TARGET-BUILT:** upstream template package only.
- **NOT PROVEN:** that the upstream CI artifact matched every declared SDK hash at runtime, the exact static stack maxima, actual runtime stack watermark, full package SBOM, or available target SRAM.
- **Next gate:** a separately approved isolated build must retain the build directory, `sizes.json`, ELF, section/symbol/disassembly outputs, stack report and complete build log. If the build does not preserve a conventional linker map, generate an equivalent map/report as a controlled build-output option and document that exact command. Do not infer a map file exists merely because the linker succeeded.


## 13. Correction: actual default stack sizes and pool reserve (27 December 2026)

A deeper read of the executable `stacks()` implementation resolves an ambiguity in the build-script configuration comments. The effective defaults are defined by `STACKS = (24320, 7936)`, and `stacks()` uses those values as the defaults for `main_stack` and `irq_stack`. The smaller values 9,216 and 6,400 bytes mentioned in the configuration documentation are examples/configuration guidance, not the effective defaults for this pinned source baseline.

For the default fixed linker layout:
- main stack: **24,320 B**;
- interrupt stack: **7,936 B**;
- guard bands: **2 × 256 B**;
- total stack window: **32,768 B (32 KiB)**.

The values exactly fill the linker script's 32 KiB stack window. Non-default stack sizes are accepted only with `ram_layout = "packed"` (and are not permitted with the JieLi Wi-Fi layout). The prior section's statement that 9,216 B and 6,400 B are defaults is superseded by this correction.

The memory-check code also establishes an 8,192-byte default pool headroom requirement for non-Wi-Fi fixed/packed builds unless `pool_spare` or the explicit build environment override changes it. This is a minimum retained margin, not free RAM available to the application. The fixed layout's 96 KiB RAM region is separately checked for overflow; the default fixed-layout check does not convert unused bytes in that region into extra pool capacity.

This correction is source-inspected from `tools/build.py` at the pinned commit. It does not provide an actual target stack-depth result or runtime watermark.


## 14. USB Audio and DMA buffer source inventory (27 December 2026)

The pinned BSP source `hugelton/felucca-bsp` commit `5e54988edf17cb2c189de1c1abbfcbbc92541824` was inspected at `chip/usb.c`, together with `fm1-base/include/plat.h` and `device/audio_commit.c`. This is a source-derived conditional buffer inventory, not a measured linked image.

### 14.1 USB audio ring storage

For the BSP's ordinary stereo configuration (not multichannel/capture variants):
- USB audio recording/input ring: `UA_N = 512` frames by default, two 16-bit samples per frame = **2,048 B** static ring storage.
- USB playback/output ring: `UO_N = 2048` frames, one packed 32-bit stereo frame = **8,192 B** static ring storage.
- Therefore, when both USB Audio directions are compiled with the default static-ring mode, the two ring arrays account for **10,240 B** before endpoint packet buffers, counters, state and alignment.
- The USB endpoint packet buffers are additional small static arrays; their exact sizes depend on selected endpoint formats/options.
- If `FELUCCA_UAC_MEM` / `usb_audio_mem = "app"` is enabled, the same input/output ring storage is lent from an application-owned block while streaming rather than occupying those static ring arrays. This moves the RAM ownership/location; it does not remove the required 10,240 B of capacity for the stated stereo defaults.

These values are conditional on the cited default macros and do not apply unchanged to 24-bit, multichannel, deep-ring, host-clock or other configurations. The actual bring-up configuration must record the preprocessor feature set and query/report `plat_usb_audio_mem_bytes()` if application-owned USB rings are selected.

### 14.2 Audio DMA commit staging

The pinned `fm1-base/device/audio_commit.c` declares an aligned static `int32_t aside[HALF_WORDS]` buffer for its aside-render/late-commit mode. With the template's `APP_BLOCK = 256` stereo frames, the corresponding half buffer is 512 32-bit words, or **2,048 B**, if that mode is enabled. The source comment explicitly describes this as an SRAM staging buffer separate from the DMA half being committed.

Do not automatically add this buffer to the standard template total: its compilation is feature-dependent. The exact build must establish whether `FM1B_AUDIO_ASIDE` is enabled and whether this buffer is linked.

### 14.3 Ownership and callback constraints

The platform API states that USB audio rings can be lent/reclaimed from the main loop with interrupts disabled, and that reclaimed memory is not safe to free until two subsequent audio blocks have completed. This is an explicit lifetime rule and must be honoured by any future memory allocator or arena.

The API also exposes counters for packet counts, underruns, overruns, missed packets and stalls in both directions. The bring-up proof should record these counters and ring ownership/availability, rather than infer health from USB enumeration or audible playback alone.

### 14.4 Memory-budget consequence

A first-order, conditional duplex-audio storage subtotal for the stated stereo defaults is:
- USB input ring: 2,048 B;
- USB output ring: 8,192 B;
- optional aside audio staging: 2,048 B, only if compiled.

That is **10,240 B** for the two USB rings, or **12,288 B** including the conditional aside staging buffer, before endpoint buffers, I2S/DMA buffers, platform state, FM Tune runtime, stack and alignment. This subtotal is not a full platform RAM footprint and must not be used as a final admission decision.

### 14.5 Evidence status

- **SOURCE-INSPECTED:** pinned BSP USB ring definitions and ownership comments; platform USB Audio API; fm1-base aside staging declaration.
- **NOT ESTABLISHED:** exact feature flags in the retained upstream template package, final linked ring addresses/sizes, whether the aside buffer is linked, full I2S/DMA allocation and total runtime RAM.
- **Next requirement:** build the isolated bring-up app with explicit duplex USB Audio settings, retain ELF/symbol/section outputs, and reconcile every linked audio/USB buffer against the linker regions and memory ownership rules.


## 15. Exact upstream template USB Audio feature defaults and CI artifact availability (27 December 2026)

The pinned upstream build configuration was traced one level further, through `device/unity.c`, the template config and the BSP's actual preprocessor defaults. This resolves the uncertainty recorded in §14.5 about whether the upstream template package includes both USB Audio directions.

### 15.1 Feature selection for the exact upstream CI build

For `fm1-base` commit `ef33f45cd9ed0b999e897378cb549922cf6f0176`:

- `template/fm1.toml` does not override `usb_audio_in`, `usb_audio_out`, `usb_audio_mem`, multichannel, deep-ring or alternate-format settings.
- `device/unity.c` supplies the platform defaults: `FM1B_UAC = 1` (unless overridden), `FM1B_UAC_OUT = 1`, `FM1B_UAC_CH = 2`, `FM1B_UAC_24 = 0`, `FM1B_UAC_OUT_FEEDBACK = 0`, `FM1B_UAC_OUT_24 = 0`, `FM1B_UAC_MEM = 0`, and `FM1B_UAC_DEEP = 0`.
- The build command `tools/build.py template --no-ble` disables the template's Bluetooth build, but does not disable USB Audio.
- The BSP `chip/usb.c` maps these flags to the ordinary stereo USB Audio paths. Thus the upstream template CI target package is configured with USB Audio recording/capture and host-playback directions both enabled, using static default rings, subject to the source-pinned build and its successful exit status.

This is stronger than merely observing that the platform can optionally compile USB Audio: the exact template configuration and platform defaults show that both directions are enabled for this upstream package build. It remains **TARGET-BUILT (upstream template)** only; no physical stream, negotiated host format or FM Tune application path has been hardware-tested.

### 15.2 Confirmed conditional ring capacities for that configuration

The pinned BSP source selects the ordinary stereo defaults:

- Input/recording ring: `UA_N = 512` frames × 2 × 16-bit samples = **2,048 B**.
- Output/playback ring: `UO_N = 2048` frames × packed 32-bit stereo frame = **8,192 B**.
- Static ring subtotal: **10,240 B**.
- `FM1B_UAC_MEM = 0`: the rings are statically allocated by the BSP, not borrowed from an application block.
- `FM1B_UAC_DEEP = 0`, no multichannel capture, no 24-bit alternate input/output format, and no asynchronous output feedback under the default flags.

The 10,240 B subtotal is therefore applicable to the source-defined default ring arrays for this template configuration. It is not the total USB/audio footprint: endpoint packet arrays, control/state structures, audio DMA/I2S buffers, other platform allocations and alignment remain additional. The optional 2,048 B aside staging buffer in §14.2 is still feature-dependent and must not be added unless the final build proves it is linked.

### 15.3 CI artifact check

The exact upstream workflow run `52141722105` was queried through its Actions run and artifacts endpoints:

- Job `161232010749` completed successfully; step 7 ran `tools/build.py template --no-ble`.
- The run's Actions artifacts endpoint returned `total_count = 0` and an empty artifact list.
- The workflow file does not upload the build directory or `sizes.json` as an artifact.
- The job metadata endpoint exposes step names, completion and conclusion, but not the detailed stdout/stderr needed to recover the generated byte counts.

Accordingly, the exact linked `sizes.json`, ELF, section/symbol report and stack report cannot be recovered from this run. No byte count for the linked template image is inferred from its green status.

### 15.4 Superseding evidence status

- **SOURCE-INSPECTED:** exact template configuration, `device/unity.c` feature defaults, build invocation and BSP ring definitions.
- **TARGET-BUILT:** upstream template package with both default USB Audio directions enabled and Bluetooth disabled.
- **SOURCE-DERIVED:** 10,240 B static USB Audio ring capacity for the stated default stereo configuration.
- **NOT AVAILABLE:** exact linked image sizes, actual retained ELF/map/symbol output, runtime RAM headroom, stack watermark and full audio/DMA memory total.
- **NOT RUN:** physical USB Audio tests, FM Tune-specific bring-up build, B2–B6 hardware stages.

This supersedes §14.5's earlier uncertainty about whether the upstream template feature flags were established. The exact linked buffer addresses and total RAM accounting remain open.


## 16. ALNK0 DMA buffer, aside mode and application routing (27 December 2026)

The pinned `device/main_fm1.c`, `device/unity.c`, `device/plat_fm1.c`, `device/audio_commit.c` and template configuration were inspected to resolve the main audio DMA storage and the conditional 2 KiB aside buffer.

### 16.1 Double-buffered ALNK0 audio storage

The platform defines `HALF_WORDS = HALF_FRAMES * 2` and a static aligned buffer:

`static int32_t abuf[2u * HALF_WORDS]`

For the template's `APP_BLOCK = 256` frames:
- one half = 256 stereo frames × 2 × 4 bytes = **2,048 B**;
- two DMA halves = **4,096 B** total;
- the buffer is statically allocated in `main_fm1.c` and, absent an explicit section attribute, belongs to the normal static data/BSS accounting rather than the USB ring arrays.

This is a distinct 4 KiB platform audio buffer and must be included in any later memory reconciliation. It is not the same object as the USB input/output rings.

### 16.2 Aside-render staging is disabled by default

The default in `device/main_fm1.c` is `FM1B_AUDIO_ASIDE = 0`. The build script adds `-DFM1B_AUDIO_ASIDE=1` only when the app's `fm1.toml` sets `audio_aside = true` or `audio_ahead = true`. The pinned template configuration does not set either option.

When enabled, `audio_commit.c` adds a separate `int32_t aside[HALF_WORDS]` buffer:
- 512 × 4 bytes = **2,048 B** for 256 stereo frames;
- rendering occurs into this separate buffer and the contents are copied into the free DMA half only while the platform confirms that half is still safe to write;
- this buffer is additional to the 4 KiB double-buffered `abuf`.

Therefore the upstream template default does **not** include this extra 2 KiB aside buffer. The earlier conditional 12,288 B USB-plus-aside subtotal is not applicable to the default template. The source-derived baseline subtotal is 10,240 B USB rings + 4,096 B ALNK0 double buffer = **14,336 B**, before endpoint arrays, USB state, other platform data, stack, alignment and any app-specific objects. If aside mode is deliberately enabled later, add 2,048 B, producing 16,384 B for these three categories only.

The aside feature is a scheduling/late-render safety mechanism, not a replacement for the DMA buffer. It should not be enabled merely to obtain a convenient buffer without separately evaluating its extra RAM and block-latency behaviour.

### 16.3 Application USB routing buffer is also conditional

In `device/main_fm1.c`, the additional `uac_in[2 * REND_FRAMES]` application-routing buffer is compiled only when `FM1B_USB_ROUTE` is true. `device/plat_fm1.c` sets that flag only when the application defines `APP_USB_ROUTE`; otherwise it is zero.

The pinned template does not define `APP_USB_ROUTE`. Thus this extra application input buffer is not part of the default template storage subtotal. Any future FM Tune app that opts into the platform's USB playback-to-app routing must account for its own additional buffer and validate the route's ownership/lifetime.

### 16.4 Revised source-derived subtotal

| Buffer category | Default template | With aside mode |
|---|---:|---:|
| USB Audio input/recording ring | 2,048 B | 2,048 B |
| USB Audio output/playback ring | 8,192 B | 8,192 B |
| ALNK0 double buffer (`abuf`) | 4,096 B | 4,096 B |
| Aside render staging | 0 B | 2,048 B |
| **Subtotal** | **14,336 B** | **16,384 B** |

This is a source-derived inventory of named arrays for the pinned default configuration, not the complete linked platform footprint. It excludes USB endpoint packet buffers, descriptors and control state, I2S/DMA peripheral-side state beyond `abuf`, static platform globals, `.data`, other `.bss`, `.pool`, NOINIT, RAMTEXT, stack and application runtime. It is not a measurement of free RAM.

### 16.5 Evidence status

- **SOURCE-INSPECTED:** exact `abuf` declaration and size formula; `FM1B_AUDIO_ASIDE` default and build-flag gate; `audio_commit.c` staging array; `APP_USB_ROUTE` gate for `uac_in`.
- **SOURCE-DERIVED:** 4,096 B double-buffered ALNK0 array; 0 B aside staging in the default template; 14,336 B subtotal for the named USB rings and ALNK0 buffer.
- **NOT ESTABLISHED:** exact linked addresses/section placement and total linked RAM use from a retained target ELF; endpoint and remaining platform allocation totals; runtime free RAM and stack watermark.
- **NOT RUN:** isolated FM Tune target build or physical audio test.

This section supersedes any reading of §14 that might add the optional aside buffer to the default template. The default-template named-buffer subtotal is 14,336 B, not 12,288 B or 16,384 B.


## 17. Display pool and remaining default USB/MIDI static arrays (27 December 2026)

The pinned fm1-base template and BSP sources were inspected further: device/gfx.c, device/lcd.c, device/main_fm1.c, device/plat_fm1.c, device/unity.c, and felucca-bsp/chip/usb.c. The figures below are source-derived array capacities for the exact default template configuration, not final linker section sizes.

### 17.1 Display canvas is a pool allocation, not a full framebuffer

The template does not define APP_CANVAS_PX, so device/gfx.c uses its default:

- APP_CANVAS_PX = 240 × 144 = 34,560 pixels.
- cv_px is a static uint16_t[CV_MAX] placed explicitly in section .pool.
- Canvas storage is therefore **69,120 B (67.5 KiB)** in the pool.
- The renderer comment confirms this is an off-screen strip/canvas, not a 240 × 240 framebuffer. It blits the rendered region to the panel using DMA.
- APP_FONT_CACHE is not defined by the template's app.h; the optional decoded-glyph cache arrays are therefore not compiled for this configuration.

This 69,120 B must be accounted for against the 336 KiB fixed-layout pool window and the build's required pool headroom. It must not be added to the 96 KiB ordinary RAM region. The canvas is a significant fixed pool consumer before any application-specific pool allocations.

### 17.2 LCD transfer scratch

The pinned device/lcd.c has:
- lcd_small[64]: 64 B command/parameter scratch;
- lcd_fillbuf[240]: 480 B RGB565 row-fill buffer;
- small scalar state such as the active baud and DMA-busy flag.

The blit path sends the caller's canvas directly and waits for DMA completion before the source buffer is reused. The fill buffer is reused for row-bounded fill transfers. These arrays are separate from the 69,120 B canvas. The LCD source does not allocate a full-screen pixel buffer.

### 17.3 USB endpoint and descriptor scratch arrays

For the pinned default stereo 16-bit USB Audio configuration, the BSP declares these endpoint packet buffers:
- EP0 control: 68 B;
- EP1 MIDI TX: 64 B;
- EP1 MIDI RX: 68 B;
- EP4 audio capture/input packet: 46 × 4 = 184 B;
- EP4 audio playback/output packet: (49 + 1) × 4 = 200 B;
- runtime USB string descriptor buffer: 2 + 2 × 31 = 64 B.

Named packet/string buffer subtotal: **648 B**. The descriptor tables themselves are static const data and are not included in this writable-array subtotal; their final placement must be confirmed from the ELF/section report. EP2/EP3 CDC/NCM/MSC buffers are conditional and are not included in this default configuration. USB controller registers/FIFO state and BSP internal state are also not represented by these array sizes.

### 17.4 MIDI and update SysEx rings

The default BSP MIDI queues use MQ = 64 four-byte USB-MIDI packets:
- MIDI input packet ring: 256 B;
- MIDI output packet ring: 256 B;
- input millisecond timestamps: 256 B;
- input source tags: 64 B.

Subtotal: **832 B**. The optional high-resolution timestamp ring is not included because FELUCCA_MIDI_STAMP defaults to zero in this configuration.

The platform sets FELUCCA_OTA = 1 for the M-UPGRADE update path. Its default normal-firmware SysEx receive buffer is FELUCCA_SX_IN = 648 B, and the outbound SysEx event ring is SXQ = 64 four-byte entries = 256 B. Subtotal: **904 B**, excluding small indices, counters and state fields. This is a platform/update facility, not an FM Tune DSP buffer.

### 17.5 Revised named-array inventory

The following combines the previously established 14,336 B audio subtotal with the additional arrays above. It is an inventory of selected named arrays only.

| Category | Bytes | Placement / note |
|---|---:|---|
| USB Audio input ring | 2,048 | Static BSP ring |
| USB Audio output ring | 8,192 | Static BSP ring |
| ALNK0 double buffer | 4,096 | Static platform audio buffer |
| USB endpoint and runtime string buffers | 648 | Static BSP arrays |
| USB-MIDI packet/timestamp/source rings | 832 | Static BSP arrays |
| OTA SysEx receive and transmit rings | 904 | Static BSP arrays |
| **Named audio/USB/MIDI/update arrays** | **16,720** | Excludes scalar state and alignment |
| Display canvas | 69,120 | Explicit .pool allocation |
| LCD scratch/fill arrays | 544 | Static LCD arrays |
| **Combined named-array inventory** | **86,384** | Cross-section total; not a free-RAM figure |

The 86,384 B combined figure is not a single linker-region subtotal: it includes the 69,120 B canvas in .pool and arrays expected in ordinary static RAM. It excludes all other .data, .bss, .noinit, .ramtext, stack, boot scratch, application state, USB/audio peripheral state, compiler alignment and any optional feature arrays. It is not a full firmware footprint or free-memory measurement.

### 17.6 Evidence status and next accounting step

- **SOURCE-INSPECTED:** default canvas size and .pool placement; absence of template font-cache override; LCD scratch arrays; default endpoint arrays; MIDI rings; OTA SysEx buffers and feature gates.
- **SOURCE-DERIVED:** 69,120 B canvas; 544 B LCD arrays; 648 B USB endpoint/string arrays; 832 B MIDI arrays; 904 B OTA SysEx arrays; 16,720 B named audio/USB/MIDI/update arrays.
- **NOT ESTABLISHED:** exact final linker section totals, actual template .pool consumption including all linked objects, complete .bss/.data/.noinit/.ramtext use, stack-depth result, and runtime free SRAM.
- **NOT RUN:** isolated FM Tune bring-up build and all hardware stages.

The next meaningful step is no longer to estimate individual arrays indefinitely. It is to obtain a retained target build for the isolated bring-up application and reconcile its sizes.json, ELF symbols/sections and stack report against this source inventory. Until those artifacts exist, no claim of target RAM fit or available headroom is justified.


## 18. Final source inventory: storage, TRS MIDI, update queues and NOINIT (27 December 2026)

The final pass inspected the pinned template app header, device storage/backup/console/MIDI UART/panel/stack sources, platform unity configuration, BSP USB and OTA sources, and the fixed linker script. This section corrects the conditional/default mistakes in §17.4–§17.5 and closes the source-only inventory for the pinned upstream template configuration.

### 18.1 Storage payload scratch

The template uses the ordinary A/B object store and does not define APP_STORE_BOUNCE. In device/storage.c:
- ST_PAYLOAD_MAX = ST_SECTOR - ST_PAYLOAD_OFF = 4096 - 256 = **3,840 B**.
- With APP_STORE_BOUNCE absent, st_buf is a static 3,840-byte aligned array in ordinary .bss.
- This is present even though the template has only three small persistent objects and does not enable backup. It is the store's shared payload scratch for load/save/validation operations.
- The alternative 256-byte bounce buffer is not selected by this template.

This is a material ordinary-RAM allocation that was not included in the previous subtotal.

### 18.2 TRS MIDI input ring

The template does not disable FM1B_TRS, so the default TRS MIDI IN path is compiled:
- midi_uart.c defines UM_RING = 128 and a 128-byte aligned DMA receive ring.
- FELUCCA_MIDI_STAMP defaults to zero, so the optional 32-entry timestamp ring is absent.
- The MIDI UART parser feeds the already-counted USB-MIDI input queue; it does not allocate a second MIDI event ring.

Named TRS MIDI byte-ring storage: **128 B**.

### 18.3 USB SysEx receive and transmit queues; OTA decoder

The exact template app config does not set FM1B_CARD_FILES, so device/unity.c selects SXQ = 128 (not the BSP's fallback SXQ = 64). The platform/BSP source therefore has:
- USB SysEx receive/reassembly frame: FELUCCA_SX_IN = 648 B;
- USB SysEx transmit packet ring: 128 × 4-byte USB-MIDI event packets = **512 B**;
- M-UPGRADE OTA decoded message buffer: OTA_FRAME_MAX = 640 B;
- OTA message staging: ota_msg[8 + 32] = 40 B;
- OTA wire staging: ota_wire[2 + 48] = 50 B.

The source-derived named update/SysEx subtotal is **1,890 B**. This supersedes §17.4's 904 B estimate: the previous calculation used the BSP's fallback 64-packet SXQ rather than the template's explicit 128-packet setting, and omitted the OTA decoder/message/wire buffers. FELUCCA_OTA is enabled by device/unity.c for the M-UPGRADE path.

### 18.4 Backup and console features are not in the default image

The template does not set FM1B_BACKUP, FM1B_CDC, FM1B_CARD_FILES, FM1B_USB_HOST, FM1B_MSC, FM1B_USB_NET, FM1B_MIRROR, FM1B_SD, FM1B_MAPPS, or the optional Wi-Fi/own-BLE stack settings. The upstream command uses --no-ble.

Consequences for the pinned default template:
- device/backup.c's 3,840 B restore buffer, backup message buffers and restore journal are not counted: FM1B_BACKUP defaults to zero and the backup implementation is not enabled.
- CDC console rings (CI_N = 256 and CO_N = 2048), EP3 CDC buffers and CDC line state are not counted: FM1B_CDC defaults to zero.
- Card-file 256-packet SysEx ring is not selected; the template's 128-packet queue is used.
- USB host, MSC, NCM, screen mirror, Wi-Fi and Bluetooth radio stack buffers are excluded by their default-off feature gates / --no-ble. This does not mean every related API stub or scalar state is absent; it means the optional transport/storage stacks and their large buffers are not part of this default configuration.
- Crash history and debug-stats flash features default off. Their persistent flash records are not a runtime SRAM allocation in this template.

Do not transfer this exclusion list to a future FM Tune configuration without checking its exact fm1.toml and compile definitions.

### 18.5 Named NOINIT records and stack region

The pinned template includes these small explicitly named NOINIT objects:
- fm1b_dbg: 13 × uint32_t = 52 B with crash-history fields disabled;
- wdt_stage: 4 B;
- panel calibration record: 32 B (4-byte magic, 14 button IDs, 7 encoder IDs, 7 direction bytes);
- stack crash snapshot pst_crash: 16 B.

Named NOINIT subtotal: **104 B**, excluding any platform boot/update records reserved elsewhere in the linker NOINIT window. These records are reset-persistent diagnostic/calibration state, not scratch arena capacity.

The fixed linker layout reserves a 32 KiB stack window: 24,320 B main stack, 7,936 B interrupt stack and two 256 B guard bands. The stack paint/check mechanism in device/stacks.c can report runtime remaining stack after initialization, but no retained template runtime watermark or static stack-depth report was available from the upstream CI run. The 32 KiB reservation must be treated as committed, not free memory.

### 18.6 Corrected source-derived named-array inventory

The corrected categories are:

| Category | Bytes | Placement / note |
|---|---:|---|
| USB Audio input ring | 2,048 | Static BSP ring |
| USB Audio output ring | 8,192 | Static BSP ring |
| ALNK0 double buffer | 4,096 | Static platform audio buffer |
| USB endpoint and runtime string buffers | 648 | Static BSP arrays |
| USB-MIDI packet/timestamp/source rings | 832 | Stamp ring excluded; 64-byte source tags included |
| USB SysEx RX, TX and OTA staging | 1,890 | Corrected SXQ=128 plus OTA decoder |
| Storage payload scratch | 3,840 | Static .bss, non-bounced store |
| TRS MIDI DMA byte ring | 128 | Static aligned ring |
| **Named audio/USB/MIDI/update/storage arrays** | **21,674** | Excludes scalar state, alignment and descriptor const data |
| Display canvas | 69,120 | Explicit .pool allocation |
| LCD scratch/fill arrays | 544 | Static LCD arrays |
| **Combined named-array inventory** | **91,338** | Cross-section total; not a free-RAM figure |

Named NOINIT records add a further 104 B, but are shown separately because they occupy the NOINIT region, not ordinary .bss or .pool. The fixed 32 KiB stack reservation is also separate and must not be added as free capacity. The 91,338 B figure is therefore an inventory of selected named arrays, not a complete firmware footprint and not a measurement of free SRAM.

### 18.7 Inventory closure and evidence limits

For the pinned upstream template source configuration, the source-level inventory is now closed to the following level:
- named audio, USB, MIDI, OTA, storage, TRS MIDI and display/LCD arrays have been enumerated with source-derived capacities;
- default-off optional feature families have been identified and excluded conditionally;
- the fixed stack reservation and named NOINIT records have been separately identified;
- the major linker regions and their distinct accounting domains are documented in §11–§13.

The inventory is **SOURCE-INSPECTED / SOURCE-DERIVED**, not a linked-image audit. It does not claim to enumerate every scalar, compiler-generated object, const descriptor/table, function-local static, library global, alignment gap, DMA/controller-owned region or toolchain runtime object. It also does not prove that the template's 336 KiB pool is free beyond the known canvas: all linked .pool members must be measured from the exact ELF.

The remaining unknowns cannot be resolved by further source arithmetic alone. They require a retained target build of the exact selected configuration with:
1. ELF and linker/section/symbol map;
2. build-generated sizes.json and RAM/pool checks;
3. preprocessor feature manifest;
4. stack-depth analysis output and runtime stack watermark;
5. exact .data/.bss/.pool/.noinit/.ramtext totals and reconciliation against the source inventory.

No target build of an FM Tune-specific app, physical boot, USB stream test or hardware RAM measurement is claimed. No code, configuration or firmware was changed in the upstream candidate repositories.


## 19. Retained upstream template target-build evidence (27 December 2026)

The upstream CI log for `tidelands/fm1-base` commit `ef33f45cd9ed0b999e897378cb549922cf6f0176` was re-opened and inspected directly:
- Workflow run: [52141722105](https://github.com/tidelands/fm1-base/actions/runs/52141722105)
- Job: `Host tests`, job ID `161232010749`
- Pinned BSP submodule checked out by CI: `5e54988edf17cb2c189de1c1abbfcbbc92541824`
- Exact target build command: `.venv/bin/python tools/build.py template --no-ble`
- The target package build step completed successfully; the same job then completed its host tests successfully.

The build log itself retains these linker/build summary values:

| Reported item | Value | Interpretation |
|---|---:|---|
| App image | 88,888 B | Target app image size reported by the build |
| RAM code `.ram_text` | 3,408 / 32,768 B | 10.4% of the fixed RAMTEXT window |
| RAM `.data + .bss` | 28,036 / 98,304 B | 28.5% of the fixed RAM window |
| `.pool` | 73,816 / 344,064 B | 21.5% of the fixed POOL window |
| Update loader image | 13,739 B | Separate OTA loader output; not app RAM usage |
| Installable package | 616,895 B | Compressed/package output; not a RAM measurement |

For orientation only, the unused portions of those three linker windows at this build are 29,360 B RAMTEXT, 70,268 B RAM and 270,248 B POOL. These are **linker-window differences**, not a claim of total free physical SRAM: stack, NOINIT, cache, boot/platform reservations and runtime/DMA ownership remain separate accounting domains.

The log also reports these build checks as passing: RAM-text code has no calls; no 64-bit multiply inlined beside a load; no Bluetooth code linked under `--no-ble`; no soft-double routines; and register access confined to the BSP. It does **not** report a specific `__divdi3` / `__udivdi3` symbol audit, so no 64-bit division-helper conclusion is drawn.

Evidence limitation: the workflow run has **zero uploaded artifacts**. The retained log does not provide the ELF, linker map, complete symbol table, disassembly, generated `sizes.json`, preprocessor manifest or runtime stack watermark. The reported section totals are useful target-build evidence, but they cannot be independently re-analysed at symbol granularity from this run.

Status update:
- Upstream pinned **template** package: `TARGET-BUILT` (CI build step and linker summary observed).
- Isolated bring-up application described in this plan: `NOT-RUN`.
- FM Tune runtime integration: explicitly excluded and not attempted.
- B1 remains **PARTIAL**, not passed: a retained, independently inspectable ELF/map/symbol artifact and a build of the isolated proof application are still required.
- B2–B6 remain **NOT-RUN**; no physical boot, audio, USB, timing or panel test is implied.

No repository source, application configuration, firmware or hardware was changed to obtain this evidence. The upstream CI run was inspected read-only.


## 20. Isolated PI32v2 probe and CI evidence workflow (27 December 2026)

An isolated CI-only application and target-build workflow have now been added to the existing FM Tune architecture branch. This is build infrastructure only; it does not integrate or modify the FM Tune DSP runtime.

### 20.1 New isolated app

Files:
- `ci/fm1-bringup/app.h`
- `ci/fm1-bringup/app.c`
- `ci/fm1-bringup/fm1.toml`
- `ci/fm1-bringup/README.md`

The probe uses the pinned fm1-base application contract, a 256-frame block, the platform's 27-key touch interface, button/encoder polling, basic 240×240 display drawing, and a deliberately silent stereo render callback. It defines no Bluetooth feature, companion service, custom audio route or DSP integration. Static stack-depth analysis is enabled in its build configuration.

The app is copied by CI into a temporary sibling directory inside the pinned fm1-base checkout. It is not a submodule and does not change the pinned upstream repository.

### 20.2 Workflow

New workflow: `.github/workflows/fm1-target-bringup.yml`.

It:
1. checks out the FM1UNE branch and exact fm1-base commit `ef33f45cd9ed0b999e897378cb549922cf6f0176`, including its pinned BSP submodule;
2. installs the pinned Python dependencies, JieLi toolchain and AC79 SDK using the upstream setup script;
3. stages the isolated probe app and runs `tools/build.py fm1une-bringup --no-ble` (development build only; no release/signing);
4. rejects a reported mismatch against the pinned SDK payload hashes;
5. retains the ELF, build-generated `sizes.json`, upstream disassembly, full disassembly, symbol table, section table, build log and SHA-256 evidence manifest;
6. scans the linked symbol table for `__divdi3` and `__udivdi3` and fails if either helper is present;
7. uploads diagnostic evidence for 30 days.

The artifact deliberately excludes the generated `.fwsc` package, raw app binary and update loader. The workflow has no install, flash, release, signing or deployment step.

### 20.3 Scope and limitations

- The probe is not a firmware candidate and is not authorized for installation.
- It does not link `dsp-core` or `Fm1FirmwareRuntime`; it cannot establish FM Tune DSP fit or WCET.
- It does not enable the application USB-audio route; USB endpoint/platform compilation is not a live input/output test.
- The silent render callback is only a build-time integration point, not an audio-tone or loopback test.
- Static stack-depth analysis is not a runtime stack watermark.
- The target ELF and linker reports can establish exact linked sections/symbols for this probe, but not physical free SRAM or runtime high-water by themselves.
- Physical boot, audio, USB, timing, controls and display behavior remain B2–B6 hardware gates.

### 20.4 Initial CI corrections

The first target workflow attempts exposed three probe-integration issues, all corrected within the isolated CI app/configuration:
1. The upstream word generator requires a `words.tsv` file even for a minimal app; the probe now supplies its own small vocabulary under `ci/fm1-bringup/words/`.
2. The upstream generator requires the vocabulary's publication URL to end in `/words/`; the probe now points to its repository directory and implements the platform's announcement hook.
3. The upstream `stack_check = true` path requires `ir_pass` to be configured before it emits optimized IR. The probe now supplies a no-op identity IR pass so the upstream static stack analysis can run without changing the generated IR.

These were configuration/scaffold corrections only; no upstream fm1-base/BSP source was changed.

No product DSP source, firmware runtime, WebPlayer source, default-branch content, physical device or installed firmware was changed. No merge or flash was performed.


## 21. Successful isolated PI32v2 target build and retained ELF evidence (27 December 2026)

The corrected workflow completed successfully:
- Workflow run: [52177192465](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52177192465)
- Job: `PI32v2 probe build and retained evidence`, job ID `161345940605`
- FM1UNE source commit: `263ef492f2280a329f3f6d16d8a46f361416e34a`
- Pinned fm1-base: `ef33f45cd9ed0b999e897378cb549922cf6f0176`
- Pinned felucca-bsp: `5e54988edf17cb2c189de1c1abbfcbbc92541824`
- Toolchain lock SHA-256: `502d7874f34d076609d58db506d0153f39801f4faa931fd0a4763f464aea0215`
- Command: `.venv/bin/python tools/build.py fm1une-bringup --no-ble`

### 21.1 Actual linked output

The workflow retained and uploaded the target ELF, section table, symbol table, full disassembly, upstream disassembly, build log, `sizes.json`, manifest and evidence hashes. The linked ELF identifies itself as `ELF32-pi32v2`.

| Target measure | Actual result | Linker window / note |
|---|---:|---|
| App image (`flash`) | 82,312 B | App image, below the 581,564 B slot |
| `.ram_text` | 3,716 B | 32,768 B window; 11.34% used |
| `.data + .bss` (`ram`) | 27,716 B | 98,304 B window; 28.19% used |
| `.pool` | 69,124 B | 344,064 B window; 20.09% used |
| `.noinit` | 484 B | Separate NOINIT section |
| `.data` alone | 120 B | ELF section table |
| `.bss` alone | 27,588 B | ELF section table |

The `.pool` section is 69,124 B; source inspection identifies the 69,120 B display canvas as its dominant allocation. The 4-byte difference is retained as linker/section evidence, not silently attributed to another source object.

The remaining byte differences between the `sizes.json` RAM aggregate and the raw `.data + .bss` section sizes reflect linker symbol boundaries/alignment; use the build-generated budget field for the platform check and the ELF section table for the section inventory.

### 21.2 Static stack and helper checks

The upstream build's static stack analysis passed:
- Main stack: **656 B maximum static path** against 24,320 B configured.
- Interrupt stack: **1,136 B maximum static path** against 7,936 B configured.

These are static call-path estimates for this probe, not runtime stack watermarks or measurements under physical device load.

The linked symbol-table scan found neither `__divdi3` nor `__udivdi3`. The upstream checks also passed the RAM-code no-call check, no-64-bit-multiply check and no-soft-double-routine check. The build used `--no-ble`; the log lists USB Audio in/out, velocity, pressure and screen-reader support as built, with Bluetooth and optional feature families excluded.

### 21.3 Artifact retention and safety

- Artifact: `fm1-target-bringup-evidence-52177192465`
- Artifact ID: `18002673314`
- ZIP size: 416,804 B
- SHA-256: `1786c16354dc0c9f98bcb61e1778afc6d6b7dc0f97470d6b236e171f651ee057`
- Retention expiry: 26 January 2027
- <Link url="https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52177192465" title="Open successful target-build run"/>

The artifact includes the ELF and diagnostic evidence only. The build system did generate its normal app binary, loader and `.fwsc` package in the ephemeral runner, but the workflow deliberately excluded those installable outputs from the uploaded artifact. No install or flash step ran.

### 21.4 Gate decision

**B1: PASS for the isolated probe's PI32v2 compile/link, section/symbol report, configured static stack analysis and division-helper scan.** This closes the missing target-build evidence for the minimal platform probe.

It does **not** pass B1 for the FM Tune DSP runtime: that runtime is intentionally not linked. It does not establish a safe production RAM budget, runtime stack high-water, physical free SRAM, audio WCET, USB streaming behavior, boot stability or physical control/display operation. B2–B6 remain **NOT-RUN / HARDWARE-PENDING**.

No product DSP source, firmware runtime, WebPlayer source, default branch, physical device or installed firmware was changed. No merge or flash was performed.



## 22. B2 read-only observability source audit (27 December 2026)

This section records a source-level preparation only. It is not a boot test and does not authorize loading or flashing the probe.

### 22.1 Supported CPU-clock readout

The pinned `fm1-base` application contract exposes `plat_cpu_khz()` when the application defines `APP_CPU_KHZ`:

- `include/plat.h`: declares `uint32_t plat_cpu_khz(void)` under the `APP_CPU_KHZ` feature guard.
- `device/plat_fm1.c`: implements it as `fm1_clock_khz()`.
- `tests/cpukhz_app/app.h`: demonstrates the supported app configuration by defining `APP_CPU_KHZ`.
- `tests/cpukhz_app/app.c`: reads the value from the normal UI frame, not from the audio render callback.

The platform implementation comments describe the returned unit as kHz and identify 360,000 kHz as the stock clock and 396,000 kHz for a `cpu_clock = 396` configuration. The BSP clock header documents historical boot-path observations of 360 MHz under the M-VAVE bootloader and 320 MHz under m-bootloader 1.2. These are source/documentation references, not a measurement of the user's hardware or of the probe running on hardware.

For a future B2 diagnostic build, the low-risk application-level measurement is therefore `plat_cpu_khz()`, sampled in the UI/main-loop context and displayed with its unit. It must not be sampled or formatted in the audio callback. The result should be captured after platform initialization and again after a stable warm-up interval. A zero, implausible, or changing result must be reported as a failed/ambiguous observation, not silently replaced by an expected value.

### 22.2 Raw clock-register diagnostics

The pinned BSP's `chip/fm1_clock.h` contains `fm1_clock_read(uint32_t r[6])`, a read-only snapshot of:
1. system-clock source selector;
2. clock mux register;
3. PLL1 control register 0;
4. PLL1 control register 1;
5. PLL0 control register 0;
6. PLL0 control register 1.

The same header contains `fm1_clock_is_stock()` and the clock setup routine. These are BSP-internal interfaces, not part of the public `plat.h` application contract. The isolated probe must not include the BSP's private chip header or read MMIO registers directly merely to enrich a diagnostic screen. If raw-register evidence later proves necessary, it requires a separately reviewed, read-only platform diagnostic hook with a documented ownership and timing contract.

No public audio-clock measurement API was identified in the inspected `plat.h` surface. The sample-rate value must therefore remain **unmeasured** at B2; it belongs to the later audio/DMA measurement gates and must not be inferred from the nominal USB profile.

### 22.3 Reset reason and watchdog boundary

The pinned BSP's `chip/fm1_sys.h` documents a reset-reason snapshot (`fm1_reset_reason()`) that reads the P33 reset-source register, the system reset-source register and the watchdog control register. In the inspected source this function and the related watchdog operations are BSP-internal; no public `plat.h` accessor for reset reason or watchdog state was identified.

Consequently:
- B2 cannot claim a reset-reason readout from the current public app contract.
- The probe must not read P33/MMIO directly or call private BSP internals from app code.
- The probe must not arm, stop, feed, or deliberately trip the watchdog as part of this read-only stage.
- Watchdog behavior is **NOT-OBSERVED** until a separately reviewed platform-level diagnostic interface or approved external evidence exists.

### 22.4 Board/SoC identity

The selected build target and pinned BSP identify the compile-time platform family, but the inspected application contract does not expose a verified runtime board-revision or silicon-ID query. Report the build target and dependency SHAs as build metadata only. Do not label them as a physical board identity. A hardware identity field must be marked unknown unless it is read through a supported, documented API or independently verified from the physical unit.

### 22.5 B2 execution checklist — hardware pending

When a controlled test device and a separately approved reversible development procedure are available:

1. Record the physical unit's external identity and current stock-firmware state before any connection or write operation.
2. Confirm the recovery route and the exact non-destructive test procedure before loading anything. If the procedure requires replacing installed firmware, stop and request explicit authorization; this plan is not that authorization.
3. Build a diagnostic-only candidate with `APP_CPU_KHZ` enabled. Keep the existing silent render callback and avoid DSP, USB streaming, Bluetooth, watchdog manipulation and private register access.
4. Under the approved procedure, capture boot success/failure, visible diagnostic output, `plat_cpu_khz()` result, test duration and any spontaneous restart. Do not infer reset reason when the public API cannot report it.
5. Repeat cold start and warm restart only if both are explicitly supported by the approved reversible procedure. Preserve the stock recovery path.
6. Classify each observation separately as `TARGET-BUILT`, `HARDWARE-TESTED`, `FAILED` or `NOT-RUN`; attach raw logs/photos and identify the physical unit and host topology without publishing personal identifiers.
7. Stop immediately on boot instability, unexpected reset, display corruption, abnormal heating, or any sign that recovery is uncertain.

### 22.6 B2 preparation decision

- CPU clock: **SOURCE-INSPECTED**; a supported public readout exists through `plat_cpu_khz()` with `APP_CPU_KHZ`.
- Raw PLL/system register snapshot: **SOURCE-INSPECTED**, BSP-internal only; not approved for direct app use.
- Audio clock: **NOT-EXPOSED** in the inspected public app contract; defer to audio measurement.
- Reset reason: **SOURCE-INSPECTED** internally, but no public app accessor identified.
- Watchdog state/behavior: **NO PUBLIC READ-ONLY APP ACCESSOR IDENTIFIED**.
- Runtime board/SoC identity: **NO PUBLIC VERIFIED APP QUERY IDENTIFIED**.
- Physical boot, clock, reset and recovery observations: **NOT-RUN / HARDWARE-PENDING**.

No application source, BSP source, firmware runtime, WebPlayer, default branch or installed firmware was changed for this audit. No device was connected, reset, flashed or otherwise modified.


## 23. B2 read-only CPU-clock diagnostic build evidence (27 December 2026)

The isolated CI-only probe now enables the documented APP_CPU_KHZ feature and reads plat_cpu_khz() from the UI/main-loop drawing path. It displays the returned value in kHz, or CPU: UNKNOWN when the platform API returns zero. The audio render callback remains silent and does not read or format the clock. No private BSP/MMIO interface is used.

### Exact source and build identity

- FM1UNE branch: architecture/firmware-first-feature-parity-2026-12-20
- Probe source commit: 6d7dd8ebaea8e8185aaed2bc24261966c440f6f2
- Header feature-enable commit: a1d27ea9bfd8774cf9ac3bfaf321d4f2f50eeef3
- Workflow run: [#52179112691](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52179112691), successful
- A second duplicate run for the same head, [#52179110908](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52179110908), also completed successfully.
- Artifact: [fm1-target-bringup-evidence-52179112691](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52179112691/artifacts/18004855413), 419,247 bytes, retained until 26 January 2027.
- Pinned fm1-base: ef33f45cd9ed0b999e897378cb549922cf6f0176
- Pinned felucca-bsp: 5e54988edf17cb2c189de1c1abbfcbbc92541824
- Toolchain lock SHA-256: 502d7874f34d076609d58db506d0153f39801f4faa931fd0a4763f464aea0215

For a pull_request event, GitHub's github.sha is the synthetic PR merge ref, not the source branch head. The evidence manifest therefore needs to retain both the workflow checkout/merge SHA and the PR head/base SHAs. The manifest-label correction is included in the subsequent workflow commit; earlier manifests that labelled github.sha simply as the source commit should be interpreted as recording the workflow checkout (merge) commit.

### Target build evidence

- PI32v2 compile/link and configured static stack analysis: PASS for this isolated probe.
- The linked symbol table contains plat_cpu_khz; the public clock-readout path is included in the target image.
- __divdi3 and __udivdi3 helper scan: PASS (neither symbol present).
- Target image: 82,572 B.
- RAM data+bss: 27,716 / 98,304 B.
- POOL: 69,124 / 344,064 B.
- RAM code: 3,716 / 32,768 B.
- Static main-stack maximum: 656 / 24,320 B.
- Static interrupt-stack maximum: 1,136 / 7,936 B.

The target image increased by 260 B versus the previous isolated probe; reported RAM, pool and RAM-code totals are unchanged. Static stack estimates are not runtime high-water measurements.

### Other checks at this exact candidate head

- FM-1 isolated target bring-up: PASS.
- FM1U WebPlayer checks: PASS.
- FM1U WebPlayer CI (native/WASM DSP, sanitizer and parity suite): PASS.
- CodeQL security/static analysis: PASS.

### B2 interpretation

This advances B2 preparation only: the supported read-only CPU clock accessor is now compiled into the isolated target diagnostic UI. It does not establish a physical clock reading, successful boot, board identity, reset reason, watchdog state, audio clock or recovery. Those remain NOT-RUN / HARDWARE-PENDING. No package was installed and no physical device was connected or flashed.

The application changes are limited to ci/fm1-bringup/app.h and ci/fm1-bringup/app.c; they remain isolated CI-only probe files. No FM Tune DSP/runtime, WebPlayer, BSP, product firmware implementation, default branch or licence was changed.


## 24. B3 silence/tone profiles: target-build evidence and hardware acceptance protocol (27 December 2026)

The isolated probe now has two independently built profiles. This closes the compile/link preparation for both the silent baseline and deterministic tone path; it does not close the physical B3 gate.

### 24.1 Exact candidate and CI evidence

- FM1UNE branch: `architecture/firmware-first-feature-parity-2026-12-20`
- FM1UNE source/head commit: `a342826c09a1a718309e9e60a7eb0bf97eef76c2`
- Pinned fm1-base: `ef33f45cd9ed0b999e897378cb549922cf6f0176`
- Pinned felucca-bsp: `5e54988edf17cb2c189de1c1abbfcbbc92541824`
- Toolchain lock SHA-256: `502d7874f34d076609d58db506d0153f39801f4faa931fd0a4763f464aea0215`
- Target workflow PR run: [#52180021995](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52180021995), completed successfully.
- Target workflow push run: [#52180016934](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52180016934), completed successfully.
- Retained artifact: [fm1-target-bringup-evidence-52180016934](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52180016934/artifacts/18003502375), 840,159 B, SHA-256 `d00f35a463dd281accce9ad6a69ea0f19666c4c4907dfe4d655f995f49c6a5d6`, expiry 26 January 2027.
- The corrected artifact was inspected and contains the two profiles' ELF and diagnostic evidence only. It contains no `.fwsc`, raw `.bin` application image or update loader.
- At the same PR head, FM1U WebPlayer checks, FM1U WebPlayer CI and both CodeQL jobs (C/C++ and JavaScript/TypeScript) completed successfully.

### 24.2 Profile implementation

**Silence profile (default):**
- Writes digital zero to both interleaved stereo channels for every rendered frame.
- No oscillator state or tone-generation work is compiled into this profile.

**Tone profile (separate CI staging copy):**
- Enabled only in a separate staged copy by defining `APP_PROBE_TONE`; the tracked default app header remains the silence profile.
- Uses a 32-bit phase accumulator and integer triangle-wave generation.
- Phase increment: `42852281`, corresponding to approximately 440 Hz at a nominal 44,100 Hz render rate.
- Writes the same sample to left and right channels.
- Approximate peak magnitude: 819,200 in signed 24-bit sample units, about 9.8% of positive full scale.
- No heap allocation, floating-point math, logging, UI, filesystem or USB-control work is performed by the render callback.

The actual output frequency is not established by the nominal phase increment. It depends on the real audio sample clock. At a different clock, the measured fundamental changes proportionally. The triangle wave also has harmonics; frequency acceptance must measure its fundamental, not treat it as a sine wave.

### 24.3 Target-build results

| Measure | Silence | Tone |
|---|---:|---:|
| App image | 82,572 B | 82,648 B |
| RAM data+bss budget field | 27,716 B | 27,716 B |
| Pool | 69,124 B | 69,124 B |
| RAM code | 3,716 B | 3,716 B |
| Main static stack maximum | 656 / 24,320 B | 656 / 24,320 B |
| Interrupt static stack maximum | 1,136 / 7,936 B | 1,136 / 7,936 B |
| `plat_cpu_khz` symbol present | Yes | Yes |
| `__divdi3` / `__udivdi3` symbols | Neither present | Neither present |

Both profiles passed PI32v2 compile/link, configured static stack analysis, section/symbol evidence generation and the 64-bit division-helper scan. The tone profile adds 76 B to the reported app image; the reported RAM, pool and RAM-code budgets are unchanged. Static stack estimates are not runtime stack watermarks.

### 24.4 Physical B3 measurement protocol — not yet executed

A future hardware run must use an independently approved, reversible test procedure. This document and these CI artifacts do not authorize loading or flashing either profile. Before any physical execution, confirm the recovery route and obtain explicit authorization for the exact operation.

Once an approved test path and external capture instrument are available:

1. Record device identity, stock-firmware state, test image identity, host/capture topology, instrument model, calibration status, sample rate and capture duration. Do not publish personal identifiers.
2. Run the silence profile first. Capture left and right channels separately where possible. Record DC offset, RMS/noise floor, peak level, channel leakage and any audible/visible discontinuity. A digital-zero render is not proof of an electrically silent analog output; the analog output stage and capture noise floor must be reported separately.
3. Run the tone profile only after the silence observation is stable. Capture both channels simultaneously, preserve raw unprocessed PCM, and record the actual capture sample rate.
4. Estimate the fundamental over a sufficiently long stable window. Report measured frequency, expected frequency derived from the measured/verified render clock, absolute and relative error, peak/RMS amplitude, DC offset, left/right level and phase difference, clipping count and harmonic spectrum.
5. Check left/right equality and channel order. The current probe intentionally sends identical samples to both channels; a different result must be investigated rather than averaged away.
6. Measure callback/block cadence independently of the tone pitch. For 256 frames, calculate the expected block period from the measured sample rate (`256 / Fs` seconds); retain timestamped observations, sample count, min/mean/p95/p99/max interval and any missing/late-block indication. Do not infer cadence from a stable tone recording alone.
7. Repeat after warm-up and during a sustained run. Record start/stop transitions and any spontaneous restart, dropout, clipping or abnormal output. Stop on instability or uncertain recovery.

Acceptance thresholds must be declared before the physical run and must include instrument tolerance, frequency error, channel mismatch, noise floor, clipping, callback interval jitter and zero-underrun/late-refill requirements. If the platform exposes no supported runtime underrun/late-refill counters to this isolated app, mark that metric **NOT-OBSERVABLE**; do not manufacture a pass from listening or from a clean capture.

### 24.5 B3 status

- Silence profile: **TARGET-BUILT**; physical analog silence/noise measurement **NOT-RUN**.
- Tone profile: **TARGET-BUILT**; physical frequency/amplitude/channel measurement **NOT-RUN**.
- Audio sample clock: **NOT-MEASURED**.
- Callback cadence, DMA underruns and late refills: **NOT-MEASURED**.
- Physical audio output and sustained stability: **HARDWARE-PENDING**.
- B3 overall: **PREPARATION COMPLETE / HARDWARE ACCEPTANCE NOT PASSED**.

No physical device was connected or tested. No image was installed or flashed. No FM Tune DSP/runtime, WebPlayer, BSP, default branch, licence or product implementation was changed by this B3 evidence update.


## 25. B3 timing and xrun observability: public platform API audit (27 December 2026)

A follow-up read-only inspection of the pinned `fm1-base` public application header and implementation identified two supported APIs relevant to B3. This refines §24.4: B3 does have a public aggregate audio-xrun counter and a public free-running timer, although the current probe does not yet collect per-callback metrics.

### 25.1 Public APIs

- `plat_xruns()` is declared in `include/plat.h` and returns the platform's aggregate audio xrun counter. In the pinned `device/plat_fm1.c`, it returns `audio_xruns`. The ALNK0 interrupt path increments that counter when the render/commit path misses its DMA half deadline.
- `plat_ticks24()` is declared in `include/plat.h`. The public contract identifies it as a free-running 24 MHz TIMER4 count on device, one register read, with no lock or mutable state. It is explicitly safe to call from the audio interrupt. Unsigned subtraction measures a short span; the counter wraps after approximately 179 seconds.
- `plat_lock()` / `plat_unlock()` are documented as the supported interrupt-state-preserving critical section. They can be used in the main loop to take a consistent snapshot of counters updated by the audio interrupt.
- `plat_cpu_pct()` is also public, but it is a platform CPU-use percentage, not a substitute for a per-render worst-case execution-time measurement.

### 25.2 What these APIs do and do not establish

`plat_xruns()` supplies an aggregate missed/late audio-block count. It does not expose a separate breakdown of render lateness, DMA-half transition, or individual callback causes. A zero value during a defined observation window is useful evidence, but only when the counter is sampled before and after the run and the duration, block count and test conditions are recorded.

`plat_ticks24()` allows the probe to time the body of `app_render` by taking a start and end sample. That measures the application render callback body only. It does not measure the complete platform `render_block`, USB mixing, interrupt prologue/epilogue, DMA commit or total ALNK0 interrupt duration. Report this boundary explicitly; do not label app-render duration as whole-interrupt WCET.

The probe currently does not maintain callback count, maximum callback duration or timestamped callback intervals. Those require a separately reviewed, bounded instrumentation change. Any such change must keep the callback allocation-free and logging-free, use only fixed-width counters, and snapshot shared ISR-updated values from the main loop using the documented interrupt lock. Instrumentation overhead must be reported and must not be mistaken for an uninstrumented baseline.

### 25.3 USB and persistent diagnostic distinction

- `plat_usb_audio_stats()` is a public API only when `APP_USB_STATS` is enabled. Its counters describe USB audio packet/ring behavior, not ALNK0 DMA callback timing. This is relevant to B4, not a replacement for B3.
- The optional `debug_stats = true` platform feature records a broader 64-byte snapshot including audio halves, late blocks, longest render, timer gaps, longest interrupts-off interval and main-loop pass. The pinned API documentation says snapshots are persisted in flash every five minutes of uptime and on crashes. It is therefore not enabled as part of this read-only B3 probe: doing so would introduce a persistent flash-write side effect and a separate diagnostic policy decision.
- No direct private BSP/MMIO counter access is needed for the public APIs above.

### 25.4 Updated B3 preparation status

- Public aggregate audio-xrun counter: **SOURCE-INSPECTED**; not yet displayed or captured by the probe.
- Public 24 MHz timer: **SOURCE-INSPECTED**; suitable for bounded callback-body timing instrumentation.
- Callback count, callback interval distribution and app-render maximum duration: **NOT-INSTRUMENTED**.
- Whole ALNK0 interrupt duration and a separate late-refill cause breakdown: **NOT-EXPOSED through the inspected public app API**.
- USB packet/ring counters: public when `APP_USB_STATS` is enabled; reserved for the B4 USB test.
- Persistent debug-stats flash snapshots: available in the platform but deliberately not enabled.

This is source inspection only. No app source or configuration was changed in this section, no CI run was triggered by it, and no hardware measurement or flash operation was performed.


## 26. B3 callback instrumentation: successful PI32v2 build and retained ELF audit (27 December 2026)

The isolated probe now includes bounded callback observability using the pinned platform's public timer and xrun APIs. The change is limited to `ci/fm1-bringup/app.c`; the silence/tone profiles remain separate CI staging builds.

### 26.1 Exact candidate and CI

- FM1UNE branch: `architecture/firmware-first-feature-parity-2026-12-20`
- Source commit: `35481243a6916638cabcdca89cc79402d92fb695`
- Target workflow push run: [#52180829697](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52180829697), **SUCCESS**.
- Target workflow PR run: [#52180833556](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52180833556), **SUCCESS**.
- WebPlayer checks: [#52180833532](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52180833532), **SUCCESS**.
- WebPlayer CI: [#52180833588](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52180833588), **SUCCESS**.
- CodeQL: [#52180833590](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52180833590), **SUCCESS**.
- Pinned fm1-base: `ef33f45cd9ed0b999e897378cb549922cf6f0176`.
- Pinned felucca-bsp: `5e54988edf17cb2c189de1c1abbfcbbc92541824`.
- Toolchain lock SHA-256: `502d7874f34d076609d58db506d0153f39801f4faa931fd0a4763f464aea0215`.

### 26.2 Instrumentation semantics

The probe records four values:

- **R** — number of `app_render` calls since app initialization.
- **D** — maximum measured duration from the first `plat_ticks24()` read to the second `plat_ticks24()` read inside `app_render`, rounded to microseconds.
- **G** — maximum difference between consecutive `app_render` start timestamps, rounded to microseconds.
- **X** — cumulative platform `plat_xruns()` value.

The pinned upstream `main_fm1.c` defines `REND_FRAMES = HALF_FRAMES`; its documented default is 256 frames per call, nominally 5.8 ms at 44.1 kHz. Thus G is the interval between 256-frame application render calls in this build, not a sub-block interval. Actual timing must be interpreted against the physical audio clock.

The timer is the public free-running 24 MHz TIMER4 count. The measured D boundary includes the two timer reads and the application callback body, but excludes the surrounding platform render/mix path, interrupt prologue/epilogue and DMA commit. G is a maximum observed interval only; it is not a full distribution or a direct interrupt-cadence trace. X is the platform's aggregate audio xrun count, not a detailed cause breakdown.

The UI snapshots ISR-updated callback counters under the documented `plat_lock()` / `plat_unlock()` API. It does not log or allocate in the audio callback. The xrun counter is displayed on the periodic diagnostic redraw. The persistent flash-backed `debug_stats` feature remains disabled.

### 26.3 Target-build results

| Measure | Silence | Tone |
|---|---:|---:|
| App image (`sizes.json flash`) | 83,076 B | 83,140 B |
| RAM budget field | 27,748 B | 27,748 B |
| Pool | 69,124 B | 69,124 B |
| RAM code | 3,716 B | 3,716 B |
| ELF `.text` | 0x13588 B | 0x135C8 B |
| ELF `.data` | 120 B | 120 B |
| ELF `.bss` | 27,620 B | 27,620 B |
| ELF `.pool` | 69,124 B | 69,124 B |

Both builds passed the upstream static stack analysis:
- Main stack maximum: **656 / 24,320 B**.
- Interrupt stack maximum: **1,136 / 7,936 B**.
- Neither linked symbol table contains `__divdi3` or `__udivdi3`.
- Both contain the expected callback instrumentation state. The tone ELF additionally contains `tone_phase`.

Compared with the preceding uninstrumented probe, the silence image increased from 82,572 B to 83,076 B (+504 B), and the RAM budget field increased from 27,716 B to 27,748 B (+32 B). The tone image is 64 B larger than the instrumented silence image. These are build-budget changes, not physical free-memory measurements.

### 26.4 Retained artifact integrity

- Artifact: [fm1-target-bringup-evidence-52180829697](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/52180829697/artifacts/18003976755)
- Artifact ID: `18003976755`
- ZIP size: 848,329 B
- SHA-256: `ae937b5c04a128eb4133b149180b0d1545b7aa9e21b3c9e4106ffd826ed14780`
- Retention expiry: 26 January 2027.

The downloaded archive was independently inspected. It contains only the two profiles' ELF files, section/symbol reports, disassemblies, `sizes.json`, build logs, manifests and per-file SHA-256 lists. No `.fwsc`, raw `.bin` application image or update loader is present.

### 26.5 Gate decision

- B1 isolated probe compile/link, sections/symbols, static stack analysis and helper scan: **PASS**.
- B3 silence and tone callback instrumentation compile/link: **PASS / TARGET-BUILT**.
- Public xrun counter and callback timing values: **compiled and displayed by the probe**, not yet observed on physical hardware.
- Physical output, actual sample clock, measured frequency/amplitude, runtime callback timing, DMA xrun behavior and sustained stability: **NOT-RUN / HARDWARE-PENDING**.
- B3 overall: **TARGET PREPARATION PASS; PHYSICAL ACCEPTANCE NOT PASSED**.

No firmware package was retained in the artifact, no package was installed, and no physical device was connected or flashed. No product DSP/runtime, WebPlayer, BSP, default branch or licence was changed.
