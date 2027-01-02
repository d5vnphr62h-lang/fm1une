# FM Tune / FM1UNE — full repository and Interspecs applicability audit

**Audit date:** 2027-01-02  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Main baseline:** `5234384030888fe8ec7c127a6da5972d382341a0`  
**Related specification repository:** `d5vnphr62h-lang/fm1-interop-specs`  
**Interspecs baseline reviewed:** `bab2aa2cd9e2d96e60b7646f365846cc4baa2e08`  
**Interspecs central validation candidate:** PR #19, head `cc557b87e349970f33017159a24d79d98c337637`  
**Status:** source/repository/CI audit and implementation roadmap. No merge, firmware flash, release, or hardware acceptance is performed or implied.

## 1. Executive conclusion

FM1UNE has a substantial portable DSP and WebPlayer foundation. The next bottleneck is no longer simply adding DSP primitives. It is making the WebPlayer, portable firmware runtime, MIDI adapters and physical UI converge on one explicit state/control contract without pretending that the FM-1 hardware interfaces are already proven.

The project boundary remains:

1. **WebPlayer:** primary functional reference for feature behaviour, audio UX, parameter interaction and visible state.
2. **Portable C11 DSP/runtime:** shared implementation of musical and audio behaviour where source and tests prove parity.
3. **FM-1 firmware/platform adapter:** target integration, audio/MIDI/display/storage drivers and physical acceptance; currently incomplete.
4. **Native iOS host:** a transport bridge and host capability layer, not an AUv3 plug-in and not a substitute for the WebPlayer.
5. **Interspecs:** reusable transport, test-method and evidence contracts only. It is not a shared runtime dependency and does not own FM Tune product mappings or DSP semantics.

**Primary recommendation:** continue with the WebPlayer and firmware together, using the portable DSP as the shared behaviour core. Prioritize MIDI routing and state synchronization, then connect the portable UI controller to an owner-reviewed registry. Keep target-HAL and physical acceptance as separate gates.

## 2. Scope and evidence method

The FM1UNE default-branch tree at the baseline contains 130 entries across:
- WebPlayer app, styles, HTML, AudioWorklet, chain planner and live voice controller;
- portable C DSP headers, implementations and native tests;
- portable firmware runtime and audio-input model with tests;
- preset/sequence schemas and validation;
- build, CI, CodeQL, Pages and isolated target bring-up workflows;
- product, parity, hardware, DSP budget, memory-lifetime and roadmap documentation;
- benchmark fixtures, runner, report schema and sanitizer runner.

The audit inspected the complete repository tree, product/architecture/roadmap documentation, WebPlayer MIDI and audio control paths, portable runtime and audio-input interfaces, DSP public headers, Makefile, CI workflows, current open PR metadata/diffs and exact-head workflow runs. The Interspecs review covered its current main tree, v0.3 contract and v0.2 historical contract, transport profiles, concurrency rules, measurement plan, test matrix, mapping/evidence model, PR #19 central catalogue and current FM1UNE source-review entry.

Evidence classes used here:
- **MAIN-CI:** workflow passed on the exact current main commit.
- **PR-CI:** workflow passed on the exact named Draft PR head; code is not thereby integrated into main.
- **SOURCE-REVIEWED:** source/docs inspected; not a runtime or hardware result.
- **FIXTURE-TESTED:** synthetic vectors/reference models passed; not production adapter conformance.
- **TARGET-PROBE:** isolated target build evidence; not a full product firmware image or physical run.
- **NOT-RUN / UNVERIFIED:** no qualifying evidence found.

## 3. FM1UNE main — findings by subsystem

### 3.1 WebPlayer and audio path

**Present on main**
- Responsive FM-1-style landscape WebPlayer and a 27-note virtual keyboard (16 white and 11 black keys).
- Microphone/file input, AudioWorklet processing, live pitch/meter display, monitor and bypass controls.
- Preset selection, factory/user preset handling, page-based parameter controls and sequence UI.
- Shared C DSP loaded through WebAssembly for the supported common DSP functions.
- Input-chain planning and live voice controller modules with their own Node tests.

