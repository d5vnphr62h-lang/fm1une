# FM1UNE — Firmware-first execution roadmap
**Date:** 2026-12-27  
**Status:** Engineering roadmap / proposal — not implementation authorization  
**Repository:** d5vnphr62h-lang/fm1une

## 1. Purpose

Native FM-1 firmware is the primary product and source of truth for real-time behaviour. The WebPlayer remains a capable companion for editing, configuration, diagnostics and development, and must reflect the firmware's canonical parameter and behaviour contracts.

Reuse portable C DSP/runtime components where appropriate. Browser facilities (WebAudio, AudioWorklet scheduling, DOM/UI, browser storage and browser MIDI) are not firmware components; replace them with defined FM-1 platform adapters or retain them deliberately as companion-only functionality.

This is a sequencing and verification plan. It does not authorize implementation, merges, deployment, firmware flashing, stock-firmware modification or license changes.

## 2. Scope and invariants

- Target: actual FM-1 / PI32v2. Pin board revision, SDK, BSP, toolchain, linker and recovery assumptions before making target claims.
- Display: 240×240 landscape. Every physical control and all 27 keys require an explicit, meaningful and tested mapping.
- Storage: internal memory only; no SD dependency. Maximum 16 preset slots; slots 1–13 protected, slots 14–16 reserved for extensions.
- Preserve useful WebPlayer behaviour, tests, MIDI/audio contracts and DSP discoveries. Do not silently change acceptance semantics.
- Keep FM1UNE separate from Moog Modeler 55 and Roland S-760.
- Host, WASM and emulator results are not physical-hardware proof.
- No implementation or hardware operation without explicit owner authorization.

## 3. Canonical architecture

### Audio and analysis

Audio ingress → bounded F0 analysis → voicing/confidence → pitch guard and quantization → pitch-ratio slew → pitch shifter → EQ → dynamics → output protection → monitor / processed output / record bus.

Pitch analysis must not execute unbounded work inside a hard real-time audio interrupt/callback. Results need a sequence or timestamp, a maximum-age policy and safe publication to the audio owner. Define behaviour for missing, stale and low-confidence estimates.

### Control and ownership

MIDI, physical keys, encoders, function buttons and UI publish bounded commands to the runtime's owning task. They must not concurrently mutate DSP state. The audio task exclusively owns live DSP state; parameter updates and snapshots cross task boundaries through explicit queues or equivalent synchronization. SPSC is valid only with exactly one producer and one consumer.

## 4. Six execution work blocks

### A — Baseline, inventory and evidence register

A is divided into three explicit preparation gates. This resolves the separate F0/F1 naming used in the earlier roadmap and in the later F0/F1 proposal without changing the six-block A–F execution structure.

1. **A0 — Repository and evidence baseline:** pin repository, branch, exact HEAD, relevant PR heads, CI run IDs, SDK/BSP/toolchain revisions and build flags. Record source, test and artifact identities.
2. **A1 — WebPlayer and firmware feature inventory:** build a feature matrix covering implemented and verified; implemented but requiring re-verification; missing; platform-dependent; companion-only. Map each feature to source, portable C/service owner, firmware destination, UI/control access, persistence and tests.
3. **A1 — Runtime ownership inventory:** record mutable runtime state, producer/consumer topology, buffer lifetimes, reset/configuration lifecycle, memory ownership and concurrency assumptions.
4. **A2 — Hardware and recovery baseline:** record FM-1 board/revision facts, stock firmware baseline, observable controls/peripherals and a credible non-writing recovery/rollback procedure. Separate source-documented facts from physical observations. No firmware write is part of A2.
5. Link every claim to source revision, fixture, command, CI run or hardware record. Mark missing facts explicitly rather than inferring them.

**Known inventory to preserve and verify**
- Portable C candidates already identified: pitch quantization, pitch guard/confidence hysteresis, pitch-ratio slew, dual-head pitch shifter, EQ, dynamics and sequence behaviour. Reconfirm exact source and tests at the pinned baseline.
- **YIN/F0 status is an inventory question, not an assumption:** inspect the exact C and JavaScript sources and test history to establish which detector stages are already portable, which exist only in the WebPlayer worklet, and whether C/WASM numerical parity is already proven. Do not duplicate or rewrite an existing portable implementation.
- Web-only features requiring a firmware decision or equivalent: output gain/peak ceiling and character effects.
- Native FM-1 audio ingress, routing, complete physical UI mapping and persistent preset implementation are not established merely by the portable host scaffold.

