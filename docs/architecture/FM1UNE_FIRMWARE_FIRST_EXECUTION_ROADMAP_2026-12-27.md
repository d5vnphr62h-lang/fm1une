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

1. Pin repository, branch, exact HEAD, relevant PR heads, CI run IDs, SDK/BSP/toolchain revisions and build flags.
2. Build a feature matrix: implemented and verified; implemented but requiring re-verification; missing; platform-dependent; companion-only.
3. Record runtime ownership, producer/consumer topology, buffer lifetimes, reset/configuration lifecycle and memory ownership.
4. Link every claim to source revision, fixture, command, CI run or hardware record.

**Known inventory to preserve and verify**
- Portable C: pitch quantization, pitch guard/confidence hysteresis, pitch-ratio slew, dual-head pitch shifter, EQ, dynamics and sequence behaviour.
- Browser-only: YIN/F0 estimator in the WebPlayer worklet.
- Web-only features requiring a firmware decision or equivalent: output gain/peak ceiling and character effects.
- Native FM-1 audio ingress, routing, physical UI mapping and persistent preset implementation are not established by the portable host scaffold.

**Exit gate:** exact baseline and feature matrix reviewable; every feature has evidence status and dependencies; no unsupported firmware-ready claim remains.

### B — FM-1 platform bring-up

1. Pin and verify actual FM-1 target toolchain, SDK, BSP, linker configuration and build environment.
2. Establish a minimal target application independently of the DSP port.
3. Produce and inspect target ELF/package, linker map, sections, symbols and relevant disassembly.
4. Measure available SRAM after platform reservations, stacks, DMA buffers and application allocations. Nominal SoC SRAM is not free application RAM.
5. Bring up audio in stages: DMA/ALNK0 silence, deterministic tone, USB playback, capture, full duplex, refill and underrun tests.
6. Measure clock, actual sample rate, DMA quantum, scheduling margin and long-run stability on target.

**Exit gate:** reproducible target build and raw platform/audio evidence tied to exact source and toolchain identities. An upstream template/BSP build is not FM1UNE target proof.

### C — Portable DSP, F0 detection and numerical parity

1. Preserve and re-verify existing portable C modules before changing behaviour.
2. Port browser YIN/F0 estimation to portable C with bounded memory and execution. Initial acceptance baseline: 65–1000 Hz, N=2048, minimum 2.75 cycles, bounded lag search and explicit confidence/voicing output.
3. Retain RMS fixtures 0.0020, 0.0025 and 0.0030 with explicit expected outcomes. Do not silently substitute the current WebPlayer RMS gate of 0.008.
4. Build deterministic C/WASM fixtures for silence, noise, sine fundamentals, range boundaries, harmonics, vocal-like signals, transients, octave errors, fast pitch movement and confidence loss/recovery.
5. Define numeric tolerances by output and prove C/WASM parity on identical fixtures.
6. Run F0 analysis in a bounded worker/task separate from the hard audio path. Define safe input-window transfer, sequence/timestamp, stale-result policy and fallback behaviour.
7. Document ownership/lifetime of persistent and scratch buffers. The existing 4096-float pitch-shifter buffer is 16 KiB; do not overlay it with live analysis or feedback state without lifetime proof.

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
3. Run the exact firmware package in the FM-1 emulator where supported. Record the .fwsc hash and separately report boot, display, input, MIDI, audio, preset and recovery coverage.
4. Require same-commit CI evidence for host tests, C/WASM parity, WASM build/tests, target compile/package, static/security checks, emulator tests and artifact verification.
5. Conduct physical FM-1 validation only after separate explicit owner authorization and a reviewed pre-flash/rollback plan. Record board revision, stock baseline/backup, package hash, test conditions and results.

**Hardware coverage:** boot/recovery; display; every key/control; USB and BLE MIDI where supported; audio ingress/output; pitch tracking/correction; EQ/dynamics; monitor/bypass; reconnect/failure paths; long-duration stability; measured CPU/RAM/DMA use and underruns.

**Exit gate:** package, simulator, emulator and CI results tied to the same exact source identity. Hardware remains HARDWARE-PENDING until physical tests are actually completed.

## 5. Dependency order

A → (B and C in parallel) → D → (E and F).

B and C may proceed independently after A establishes the baseline. D requires both platform and DSP gates. E and F depend on a stable integrated runtime. Packaging/emulator preparation may begin earlier, but final acceptance cannot bypass D or E.

## 6. Evidence vocabulary

Use these labels consistently and attach exact source identity:

- SOURCE-READ — source inspected; no execution claim.
- HOST-CI-PROVEN — host test passed on the recorded commit and CI run.
- WASM-CI-PROVEN — WASM build/test passed on the recorded commit and CI run.
- TARGET-BUILD-PROVEN — actual PI32v2 target build/package succeeded; not proof of hardware operation.
- EMULATOR-PROVEN — identified package passed named emulator checks.
- HARDWARE-PROVEN — physical FM-1 test performed and recorded under stated conditions.
- MATHEMATISCH ONDERBOUWD — calculation/estimate only; not a measurement.
- UNVERIFIED — evidence missing or insufficient.
- HARDWARE-PENDING — requires physical validation.

A passing test is valid only for its recorded commit, configuration, fixture and environment. Do not transfer a result to a different HEAD without rerunning or demonstrating equivalence.

## 7. Priority risks

**P0 — blocks integration/acceptance**
- Portable C YIN/F0 implementation and parity contract are missing.
- Browser YIN currently runs synchronously in AudioWorklet; do not copy this scheduling model into an MCU audio interrupt.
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

1. Complete A: pin exact baseline and publish feature/evidence register.
2. Prepare B: verify toolchain/BSP and establish minimal target build path.
3. Execute C: port YIN/F0 and add agreed fixtures and C/WASM parity tests.
4. Close B and C independently with evidence.
5. Execute D: integrate runtime and native audio route under measured real-time constraints.
6. Execute E: complete physical-control mappings, display and preset persistence.
7. Execute F: same-commit package, simulator, emulator, CI and—only with separate authorization—hardware validation.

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
