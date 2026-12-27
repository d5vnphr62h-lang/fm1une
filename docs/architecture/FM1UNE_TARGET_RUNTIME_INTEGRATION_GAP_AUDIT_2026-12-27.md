# FM1UNE — Target Runtime Integration Gap Audit
**Date:** 2026-12-27  
**Status:** Source-inspected; target-integration gap confirmed  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Reviewed architecture branch:** `architecture/firmware-first-feature-parity-2026-12-20`  
**Scope:** Compare the CI PI32v2 bring-up probe with the portable FM Tune runtime and audio-input APIs. No product implementation or hardware operation.

## 1. Executive result

The repository has a real PI32v2 **isolated target probe**, but the probe is not an FM Tune firmware integration. It validates that the pinned platform/toolchain can build a minimal application and exercise selected platform callbacks. It does not compile, link, instantiate, or execute `Fm1FirmwareRuntime`, `Fm1AudioInput`, the YIN detector, the EQ, dynamics, pitch shifter, MIDI router, or the WebPlayer feature model.

Therefore:
- **Target toolchain/platform probe:** present.
- **FM Tune portable runtime target integration:** not demonstrated.
- **FM Tune live audio path on target:** not demonstrated.
- **Target runtime ownership/concurrency contract:** not implemented or demonstrated.
- **Physical FM-1 operation:** not proven by this source audit.

This corrects the older broad statement that no PI32v2 target build exists: an isolated target build does exist, but its evidence must not be generalized to the product runtime.

## 2. Exact probe source reviewed

Files and blob identities on `architecture/firmware-first-feature-parity-2026-12-20`:
- `.github/workflows/fm1-target-bringup.yml`: `5fed8fd2ff4aee8d354f70932e9b12232fc72c30`
- `ci/fm1-bringup/app.c`: `a7efe68dff954feec8b1e2089776e24b5354709c`
- `ci/fm1-bringup/app.h`: `78b3a572d5ac260d3924064f6c75eed0b2a6263c`
- `ci/fm1-bringup/fm1.toml`: `53c670ceb81f0bf5b14ab059d0b97d696250ea31`

### 2.1 What the probe actually does

- Builds two isolated profiles: silence and a low-level nominal 440 Hz triangle tone.
- Uses `app_render()` as the platform render callback. The callback writes either zero or the generated triangle into interleaved stereo output.
- Uses `app_input_only()` / `app_frame()` to poll the 27-key touch input, platform buttons and encoders. Key state is rendered as a visual key matrix.
- Displays CPU clock and probe render timing/xrun diagnostics.
- The workflow checks the linked ELF, section/symbol/disassembly reports and size report, with static stack analysis enabled.
- The workflow deliberately excludes firmware package, app binary and loader from retained artifacts and contains no install/flash step.

### 2.2 What the probe does not do

- It does not include or call any `fm1_*` DSP/runtime API.
- It does not create an `Fm1FirmwareRuntime` or `Fm1AudioInput`.
- It does not read USB Audio Class input, consume an audio-input ring, or write processed audio to a USB capture endpoint.
- It does not call the YIN detector or publish pitch estimates.
- It does not exercise EQ, dynamics, pitch shifting, pitch guard, sequence state or parameter updates.
- It does not implement the proposed analysis worker, immutable audio block transfer, command queue, parameter snapshot or telemetry snapshot.
- It does not route physical keys/buttons/encoders to FM Tune functions. It monitors and displays their state only; this is intentional for a probe and is not acceptable as product control mapping.
- It does not validate MIDI IN/OUT, BLE, presets, feature parity, or the WebPlayer interface model.

## 3. Integration boundary

The current architecture has three distinct layers which must not be conflated:

| Layer | Evidence available | What remains missing |
|---|---|---|
| PI32v2 platform probe | Isolated app build and probe callback source | Product runtime integration |
| Portable FM Tune C modules | Host-side source and tests, including runtime, audio-input session and YIN detector | Target compile/link and integration with actual platform callbacks |
| Browser WebPlayer | WASM/AudioWorklet implementation and browser tests | Equivalent target scheduling, memory and audio behaviour |

A passing probe build can establish platform/toolchain compatibility for the probe source only. It cannot establish that the portable runtime compiles under the target compiler, that all required functions are linked, or that its memory and execution cost fit the target.

## 4. Concrete missing integration contracts

### T1 — Audio input and render path
The target application needs an explicit path from the supported host-to-device USB Audio playback source into a bounded input block/ring, then into the FM Tune processing pipeline, and finally to the target output/capture path. The probe currently generates its own silence/tone and has no input source.

Required evidence:
- exact platform API and execution context for USB Audio playback/capture;
- block format, sample rate, channel order, Q23/float conversion and clipping rules;
- ring ownership, producer/consumer topology, overflow/underrun policy and generation handling;
- measured latency and asynchronous USB/audio-clock handling.