**Exit gate:** A0/A1/A2 evidence is reviewable; every feature and physical control has an explicit status, owner, destination and dependency; hardware/recovery unknowns remain visible; no unsupported firmware-ready claim remains. F0 hardware/recovery facts are a prerequisite to any later firmware-write/flash authorization. Source-only inventory work may proceed while physical facts are being collected.

### B — FM-1 platform bring-up

1. Pin and verify actual FM-1 target toolchain, SDK, BSP, linker configuration and build environment.
2. Establish a minimal target application independently of the DSP port.
3. Produce and inspect target ELF/package, linker map, sections, symbols and relevant disassembly.
4. Measure available SRAM after platform reservations, stacks, DMA buffers and application allocations. Nominal SoC SRAM is not free application RAM.
5. Bring up audio in stages: DMA/ALNK0 silence, deterministic tone, USB playback, capture, full duplex, refill and underrun tests.
6. Measure clock, actual sample rate, DMA quantum, scheduling margin and long-run stability on target.

**Current evidence correction:** the isolated PI32v2 bring-up probe has B1 PASS evidence for compile/link, section/symbol reporting, configured static stack analysis and division-helper scan. This is evidence for that isolated probe only; the FM Tune DSP/runtime is not linked. Earlier upstream template evidence remains distinct. B2–B6 physical stages remain NOT-RUN / HARDWARE-PENDING; the read-only CPU-clock diagnostic build is preparation, not a physical clock observation.

**Exit gate:** reproducible target build and raw platform/audio evidence tied to exact source and toolchain identities. An upstream template/BSP build or isolated probe is not FM1UNE DSP/runtime target proof.

### C — Portable DSP, F0 detection and numerical parity

1. Preserve and re-verify existing portable C modules before changing behaviour.
2. Resolve the A1 detector inventory first: identify the exact portable C and WebPlayer YIN/F0 implementations, their responsibilities, test coverage and parity status. Only port the genuinely browser-only stages to portable C; do not create a duplicate detector or assume that a JS implementation is the only existing implementation.
3. Where a portable C F0 detector or required stages are missing, implement bounded-memory and bounded-execution behaviour. Initial acceptance baseline: 65–1000 Hz, N=2048, minimum 2.75 cycles, bounded lag search and explicit confidence/voicing output.
4. Retain RMS fixtures 0.0020, 0.0025 and 0.0030 with explicit expected outcomes. Do not silently substitute the current WebPlayer RMS gate of 0.008.
5. Build deterministic C/WASM fixtures for silence, noise, sine fundamentals, range boundaries, harmonics, vocal-like signals, transients, octave errors, fast pitch movement and confidence loss/recovery.
6. Define numeric tolerances by output and prove C/WASM parity on identical fixtures.
7. Run F0 analysis in a bounded worker/task separate from the hard audio path. Define safe input-window transfer, sequence/timestamp, stale-result policy and fallback behaviour.
8. Document ownership/lifetime of persistent and scratch buffers. The existing 4096-float pitch-shifter buffer is 16 KiB; do not overlay it with live analysis or feedback state without lifetime proof.

**Exit gate:** portable C F0 detector, fixture coverage, numerical parity, bounded analysis scheduling and explicit memory ownership proven.

### D — Firmware runtime and audio integration

1. Define runtime lifecycle/API: init, reset, configure, process, events, snapshots, start and stop.
2. Enforce single-owner DSP state and bounded command/snapshot exchange.
3. Integrate the portable DSP chain with native FM-1 audio ingress and output.
4. Keep coefficient/configuration work out of the per-sample hot path where possible. Investigate dirty-parameter updates and coefficient precomputation for EQ/dynamics.
5. Profile target costs of dynamics log/power operations, pitch-shifter interpolation/trigonometry and four-band biquad processing.
6. Define monitor, bypass, processed output and record-bus semantics. Bypass must be a click-safe signal route, not merely a UI flag.
7. Test start/stop, disconnect/reconnect, input loss, preset changes, stale pitch, overload and underrun behaviour.
8. Add stereo routing only after mono correction is stable: mono vocal correction, stereo output and separately budgeted stereo wet-effect return. Reverb is later, resource-profiled scope, not a prerequisite for the base chain.

