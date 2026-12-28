# FM1UNE CPU0 adapter — pinned FM-1 linker-region and memory-placement audit — 2026-12-28

Status: SOURCE-INSPECTED / DERIVED CAPACITY. This is not a candidate ELF map, measured high-water, WCET, or hardware proof. Documentation only.

## 1. Exact platform baseline

Pinned fm1-base:
- Repository: tidelands/fm1-base
- Commit: ef33f45cd9ed0b999e897378cb549922cf6f0176
- device/app.ld blob: 1499e7cfcd7c7c6fde25ae143106d2041af69be6
- device/app_packed.ld blob: 0a1e15b928f5920edca7b1ca697d82f6a7767db4
- include/plat.h blob: ecb572674df5611e60394f05931ffe12bc7fe7db
- device/main_fm1.c blob: aa44ab6ab649cc2edbff05ac2e4c784928f9916b

Pinned BSP:
- Repository: hugelton/felucca-bsp
- Commit: 5e54988edf17cb2c189de1c1abbfcbbc92541824
- boards/fm1/fm1_audio.h blob: 4a40b36ecfaa86fab2061100059b43e93f8d81a8

## 2. Default fixed-region linker map

The pinned device/app.ld declares:
- RAM .data/.bss: 96 KiB at 0x01C08000.
- POOL .pool: 0x54000 bytes = 336 KiB at 0x01C20000.
- RAMTEXT .ram_text: 0x8000 bytes = 32 KiB at 0x01C00000.
- NOINIT: 0x3D50 bytes (15,696 bytes) at 0x01C7C000, containing reset-kept records and spare region.
- CACHE: 0x7000 bytes = 28 KiB, only usable as RAM when the cache-RAM feature is enabled and its runtime test passes.
- User stack: 0x01C74100..0x01C7A000 = 24,320 bytes.
- System stack: 0x01C7A100..0x01C7C000 = 7,936 bytes.
- Each stack has a 256-byte guard band outside its usable span.

The linker script separates ordinary RAM and the large .pool region. .pool is intended for large zero-initialized buffers such as FX lines and canvases. PLAT_POOL in plat.h places an object there on device builds. The platform USB playback scratch buffer uac_in is already placed in .pool when FM1B_USB_ROUTE is enabled.

The PLAT_SPARE comment describes about 13.8 KiB remaining after reset-kept records. This is not a general substitute for .pool; the known 16 KiB pitch-shifter object alone is larger than that spare capacity.

## 3. Packed linker map is a different configuration

device/app_packed.ld uses one SRAM region of 0x74000 bytes (464 KiB) from 0x01C00000 to the stack guard at 0x01C74000. RAM code, .data, .bss and .pool all share that single region. The build script keeps 8 KiB spare.

The FM1UNE bring-up probe's fm1.toml does not specify ram_layout = "packed", so the default fixed-region app.ld is the applicable source baseline for that probe. A future product candidate must explicitly record its selected linker layout; do not combine the fixed-map 96 KiB RAM and 336 KiB POOL capacities with the packed-map 464 KiB single budget.

## 4. Placement implication for the known FM1UNE DSP objects

The earlier source-derived estimate was:
- Fm1FirmwareRuntime: approximately 16,920 bytes, including its 4096-float pitch-shifter buffer.
- YIN workspace: 8,192 bytes.
- Combined persistent DSP state: approximately 25,112 bytes.

Under the default fixed-region map, a plausible placement to test is:
- Fm1FirmwareRuntime in ordinary .bss or .pool; its embedded 16 KiB buffer makes .pool a reasonable candidate.
- YIN workspace in .pool via PLAT_POOL, because it is a large persistent work array and must not be on the callback stack.
- Small control/configuration state in .bss.
- DMA output buffer remains app-owned and must satisfy the BSP's ordinary-SRAM DMA address validation; do not move it to .pool without verifying that the DMA driver accepts that region.
- USB ingress scratch remains platform-owned .pool memory when the USB route is enabled.

This is a placement hypothesis, not a confirmed linker result. The app must not place a DMA buffer into a region that fm1_audio_buffer_valid() rejects. The BSP check shown in fm1_audio.h accepts the ordinary SRAM range 0x01C00000..0x01C7FD50, not the separate POOL range at 0x01C20000? The POOL address range is inside the same broad SRAM address span only in some layouts, but the fixed linker map's POOL region begins at 0x01C20000 and extends to 0x01C74000; therefore address validation must be interpreted against the exact compiled address map and checked with a target test. Do not assume .pool is DMA-compatible solely because it is SRAM-mapped.

## 5. RAM-resident audio code constraint

plat.h defines PLAT_RAM_CODE as .app_ram on device builds. The linker collects .app_ram into .ram_text, a 32 KiB RAMTEXT region in the default map (or the packed SRAM budget). The platform comments explicitly state:
- RAM-resident audio code is intended to run outside XIP cache misses / while flash is busy.
- It may call only RAM-resident code (plus BSP RAM functions), and may not call through pointers.
- Compiler-generated helpers and out-of-line static helpers can break this rule even when the source appears simple.
- tools/ramcode.py checks the call graph/disassembly to arbitrary depth; exceptions require explicit build allow-list entries.
- Helpers used by RAM code must be inlined or themselves RAM-resident.

The current FM1UNE CI probe app_render() is not a DSP integration and does not establish that the portable DSP call graph is RAM-safe. A future audio integration must decide whether its complete real-time callback path needs RAM residency under the platform's flash-operation contract, annotate the full call closure appropriately, and pass the platform's RAM-code audit. Do not merely annotate the top-level callback and assume callees are safe.

## 6. Updated interpretation of the RAM estimate

The previous 25,112-byte subtotal is not evidence that the design exceeds the FM-1 RAM budget. Under the default fixed-region map it is smaller than the 96 KiB ordinary RAM region and much smaller than the separate 336 KiB pool region. However:
- ordinary .bss is shared with platform/application globals;
- .pool contains other large platform buffers, including optional USB ingress;
- DMA output buffer placement is constrained separately;
- stacks are separate fixed regions;
- RAM-resident code consumes the 32 KiB RAMTEXT region;
- packed layout changes all these capacity relationships;
- linker region capacity is not the same as free capacity after all objects are linked.

Therefore the only defensible conclusion is: the known DSP objects are not inherently too large for the published fixed memory map, but actual fit and placement remain unproven until an exact candidate ELF/map is produced.

## 7. Required target-probe outputs

The separate non-flashable target proof should emit:
1. sizeof and _Alignof for Fm1FirmwareRuntime, Fm1PitchDetectWorkspace and all audio blocks under the actual PI32v2 compiler.
2. Linker symbols and section sizes: _data_start/_data_end, _bss_start/_bss_end, _pool_start/_pool_end, _rt_start/_rt_end, _spare_start/_spare_end, plus stack boundaries.
3. Per-object placement report or map-file lines identifying each DSP object and DMA buffer.
4. Confirmation that fm1_audio_buffer_valid() accepts the selected DMA buffer and rejects any unsupported region.
5. tools/ramcode.py report for the complete app_render DSP call closure if RAM residency is required.
6. Exact selected ram_layout, APP_BLOCK, generated HALF_FRAMES/REND_FRAMES, APP_USB_ROUTE, and CPU1 flags.
7. No generated firmware package, app image, update loader, install or flash step.

## 8. Change control

This audit is documentation-only. No fm1-base or BSP source was changed. No FM1UNE product source, tests, target app config, CI workflow, PR, branch topology, release artifact, license or stock firmware changed. No target build, install, flash or hardware test was performed.