### T2 — Analysis scheduling
YIN analysis must not be copied wholesale into the hard audio render callback. The portable detector requires 8 KiB of caller-owned scratch (two 1024-float arrays). A future target integration must identify the analysis worker's owner, input-window lifetime, workspace owner, scheduling budget and result-publication protocol.

Required evidence:
- bounded immutable analysis window or block handoff;
- one owner per workspace, or independently allocated workspaces;
- explicit stale-generation rejection after source/format changes;
- measured worst-case analysis time and backlog behaviour on PI32v2.

### T3 — DSP runtime ownership
The same `Fm1FirmwareRuntime` object must not be mutated concurrently by audio, UI or MIDI contexts. The current probe does not instantiate it. Before integration, all mutating calls need a call-context map and one authoritative owner.

Required evidence:
- runtime initialization before publication;
- audio owner for live DSP state;
- block-boundary application of validated parameter/sequence snapshots;
- safe pitch-shifter initialization and sample-rate transition;
- no UI/MIDI direct writes into live DSP state.

### T4 — Control, MIDI and UI
The probe only samples and displays physical control state. It has no FM Tune control registry or MIDI router. Product integration must map every supported physical key/button/encoder to a meaningful, tested operation, preserve all 27 musical keys, and expose every applicable feature on the 240×240 interface.

Required evidence:
- complete control-to-action/parameter table;
- page/navigation and selected-parameter behaviour;
- MIDI source ownership, echo prevention, Note Off priority, disconnect cleanup and resynchronization;
- physical and automated tests for each mapping.

### T5 — Timing and memory
Probe timing is useful only for the probe callback. It is not a measurement of FM Tune DSP WCET. Likewise, the probe's `sizes.json` and ELF are not a memory profile for an image that does not link the FM Tune runtime.

Required evidence:
- product-integrated target ELF and linker map;
- exact `sizeof` and section placement for runtime, workspaces, rings and snapshots;
- audio/control/system stack measurements and RAM high-water;
- hot-code and callee placement evidence;
- per-stage and whole-block worst-case timing under USB/MIDI/UI load;
- DMA late/overrun and input ring drop/underrun measurements.

## 5. Target integration gate proposal

Do not change the existing probe into a product app in place. Keep it as a stable platform baseline. Create a separate product-integration candidate after the source inventory and ownership contract are approved.

Suggested staged proof:
1. **T0 — Compile-only runtime integration:** link the portable runtime and detector into a separate target candidate; no audio execution yet. Retain ELF, map, symbol and disassembly evidence.
2. **T1 — Deterministic local render:** run a bounded test source through the DSP in the render callback with no USB ingress; prove format conversion, clipping and timing.
3. **T2 — Host USB Audio ingress/egress:** connect the actual platform USB audio path, ring ownership and generation handling; no pitch analysis in the hard callback.
4. **T3 — Analysis worker:** add bounded YIN window handoff, workspace ownership and pitch-result publication.
5. **T4 — Control and MIDI handoff:** add parameter/sequence snapshots and MIDI/control routing with priority and resync tests.
6. **T5 — Full UI/feature parity:** map all physical controls and implement the complete reachable 240×240 FM Tune interface.
7. **T6 — Target performance and hardware validation:** run timing, RAM, audio, control, USB and MIDI tests on hardware only after explicit owner authorization and the separate backup/recovery gate.

This is a proposed proof sequence, not approval to implement, flash or change the current probe.

## 6. Evidence classification

| Claim | Classification |
|---|---|
| Isolated PI32v2 probe source exists | SOURCE-INSPECTED |
| Probe has silence and synthetic tone profiles | SOURCE-INSPECTED |
| Probe monitors keys/buttons/encoders | SOURCE-INSPECTED |
| Probe invokes FM Tune DSP/runtime | FALSE — no such calls in reviewed probe source |
| Probe proves FM Tune target compile/link | NOT PROVEN |
| Probe proves USB audio ingress/egress | NOT PROVEN |
| Probe proves pitch-analysis scheduling | NOT PROVEN |
| Probe proves runtime concurrency safety | NOT PROVEN |
| Probe proves full physical control mapping | NOT PROVEN |
| Probe proves FM Tune target WCET/RAM fit | NOT PROVEN |
| Probe proves physical FM-1 behaviour | NOT PROVEN |

## 7. Disposition and change control

The isolated probe should remain a separate platform/toolchain baseline. The next product step is a distinct, minimal target integration candidate that links the portable runtime and records exact target evidence without introducing unmeasured concurrency or changing the probe.

No product source was changed in this audit. No PR was created or merged. No firmware package was installed or flashed. No licence, stock firmware or hardware state was changed.