**Exit gate:** measured full-chain target execution fits the actual audio deadline with documented margin; routing, lifecycle and failure behaviour pass; underruns and clipping are accounted for.

### E — MIDI, physical controls, display and presets

1. Preserve source-aware MIDI note ownership, note-off correctness, panic/all-notes-off handling, echo prevention and resynchronization.
2. Define separate USB and BLE transport adapters; do not assume identical timing or lifecycle behaviour.
3. Give every physical key, encoder/knob and function button an explicit action/parameter mapping, range, units, acceleration/quantization and test. The 27-key keyboard remains musical, not an undocumented menu shortcut.
4. Define canonical parameter IDs and shared firmware/WebPlayer semantics: range, unit, default, quantization, reset, bypass and preset persistence.
5. Implement a legible 240×240 landscape UI showing detected/target note, frequency, cents, confidence, input level/clipping, scale/key, preset, monitor/bypass and status/errors as appropriate.
6. Implement internal-memory presets with versioned schema, CRC/integrity validation, atomic save, corruption recovery, power-loss behaviour and migration policy. Preserve slots 1–13; use only 14–16 for extensions unless separately approved.

**Exit gate:** all physical controls have tested meaningful functions; MIDI/state contracts pass; preset save/load/recovery verified against storage constraints.

### F — Package, simulator, emulator, CI and hardware validation

1. Build the actual PI32v2 package with pinned toolchain/SDK/BSP. Record source HEAD, flags, map, symbols, package hash and manifest.
2. Build a WASM simulator from the same portable C source with simulated FM-1 HAL boundaries. Use it for deterministic DSP, event and routing tests; it is not hardware proof.
3. Keep simulator/emulator evidence stages distinct:
   - **V1:** compile the app/simulated HAL to WASM and run it in the pinned FM-1 browser emulator. This is simulated app behaviour, not native target-package execution.
   - **V2:** independently build and audit the native PI32v2 target package, including source/toolchain identity, ELF/map/sections/symbols, resource budgets and package hash.
   - **V3:** execute the actual native .fwsc package only if a compatible emulator demonstrably supports that package format. At the currently pinned fm1-emu baseline, V3 is BLOCKED: it loads app.wasm and does not execute .fwsc. A WASM pass, package parser or checksum check must not be reported as .fwsc execution.
4. Require same-commit CI evidence for host tests, C/WASM parity, WASM build/tests, target compile/package, static/security checks and supported simulator/emulator tests. Record V1 and V2 as separate artifacts; matching source identity does not make them the same binary.
5. Conduct physical FM-1 validation only after separate explicit owner authorization and a reviewed pre-flash/rollback plan. Record board revision, stock baseline/backup, package hash, test conditions and results.

**Hardware coverage:** boot/recovery; display; every key/control; USB and BLE MIDI where supported; audio ingress/output; pitch tracking/correction; EQ/dynamics; monitor/bypass; reconnect/failure paths; long-duration stability; measured CPU/RAM/DMA use and underruns.

**Verification ladder and exit gate:** use the shared FM-1 stages V0–V4: V0 native portable-C/host tests; V1 WASM app in fm1-emu; V2 native PI32v2 target build/package audit; V3 actual .fwsc execution only when a compatible emulator exists (currently BLOCKED/NOT SUPPORTED); V4 physical FM-1 validation. V1 and V2 must be tied to the same source/configuration and canonical vectors where comparable, but are different binaries and do not prove one another. Package, simulator and CI evidence must be tied to exact source identities. Hardware remains HARDWARE-PENDING until physical tests are actually completed.

## 5. Dependency order

A0/A1/A2 → (B and C in parallel, subject to their own entry criteria) → D → E → F.