**Limits**
- The WebPlayer's 27-key model is a logical musical keyboard. It is not evidence of the physical FM-1 key-to-note map. The 27 musical keys must remain musical input; do not repurpose them for UI navigation.
- Browser audio capture and Web MIDI are host capabilities. They are not equivalent to an FM-1 audio input or a native OS MIDI path.
- Output level/peak protection and some character processing remain browser-side; the parity matrix must remain the source of truth for what is actually shared.
- ARP is explicitly not implemented. ECHO/LFO page labels do not establish dedicated echo/LFO DSP. Sequence FX punch markers are metadata, not implemented effects.
- Presets stored through browser local storage are not proof of persistent FM-1 internal-memory slots.
- Real-singing quality, formant preservation, transient behaviour and end-to-end mobile latency still require recorded/physical acceptance.

**Action:** retain the WebPlayer as the behaviour and UX reference, but make each visible feature report one of: implemented in shared DSP, WebPlayer-only, host-dependent, not implemented, or hardware-unverified. Do not infer firmware parity from a visible control.

### 3.2 Portable DSP and numerical parity

**Present on main**
- Pitch quantization and pitch-slew primitives.
- YIN-style pitch detector with caller-provided scratch arrays.
- Dual-head pitch shifter.
- Input dynamics (input gain, high-pass, gate and compressor).
- Four-band EQ.
- Sequence timing, sanitization, step advancement and tie/rest resolution.
- WASM wrappers and native tests for the supported shared functions.

**Risks and boundaries**
- A passing native C/WASM test proves the tested numerical/ABI path, not target WCET, RAM fit, audio DMA safety or physical sound quality.
- The pitch-shifter has a fixed 4096-float delay-line buffer (16 KiB for 32-bit float). The runtime also owns sequence, EQ, dynamics and pitch state. The pitch detector workspace is separately caller-owned. A target memory budget must account for all simultaneously live objects, DMA buffers, stacks and platform reservations.
- Runtime APIs and DSP primitives do not by themselves establish where a target calls them, how often coefficient configuration runs, or whether the target callback is allocation-free.
- The C sequence core supports up to 32 steps; the current WebPlayer UI maps its visible length control to 1–16 steps. Keep this as a deliberate product/UI limit unless the WebPlayer is intentionally expanded.
- The Worklet and firmware need matching parameter conversion and update timing, not just matching C function names.

**Action:** maintain one numerical core; add target-specific timing/memory proof only after the actual firmware adapter and callback are connected. Parameter-derived coefficients should be prepared off the hard realtime path and published at a defined block boundary where the target integration requires it.

### 3.3 Firmware and platform boundary

**Present on main**
- Portable firmware runtime for pitch guard/detection, pitch ratio/shifting, dynamics, EQ and sequence control.
- Portable audio-input session model with source, format, generation, discontinuity and dropped-block diagnostics.
- The audio-input model explicitly documents that it is not thread-safe and requires serialized control-plane mutation plus immutable snapshots for the realtime consumer.

**Not present/proven on main**
- A complete vendor-SDK FM-1 application that links the full FM Tune DSP/runtime.
- Verified FM-1 audio input/output integration, DMA callback, codec/USB audio driver and full runtime scheduling.
- Production USB-MIDI/BLE-MIDI target adapter and verified physical key/encoder/button/display map.
- Product parameter registry and a connected UI-to-firmware service.
- Device persistent preset storage implementation and tested recovery/update path.

**Target CI qualification**
The current target workflow is an isolated PI32v2 silence/tone probe. Its workflow explicitly stages a small bring-up app and excludes `dsp-core` and `Fm1FirmwareRuntime`. It is useful platform/toolchain evidence, but it is not a full FM Tune target image, not a live vocal DSP test and not a flashable package.

**Action:** keep the isolated probe separate. The next target milestone is a full product build that links the real portable runtime, with a linker map, exact ELF/package SHA-256, memory accounting, callback timing and audio I/O evidence. No physical flash is implied.

### 3.4 MIDI on main

The current main WebPlayer requests Web MIDI with `sysex:false`, attaches the same handler to every enumerated input, and automatically chooses the first enumerated output. It accepts channel 1 only (zero-based channel 0), handles Note On/Off and selected CCs, and sends WebPlayer key/CC output through the selected output.

This is still a prototype boundary:
- no explicit input/output chooser or stable selected-port identity;
- all-input fan-in without robust source arbitration;
- automatic first-output selection;
- no complete reconnect/session-generation/state-sync contract;
- no production physical FM-1 mapping;
- no SysEx transport or parser adoption;
- no dedicated main-branch Web MIDI adapter test suite.

The current `docs/MIDI_PROTOCOL.md` is a project-specific CC proposal, not stock FM-1 firmware behaviour. Its mapping table and `web-player/app.js` constants must be reconciled before the mapping is treated as normative. CC 20–25 cover the core pitch controls; the app declares additional controls including CC 30–37, while the protocol document's table is not a complete matching inventory. The app also keeps the custom pentatonic scale local rather than transmitting a value outside the documented CC 21 subset.

**Action:** treat MIDI as two related but distinct tasks:
1. transport/port/source lifecycle and safe note ownership;
2. project-specific CC-to-parameter semantics.
Do not freeze physical control IDs or stock firmware mappings without captured traces for an exact firmware identity.

### 3.5 UI controller and parameter/state contract

PR #72 adds a useful portable C state machine, but it is not on main and does not supply a product parameter registry, physical event IDs, display HAL or production service integration. PR #73 correctly identifies this gap. PR #74's feature inventory is evidence-backed but its parameter candidates are not a frozen registry. PR #75 is a logical state synchronization proposal, not a selected wire format or implementation.

**Action:** build a single owner-reviewed registry before connecting the controller. Each parameter record must define:
- stable symbolic ID and schema/version;
- authoritative owner and capability/availability;
- unit, minimum, maximum, default and discrete/continuous semantics;
- UI control and page binding;
- DSP setter and conversion/scaling function;
- MIDI mapping status, channel and direction where applicable;
- persistence owner and scope;
- safe update policy and realtime application boundary;
- provenance and test evidence.

Separate DSP parameters from preset metadata, transport commands, telemetry and capability flags. Do not force algorithm, preset identity, feedback toggle, transport or endpoint selection into the same field model as continuous DSP parameters.

### 3.6 Presets, sequence and persistence

- Factory and user preset data are validated through project-local schemas and scripts.
- Browser user presets use browser storage. This is not device persistence.
- Sequence schema/runtime exists, with a 32-step portable C maximum; WebPlayer currently exposes a 16-step control mapping.
- FX punch identifiers are currently metadata markers and must not be presented as active DSP effects.
- Interspecs' generic message/reassembly proposal is not a preset-bank format and must not be substituted for the FM1UNE preset schema.

**Action:** retain project-local preset schemas. Define firmware storage separately against the real FM-1 internal-memory constraints and test atomic save/load, corruption recovery and version migration before claiming persistence.

## 4. Current main CI and target evidence

Baseline main: `5234384030888fe8ec7c127a6da5972d382341a0`.

| Workflow | Run | Result | Scope |
|---|---:|---|---|
| FM1U WebPlayer CI | 52971724277 | PASS | Native C tests, WASM build/parity, WebPlayer tests and sanitizers as defined by workflow |
| CodeQL security and static analysis | 52971724320 | PASS | Static/security analysis on exact main |
| FM-1 isolated target bring-up | 52971724294 | PASS | Isolated PI32v2 silence/tone probe only |
| Pages preview | 52971724313 | PASS | WebPlayer preview deployment workflow |