- A1 source-backed feature inventory can be prepared before all physical A2 observations are available.
- A2 hardware identity and credible recovery/rollback evidence must be complete before any proposed firmware write/flash or physical test that could alter device state. Such operations still require separate explicit authorization.
- B platform work and C portable-DSP inventory/contract work may proceed independently once their inputs are pinned. The isolated B1 probe is not a substitute for FM Tune runtime integration.
- D requires the applicable B and C gates. E depends on a stable integrated runtime and canonical parameter contract.
- F preparation (CI, simulator and package audit tooling) may begin earlier, but final acceptance cannot bypass D or E. V3 remains blocked until genuine .fwsc execution support is demonstrated.

## 6. Evidence vocabulary

Use these labels consistently and attach exact source identity:

- SOURCE-READ — source inspected; no execution claim.
- HOST-CI-PROVEN — host test passed on the recorded commit and CI run.
- WASM-CI-PROVEN — WASM build/test passed on the recorded commit and CI run.
- TARGET-BUILD-PROVEN — actual PI32v2 target build/package succeeded; not proof of hardware operation.
- WASM-SIMULATED — identified app.wasm passed named simulated checks in the specified emulator; not native package execution or hardware proof.
- TARGET-BUILD-PROVEN — actual PI32v2 target build/package succeeded; not proof of hardware operation.
- PACKAGE-AUDITED — native package identity/contents were inspected; not execution proof.
- EMULATOR-PROVEN — use only when the identified native package format is genuinely executed by the named emulator and named checks pass. Do not apply to the current app.wasm-only fm1-emu path.
- HARDWARE-PROVEN — physical FM-1 test performed and recorded under stated conditions.
- MATHEMATISCH ONDERBOUWD — calculation/estimate only; not a measurement.
- UNVERIFIED — evidence missing or insufficient.
- HARDWARE-PENDING — requires physical validation.

A passing test is valid only for its recorded commit, configuration, fixture and environment. Do not transfer a result to a different HEAD without rerunning or demonstrating equivalence.

## 7. Priority risks

**P0 — blocks integration/acceptance**
- Exact portable C versus WebPlayer YIN/F0 implementation boundary and parity status must be resolved from source; implement only missing portable stages.
- Browser YIN currently runs synchronously in AudioWorklet; do not copy this scheduling model into an MCU audio interrupt.
- The current pinned fm1-emu does not execute native .fwsc; V3 remains blocked.
- Runtime concurrency/ownership is not yet enforced by a verified native task/HAL schedule.
- Actual target DMA quantum, WCET, clock/sample-rate model and deadline margin are not established.
- Native FM-1 audio ingress/output integration and available RAM/DMA budget are not proven.

**P1 — close before release**
- Pitch quality and confidence behaviour under target optimization.
- MIDI note ownership, echo and reconnect edge cases.
- Preset corruption, interrupted writes and migration behaviour.
- Consistent monitor, processed-output and record-bus meter semantics.

**P2 — later scope**
- Stereo reverb/character effects and their RAM/WCET cost, after the base chain is proven.

## 8. Immediate execution sequence

1. Complete A0/A1: pin the exact source baseline and create the complete source-backed WebPlayer/firmware feature and physical-control inventory. Record YIN/F0 implementation boundaries rather than assuming them.
2. Complete A2: document physical hardware identity, stock baseline and independently reviewed non-writing recovery/rollback facts. Keep unknowns explicit.
3. Prepare/close B using the existing B0–B6 proof plan; carry forward the isolated B1 PASS without upgrading it to FM Tune runtime or hardware proof.
4. Execute C only after the detector inventory is resolved: preserve existing portable C, implement missing F0 stages, and add/verify agreed fixtures and C/WASM parity.
5. Close B and C independently with exact-HEAD evidence.
6. Execute D: integrate runtime and native audio route under measured real-time constraints.
7. Execute E: complete physical-control mappings, display and preset persistence.
8. Execute F: separate V0/V1/V2 evidence, mark V3 BLOCKED until .fwsc execution is genuinely supported, and perform V4 hardware validation only with separate explicit authorization and an approved rollback plan.

## 9. Governance and non-authorizations

This roadmap does not authorize:
- merging any PR or changing main;
- implementation branch changes beyond this explicitly scoped documentation action;
- firmware flashing or changing stock firmware;
- deployment, release publication or hardware experiments;
- license changes;
- destructive edits, overwrites or deletions;
- claims of physical FM-1 compatibility without physical evidence.

Any such action requires explicit owner approval. This is a planning and verification artifact, not release approval.