Other target workflow runs associated with the same push were cancelled by concurrency; they are not failures and must not be counted as additional evidence.

No physical FM-1 validation is claimed by this audit.

## 5. Open FM1UNE PR topology and exact-head evidence

All PRs below were open Drafts at the audit check unless otherwise stated. Their CI results apply to the exact PR head, not to main and not to a merged product.

| PR | Head | Work | Exact-head CI | Audit disposition |
|---|---|---|---|---|
| #68 | `25d2faf9fe559e96bfd7b63603d2392dc46b7227` | Native iOS CoreMIDI host, WebPlayer bridge/router and integration tests | WebPlayer CI, checks, CodeQL, isolated target probe and Native iOS Host all PASS | Keep as a review candidate; no physical CoreMIDI/FM-1 acceptance |
| #70 | `780173316404025a96f24963f154a22ee6f7030d` | Portable C MIDI parser/router, source+channel+note ownership, disconnect/overflow release, pitch profiles | WebPlayer CI, checks, CodeQL, isolated target probe and Native iOS Host all PASS | Important firmware candidate; review its overlap with #68 before choosing integration order |
| #72 | `9b67f28647092b6826f9208fe1ba927671d0cb47` | Portable C UI controller state machine | WebPlayer CI, checks, CodeQL and isolated target probe all PASS | Keep separate until registry and service adapter exist |
| #73 | `2c0be616ae3094d2971f29d6060a89b2f07588ba` | F1/F2 UI registry and firmware gap audit | Four workflows PASS | Retain as supporting audit |
| #74 | `0300f5314f147938cf1535511a0ef3c0c930f1d5` | Evidence-backed feature inventory | Four workflows PASS | Use as inventory input; parameter candidates remain proposals |
| #75 | `e6e651776604d0b55a7f8b58b2ca2a8fe2558fb9` | Parameter/state synchronization contract proposal | Four workflows PASS | Use as design input; not implemented or frozen |

### 5.1 Critical PR overlap

PR #70's changed-file list includes all of PR #68's 25 changed files, plus firmware MIDI router/runtime/pitch-profile work and associated tests. Both PRs target main and remain open Drafts.

This creates an integration-order hazard:
- merging #68 and then merging #70 without rebase/reconciliation duplicates the same native-host/WebPlayer work in the history;
- merging #70 would also bring the #68 file changes into main;
- the two branches should not be treated as independent, disjoint features.

**Required next action:** review the exact #70 diff against #68, decide whether #70 is the consolidated integration candidate or whether the work should be split/rebased, then rerun all exact-head workflows after any history/content change. Do not merge either PR as part of this audit.

### 5.2 Older open PRs

The repository also has older open PRs for pitch-profile/MIDI, Auto Learn, iOS/diagnostics and documentation work (including #11–#14, #16–#23, #29, #33–#39, #41, #43, #49, #52, #56 and #61). PR #15 is already merged; it is not part of this open-PR backlog. These older branches are not all current implementation priorities. Their branches need ancestry and supersession review before reuse; a green historical workflow or an open PR is not proof that its code is in main. PRs #50–#54 are recorded as superseded/unselected YIN alternatives and should not be reintroduced without a new evidence-based reason.

## 6. Interspecs audit — reusable material and limits

### 6.1 What Interspecs owns

Interspecs is a standalone proposal repository. It owns generic MIDI/SysEx/USB/BLE transport specifications, reusable fixture catalogues, cross-project evidence vocabulary and test campaign methodology. It does not own FM Tune's CC map, DSP parameter semantics, preset schema, UI state or firmware implementation.

Its current main commit is `bab2aa2cd9e2d96e60b7646f365846cc4baa2e08`. Its current main tree has 28 entries and contains:
- generic v0.3 SysEx frame proposal;
- historical incompatible v0.2 contract;
- core/stream/scenario schemas and fixtures;
- logical MIDI 1.0, USB-MIDI and BLE-MIDI vectors;
- measurement, concurrency, transport and test-matrix documentation;
- schema/catalogue validation scripts and CI.

### 6.2 Useful material for FM Tune

**A. Layered transport model**
USB-MIDI Event Packets and BLE-MIDI GATT framing must be decoded by transport-specific adapters before exposing an ordered MIDI byte stream. This is directly useful to the FM Tune MIDI bridge/router architecture. Do not feed raw USB packet or BLE GATT payloads into a common MIDI/SysEx parser.

**B. MIDI event and lifecycle fixtures**
Logical MIDI vectors and synthetic lifecycle vectors provide reusable test ideas for:
- Note On velocity zero as Note Off;
- running status and real-time event handling;
- explicit-none and ambiguous port selection;
- captured source/port/channel/note identity for Note Off pairing;
- disconnect cleanup and no silent endpoint failover;
- duplicate suppression and no-echo behaviour.

These should be translated into FM1UNE tests against the production WebPlayer and portable C adapters. Passing Interspecs' synthetic reference model does not pass those product tests.

**C. Bounded-buffer and concurrency discipline**
Useful principles:
- fixed-capacity queues and reassembly pools;
- explicit producer/consumer ownership;
- SPSC only when the producer/consumer topology really is SPSC;
- do not use `volatile` as synchronization;
- verify C11 atomics and lock-free behaviour on the actual target;
- validate lengths before narrowing casts/copies;
- separate transport callbacks, parsing, application commit and audio/DSP callbacks;
- distinct overflow, framing, checksum, sequence and timeout counters.

Apply these as review/test criteria, not as a requirement to implement Interspecs SysEx.

**D. Evidence taxonomy**
The L0–L5 model and evidence classes are useful for keeping claims precise:
- schema/fixture validation;
- deterministic host tests;
- project implementation CI;
- host/platform integration;
- physical hardware;
- end-to-end project acceptance.

Evidence must match the exact commit, firmware identity, host/OS, transport, direction and procedure revision. A CI pass cannot be promoted to physical compatibility.

**E. Central test catalogue and evidence register**
Interspecs PR #19 proposes a central catalogue, mapping profiles, evidence register and no-device preflight. This is useful as a campaign index and evidence discipline. Keep FM1UNE's DSP, WebPlayer, UI and firmware tests in FM1UNE; link them from the catalogue rather than moving them or adding an Interspecs runtime dependency.

### 6.3 What must not be adopted implicitly

The generic SysEx v0.3 frame uses experimental manufacturer ID `0x7D`, DATA/ACK/NACK, XOR checksum, stop-and-wait, one active transfer, 16-byte frame payload, completion cache and other protocol-specific rules. It is explicitly **Proposal — Not Implemented / Not Hardware-Validated**.

FM Tune currently has a project-specific MIDI CC proposal and does not implement this generic SysEx protocol. Therefore:
- do not add `0x7D` as a product identity;
- do not add v0.3 parser/reassembly code merely because fixtures exist;
- do not use v0.3 as a replacement for the FM1UNE CC map or preset schema;
- do not infer USB/BLE SysEx support from Web MIDI/CoreMIDI access;
- do not copy timeout/retry/cache values before transport measurements and owner approval.

The Interspecs measurement plan itself says that its profiles are proposals and that Stage-A host/link measurements do not establish FM-1 firmware limits.

## 7. Interspecs PR #19 — important current alignment issue

Interspecs PR #19 is open/Draft and based on the PR #18 standard MIDI host compatibility branch. Its current checked head is `7e246a3a5184208a0d855c71931ef412072f2b07`; central validation workflow run [#53227782132](https://github.com/d5vnphr62h-lang/fm1-interop-specs/actions/runs/53227782132) passed.

The branch adds a substantial central test inventory/catalogue, evidence and mapping schemas, synthetic mapping replay, adapter lifecycle fixtures, project source reviews and a WebPlayer-first shared-core architecture study. The architecture recommendation is aligned with FM Tune: shared platform/control/validation foundations, with project-specific portable DSP cores. It does not claim that a common HAL or merged engine already exists.

**Staleness found:** the Interspecs FM1UNE MIDI source review and mapping profile still cite the older FM1UNE source snapshot `796fe6083d746f2aca02d141c886bba8e4957194`. The current FM1UNE main baseline is `5234384030888fe8ec7c127a6da5972d382341a0`. The central catalogue still classifies FM1UNE MIDI on main as DOCUMENTED-ONLY and says no dedicated MIDI adapter tests are integrated in the inspected tree. That is accurate for current main, but incomplete for the newer unmerged PR #68/#70 candidates, which contain bridge/router tests and exact-head CI evidence. The source review also needs to distinguish the C firmware router's USB/BLE/LOCAL source-class identity from the JS router's concrete port identity, and to require an end-to-end disconnect/overflow release test.

**Required Interspecs follow-up:** update its FM1UNE source review and evidence register to distinguish:
1. current main: documented prototype, no dedicated MIDI adapter test suite;
2. PR #68 exact head: host-side native bridge/router tests, exact-head CI pass, no physical FM-1 acceptance;
3. PR #70 exact head: includes the #68 native-host/WebPlayer work plus portable firmware MIDI router tests, exact-head CI pass, no physical FM-1 acceptance.

Do not mark FM1UNE MIDI as implemented or hardware-verified in the central catalogue until the relevant product code is integrated and physical tests are recorded.

## 8. Cross-project transfer boundary

Only generic engineering methods transfer to FM Tune:
- exact-source audit discipline;
- transport decode layering;
- note ownership and disconnect lifecycle test patterns;
- bounded queue and concurrency review;
- evidence taxonomy and test-campaign record format;
- no-device test preflight and central catalogue indexing.

Do not transfer:
- Moog RemoteFM1 protocol or mappings;
- Roland S7 sample-transfer protocol;
- project-specific CC maps, DSP algorithms, preset semantics or physical control mappings from another project.

FM Tune remains the authority for its own DSP, WebPlayer, MIDI mapping, preset and firmware semantics.

## 9. Ordered next-work roadmap

### Step 1 — Resolve MIDI integration topology
- Perform a line-level review of PR #68 and PR #70.
- Treat #70 as containing #68's native-host/WebPlayer file set; choose one integration path or explicitly split/rebase it.
- Verify parity between JS router and C firmware router for source/channel/note ownership, CC120/123, disconnect, overflow, resync and duplicate/no-echo rules.
- Add/adapt Interspecs lifecycle vectors as product tests, not as imported implementation.
- Keep stock FM-1 key/control mapping unresolved until exact firmware traces are captured.

### Step 2 — Establish the parameter registry
- Use PR #74 as a candidate feature inventory, not as an approved contract.
- Reconcile `web-player/app.js`, `docs/MIDI_PROTOCOL.md`, DSP setters, Worklet messages and factory preset fields.
- Define one record per real DSP parameter with range, units, conversion, default, owner, availability, persistence and update policy.
- Keep algorithm/preset/transport/telemetry/capability state separate.
- Validate the registry from source with deterministic tests; do not invent hardware control IDs.

### Step 3 — Connect the portable UI controller and state service
- Use PR #75's snapshot, generation, revision, ACK/NACK, RESYNC and origin/no-echo semantics as a logical design input.
- Connect PR #72 only after the registry and service ownership are explicit.
- Require a coherent snapshot before declaring a preset load complete; reject stale generation/revision updates.
- Keep UI actions asynchronous where the authoritative service must confirm success.

### Step 4 — Close WebPlayer feature parity gaps
- Prioritize audible validation of the actual pitch-shifter path and recorded-singing fixtures.
- Separate YIN analysis, target selection, correction ratio, audible pitch shifting, monitor and record buses in tests and diagnostics.
- Explicitly label browser-only output protection/character effects and metadata-only sequencer FX.
- Test preset save/load and export/import semantics independently of firmware persistence.

### Step 5 — Integrate the real firmware target
- Retain the isolated PI32v2 probe as platform evidence only.
- Build a separate full FM Tune target that links the portable DSP/runtime and the actual audio/MIDI/control adapters.
- Produce exact build manifest, linker map, section/stack/RAM budget and SHA-256 checksums.
- Measure worst-case audio callback time, late/overrun/xrun counters and end-to-end audio path on a named device.
- Physical key/encoder/display, USB/BLE, storage and recovery acceptance remain separate gates.

### Step 6 — Synchronize Interspecs evidence
- Update the FM1UNE source review and catalogue entries in Interspecs PR #19 to the exact current source and candidate PR heads.
- Record product CI as product CI, synthetic fixtures as fixture evidence, target probe as target-probe evidence, and hardware as not run.
- Link the FM1UNE audit and exact PRs from Interspecs; do not add an Interspecs runtime dependency.

## 10. Explicit non-actions

- No PR was merged or closed.
- No firmware was flashed or installed.
- No release or deployment was initiated by this audit.
- No license or protocol identity was changed.
- No physical FM-1 control map or hardware capability was inferred.
- No generic Interspecs SysEx v0.3 implementation was added to FM Tune.

## 11. Source references

### FM1UNE
- Main baseline: `5234384030888fe8ec7c127a6da5972d382341a0`
- PR #68: https://github.com/d5vnphr62h-lang/fm1une/pull/68
- PR #70: https://github.com/d5vnphr62h-lang/fm1une/pull/70
- PR #72: https://github.com/d5vnphr62h-lang/fm1une/pull/72
- PR #73: https://github.com/d5vnphr62h-lang/fm1une/pull/73
- PR #74: https://github.com/d5vnphr62h-lang/fm1une/pull/74
- PR #75: https://github.com/d5vnphr62h-lang/fm1une/pull/75

### Interspecs
- Main: https://github.com/d5vnphr62h-lang/fm1-interop-specs
- PR #19 central validation hub: https://github.com/d5vnphr62h-lang/fm1-interop-specs/pull/19
- Interspecs FM1UNE MIDI source review: `docs/fm1une-midi-adapter-source-review.md` (current PR #19 branch; source snapshot needs refresh)
- Interspecs central catalogue: `test-vectors/central-test-catalogue.json`
- Interspecs mapping/evidence register: `test-vectors/mapping-profiles.json`, `test-vectors/evidence-register.json`


## 12. Follow-up execution — 2027-01-02

### Consolidated MIDI candidate

The source-level review of PR #70 identified two integration concerns: disconnect cleanup needed an explicit event path from the portable router into the firmware runtime, and queue producer/consumer ownership was not documented. A follow-up candidate was created:

- **PR #77:** https://github.com/d5vnphr62h-lang/fm1une/pull/77
- Branch: `fix/midi-router-disconnect-resync-2027-01-02`
- Current head at this update: `d6187db9481a4584629780b17a5e237f03459dbb`
- Base: `main`; it consolidates the #68/#70 stack and the new disconnect/resync changes into one review candidate.

Changes include a source disconnect API that resets partial parser state, clears router ownership and enqueues a source-wide runtime release event; an explicit single-owner/single-thread contract; and end-to-end portable C tests for disconnect, parser reset and overflow panic propagation. The USB/BLE/LOCAL source-class limitation remains open; this follow-up does not invent physical endpoint identities.

Exact-head PR workflows were queued/running at the time of this document update. No result is claimed yet. Prior #68/#70 passes remain evidence for their older exact heads only.

### Interspecs synchronization

The Interspecs PR #19 branch was updated to refresh the FM1UNE source review, lifecycle traceability, central catalogue and mapping-profile provenance. It now distinguishes current main from Draft PR #68/#70 candidates and records exact-head CI evidence separately. Current checked Interspecs PR #19 head: `5ebd172a7d0fd28139d6587c197ebec2791866b5`; validation run [#53229501643](https://github.com/d5vnphr62h-lang/fm1-interop-specs/actions/runs/53229501643) passed.

No Interspecs SysEx protocol was adopted by FM Tune. The update is documentation/test-catalogue alignment only.


### Parameter registry and MIDI CC reconciliation

A second focused candidate was opened after source inspection found that the current `docs/MIDI_PROTOCOL.md` table did not match `web-player/app.js`:

- **PR #78:** https://github.com/d5vnphr62h-lang/fm1une/pull/78
- Head at this update: `ee0d1620071d2a386b037b17da2690dccecb0090`
- Adds a source-derived, explicitly unapproved parameter registry candidate, corrects the MIDI protocol documentation and adds a Node test that checks registry CC IDs/values against the app's actual `CC` object.
- Findings include CC 30 being EQ high-pass (not preset), CC 31–33 EQ, CC 34–37 sequencer, CC 27/28 active input/output level, CC 29 bidirectional bypass, local-only scale index 3, and humanize/vibrato having no active audible DSP effect.

The new registry consistency test step passed in both WebPlayer CI workflow jobs; the full PR #78 workflows were still running at this update. No firmware control mapping or physical parameter ID is inferred.

The Interspecs PR #19 branch was updated again to include a source-review note and catalogue entry `FM1UNE-PARAM-001`. Its current head is `b5191c240e2fe1c1b150b77c4d42422b729dc11a`; central validation run [#53230279130](https://github.com/d5vnphr62h-lang/fm1-interop-specs/actions/runs/53230279130) passed.


### Exact-head validation refresh — 2027-01-02

- **PR #77** head `d6187db9481a4584629780b17a5e237f03459dbb`: WebPlayer CI, WebPlayer checks (including native C tests), CodeQL and isolated target probe passed. Native iOS Host Swift/simulator workflow remains queued. The new router-to-runtime disconnect/overflow tests passed as part of the native C suite.
- **PR #78** head `ee0d1620071d2a386b037b17da2690dccecb0090`: WebPlayer CI, WebPlayer checks and isolated target probe passed; CodeQL was still running. The new parameter-registry source-consistency test passed in both WebPlayer CI workflows.
- **Interspecs PR #19** head `73cde2340d7489f120fd5db4f4f7e6047f99b4c6`: central validation was running after the latest catalogue/evidence updates.

These are exact-head statuses, not merged-main or physical-hardware evidence. No merge or flash has occurred.


### Final status refresh for this audit pass

- **PR #78** exact head `ee0d1620071d2a386b037b17da2690dccecb0090`: FM1U WebPlayer CI, FM1U WebPlayer checks, CodeQL and isolated target probe all PASS (runs `53230214573`, `53230214537`, `53230214585`, `53230214584`). The registry consistency test passed in both WebPlayer CI jobs.
- **Interspecs PR #19** latest checked head `2e6aee63867b3724a290dca926feaa1a21440b98`: central validation PASS, run [#53230464242](https://github.com/d5vnphr62h-lang/fm1-interop-specs/actions/runs/53230464242).
- **PR #77** exact head `d6187db9481a4584629780b17a5e237f03459dbb`: WebPlayer CI, WebPlayer checks, CodeQL and isolated target probe PASS; Native iOS Host workflow remains queued. No physical iPhone/FM-1 acceptance is claimed.

All PRs remain Draft and unmerged. The target probe remains an isolated probe only, not a complete FM Tune firmware build.
