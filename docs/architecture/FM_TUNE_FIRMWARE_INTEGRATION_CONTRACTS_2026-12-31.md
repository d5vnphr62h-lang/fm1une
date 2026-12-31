# FM Tune — firmware integration contracts and branch reconciliation

Date: 2026-12-31  
Repository: `d5vnphr62h-lang/fm1une`  
Branch: `audit/fm1-integration-contracts-main-2026-12-31`  
Base: `main` at `5234384030888fe8ec7c127a6da5972d382341a0`  
Status: **AUDIT / PROPOSED CONTRACTS — DOCUMENTATION ONLY — NOT IMPLEMENTED**

## 1. Purpose and evidence boundary

This document reconciles the function-level audit with the actual current `main` source tree. It defines integration contracts and explicitly distinguishes PR merge state from code reachability on `main`.

Evidence labels:

- **SOURCE-INSPECTED** — implementation or contract exists in the inspected tree.
- **HOST-CI-PROVEN** — exact commit has a successful host CI run.
- **WASM-PARITY-PROVEN** — canonical native/WASM vectors pass.
- **TARGET-BUILT** — exact target toolchain produced and audited target outputs.
- **HARDWARE-TESTED** — tested on an identified physical FM-1.
- **NOT-RUN / BLOCKED / HARDWARE-PENDING** — no pass is claimed.

The staged V0–V4 verification method on PR #61 remains the intended shared method, but PR #61 is an open draft and its documentation is not part of this main-based branch. V3 remains blocked while the pinned fm1-emu cannot execute the actual `.fwsc` package. A WASM app running inside the emulator is not execution of that target package.

## 2. Branch and PR reconciliation

**Important:** “Merged” below means merged into the PR's stated base branch. It does not necessarily mean merged into `main`.

| PR | Head / base | PR state | Present in current main? | Consequence |
|---|---|---|---|---|
| #24 firmware-first architecture | merged to `main`; merge commit `5234384030888fe8ec7c127a6da5972d382341a0` | Merged | YES | Current main baseline |
| #25 multi-source audio ingress and YIN C core | base `architecture/firmware-first-feature-parity-2026-12-20`; head `ba87602de2fe06dc4ab9ff8ef6550ba18f294b54`; merge commit `e91cba1272591954d82e71a0f850b5490d42e664` | Merged to intermediate base later included by #24 | YES | Audio session model and base YIN C detector are in main |
| #31 output trim and peak protection | base `feat/midi-source-note-ownership-2026-12-22`; head `2e251d5741d1d70f537200a76d2f1d0ce11e6e33` | Merged to intermediate branch | NO evidence in main | Must be integrated from its branch chain; do not assume main has it |
| #32 robot/telephone/feedback effects | base `feat/shared-output-protection-2026-12-22`; head `79f106216b039af77dd1097a865a9733d0785f25` | Merged to intermediate branch | NO evidence in main | Must be integrated with #31 and revalidated |
| #48 decimated YIN path | base `fix/browser-c-yin-parity-2026-12-21`; head `98b2c4072a855f4784253c13f89bbe491ce1867c` | Merged to intermediate branch | NO evidence in main | Must be integrated from its branch chain; main currently exposes the base YIN core, not proven decimated path |
| #16 pitch profiles and portable C MIDI router | base `feat/fm1-chain-orchestrator-2026-12-19`; head `922ae871fb89dc4fb79010b918fb0b18ee424e08` | Open draft | NO | Preserve functionality; exact-head pull_request workflow query returned no runs |
| #54 lag-bounded YIN C/JS parity | base `feat/yin-lag-bounded-third-path-2026-12-24`; head `314686c12b51a46fef72e20b38cf05e47268963f` | Open draft | NO | Standalone reference path only; not the active detector |
| #55 iOS CoreMIDI bridge/router | base `test/midi-auto-learn-behaviour-2026-12-23`; head `ed3bad86d0a7e0ff6e0651b39c14e1b3d3c7e5c3` | Open draft | NO | Older branch; native WKWebView/CoreMIDI host is not supplied by JS bridge |
| #59 browser note ownership | base `main`; head `04aa480b470e29b6ada74f9fbcbb83593c4e9ebb` | Open draft | NO | Candidate for browser ownership fix; overlaps #55 |
| #61 verification, F1 inventory, UI and registry docs | base `main`; head `5e26e18dad0e59b890cb1b36526e847f8c15aa84` | Open draft | NO | Registry workflow run #44 succeeded on exact head; this is not an F0/F1 pass |

### Main-tree spot checks

The current `main` contains `dsp-core/include/fm1_pitch_detect.h`, `dsp-core/src/fm1_pitch_detect.c` and `firmware/portable/fm1_audio_input.h`. The current `main` did not resolve the paths `firmware/portable/fm1_midi_router.h`, `dsp-core/include/fm1_output.h` or `dsp-core/include/fm1_character.h` at this audit point. This corroborates that #31/#32 and the #16 router are not automatically present in main under those expected paths. The #48-specific decimated implementation must be checked by its actual branch diff and then integrated; do not infer its presence from PR state.

PR #61's exact-head registry workflow #44 completed successfully. That validates the registry-contract workflow only, not DSP, audio, MIDI, target or hardware integration.

## 3. Canonical F0 detector contract

### Roles

| Component | Role | Current status |
|---|---|---|
| `fm1_pitch_detect_yin()` | Portable C YIN core | SOURCE-INSPECTED in main via #25 |
| `fm1_pitch_detect_yin_decimated()` | 4096-sample anti-aliased factor-2 path for 44.1/48 kHz, then 2048-sample YIN | PR #48 branch candidate; NOT PRESENT/NOT PROVEN in main |
| `Fm1PitchDetectWorkspace` | Caller-owned 2048 + 1024 + 1024 float workspace, approximately 16 KiB | PR #48 branch candidate; target placement not proven |
| `detectYinLagBounded()` in #54 | Standalone C/JS reference path | REFERENCE ONLY; not the active detector |
| AudioWorklet detector | Browser active detector path | Must be inspected against exact branch/source identity; not assumed to be the C decimated path |

The production detector must be selected explicitly through one versioned interface. Reference functions must never become active through accidental linkage or UI configuration.

Required result/configuration fields: detector/version ID, sample rate, frame length, explicit voiced/valid state, F0, confidence/periodicity, selected lag/candidate, RMS/gate decision, stable reason code, reset/discontinuity generation and deterministic unsupported-input status.

Acceptance:
- native vectors for 65–1000 Hz, 44.1/48 kHz, silence, noise, harmonic-rich input, RMS gate boundaries and discontinuities;
- native/WASM parity on identical canonical vectors and declared tolerances;
- runtime call-site proof of the active detector;
- target callback timing and memory-placement evidence;
- hardware proof that the audio adapter supplies the required frame length/cadence without overruns.

**Conclusion:** the base C detector is in main. The decimated low-frequency path is on a separate branch chain and is not proven integrated into main. Full detector-to-correction integration, real callback reachability, 4096-sample hardware framing and target RAM/CPU fit remain unproven.

## 4. Canonical MIDI event and ownership contract

Canonical ownership key:

`(source_id, source_generation, channel, note)`

The normalized event must preserve source/port identity, connection generation, channel 0–15, event type, validated note/controller/value, monotonic source sequence/timestamp where available, and origin/group identity for echo suppression.

Rules:
1. Note On creates ownership only for the exact key.
2. Note Off releases only the matching source, generation, channel and note.
3. Disconnect releases every note owned by the departing source generation; never send Note Off back to a disconnected source.
4. CC120 and CC123 release notes for the sending source/channel while retaining distinct event semantics.
5. Velocity-zero Note On is normalized as Note Off.
6. Queue overflow and transport loss trigger deterministic resynchronization; release events must not be starved by ordinary controls.
7. Echo suppression is separate from ownership.

PR #16's firmware router uses source/note ownership, while #55/#59 browser paths use port/channel/note identity. The C model cannot distinguish two channels from the same source holding the same note. The canonical firmware model should therefore preserve channel and source generation. If a target constraint prevents this, a separate ownership layer must preserve the complete key.

PR #55 and #59 overlap. Choose one browser production router after comparing exact diffs and tests. Retain unique regression vectors from the other branch, but do not keep two independent ownership stores.

Acceptance: same-note overlap across ports/channels, per-source Note Off, CC120/123, disconnect/reconnect, stale-generation rejection, echo suppression and bounded-queue overflow tests; equivalent semantic vectors for C and JS adapters.

## 5. Audio ingress contract

The PR #25 session model (`Fm1AudioSource`, `Fm1AudioState`, `Fm1AudioFormat`, `Fm1AudioInput`, `Fm1AudioInputSnapshot`) is a control-plane/session abstraction, not a hardware driver or thread-safe sample ring buffer.

- A platform producer owns capture and DMA/driver buffers.
- Control-plane mutations are serialized.
- Realtime consumers receive immutable snapshots with source generation and discontinuity identity.
- Samples move through a separately specified bounded buffer/queue with ownership, capacity and overrun/underrun policy.
- The currently rejected FM-1 USB-host source remains unavailable until board/SDK capability is proven.
- USB-MIDI does not imply USB audio.

**Conclusion:** multi-source session architecture is in main; FM-1 USB-host audio, board HAL and actual hardware audio I/O remain HARDWARE-PENDING.

## 6. Processing-order contract

The exact processing order must be derived from current C and AudioWorklet call sites before becoming normative. Do not infer it from module existence or PR descriptions.

Candidate stage inventory for source reconciliation:

1. input validation, source discontinuity handling and channel mapping;
2. input gain / high-pass / gate / compressor;
3. F0 detection and voiced/confidence state;
4. musical target selection and pitch-profile policy;
5. retune/glide and pitch-ratio generation;
6. pitch shifting;
7. EQ and optional de-esser;
8. character effects (robot/telephone) and feedback path;
9. output trim and hard peak ceiling;
10. output routing and telemetry publication.

This is not yet an approved signal graph. Confirm sidechain taps, mono/stereo state, feedback send/return point, bypass rules, latency alignment and exact stage order from source.

Bypass must distinguish global bypass, per-stage enable and monitor mute. PR #32 documents character bypass as disabling character processing, feedback and saturation while retaining output trim. Output protection must not be accidentally bypassed by monitor routing. Transitions must be deterministic and click-safe.

## 7. Resource-budget contract

Known declared component sizes from the audit/PR descriptions:

| Resource | Size | Notes |
|---|---:|---|
| Decimated YIN workspace | 16,384 bytes | 4096 floats total; PR #48 branch candidate |
| Dual-head pitch-shifter buffer | 16,384 bytes | Fixed 4096-float buffer |
| Feedback delay, mono @ 44,118 Hz | 49,412 bytes | 12,353 floats for 280 ms |
| Feedback delay, mono @ 48 kHz | 53,760 bytes | 13,440 floats |
| Feedback delay, stereo @ 44,118 Hz | 98,824 bytes | Two independent delay lines |
| Feedback delay, stereo @ 48 kHz | 107,520 bytes | Two independent delay lines |

These are component requirements, not proof of total target fit. Add all other DSP state, audio buffers, stacks, UI, MIDI queues, telemetry, runtime/SDK overhead and alignment before claiming fit.

The report must include static RAM by symbol/section, linker map, stack maximum/high-water per task, heap/arena policy, flash/code size, worst-case callback execution time, per-stage CPU, sample-rate/channel variants and safety margin. Large workspaces must be caller-owned and placed in a verified static/audio arena, never on the callback stack. Configuration/reset and coefficient calculation remain outside the realtime callback.

## 8. Service and parameter registry contract

PR #61's F1 registry and UI contracts are the candidate design baseline, but are not in main yet and must be reconciled with actual symbols before implementation.

Each parameter/service entry requires: stable ID, type, units, range/default/validation, owning service, canonical symbol, WebPlayer binding, firmware binding, UI assignment, MIDI mapping/version, persistence policy, telemetry field/validity/freshness, test references and explicit status (IMPLEMENTED, PARTIAL, HOST-ONLY, NOT-IMPLEMENTED, BLOCKED or HARDWARE-PENDING).

Pitch profiles from #16 must remain in scope: Smooth/Edge, source range, tracking, detune, octave synchronization, pitch-class bypass, per-note bypass, MIDI target and transpose. Their integration into current UI/telemetry contracts and exact-head CI status remain unproven.

No knob or MIDI CC is a working firmware control solely because a matching label exists.

## 9. Verification matrix

| Layer | Required proof | Current status |
|---|---|---|
| Source inventory | Exact source refs, symbols and active call sites | PARTIAL / SOURCE-INSPECTED |
| Native host C | Strict build, unit/negative tests, sanitizers | Existing component coverage; integrated contract not yet tested |
| WASM parity | Same canonical vectors and tolerance | Existing parity for several shared services; complete F0/pipeline parity not proven |
| Firmware adapter | Runtime call path and parameter binding | PARTIAL; branch-specific components remain outside main |
| PI32v2 target | Exact toolchain, ELF/map/sections/stack and artifact hashes | Isolated probe evidence only; full runtime not proven |
| fm1-emu package execution | Actual .fwsc executed by pinned emulator | BLOCKED / NOT SUPPORTED |
| Physical FM-1 | Exact hardware, input/output, controls, MIDI, display, timing, soak and recovery | HARDWARE-PENDING |

A successful registry workflow is not evidence that the audio path, detector, MIDI bridge or target firmware is integrated. A target probe that renders silence and does not link the FM1UNE runtime is not a full product build.

## 10. Ordered next work

1. **Branch reachability audit:** compare #31/#32/#48/#16/#54/#55 against current main; identify dependency chains and non-overlapping commits; do not merge yet.
2. **F0 contract:** define active detector interface/result and prove call sites without changing the detector algorithm.
3. **MIDI contract:** compare #16/#55/#59 exact heads; choose canonical firmware/browser ownership and cross-runtime vectors.
4. **Signal graph:** record actual current processing order and bypass semantics from source, then approve one normative order.
5. **Registry reconciliation:** bind existing services and parameters to actual runtime symbols and UI/telemetry contracts; preserve pitch-profile functionality.
6. **Resource report:** total component state and produce linker/stack/WCET evidence only when the exact target build is available.
7. **Integrated verification:** native contract tests, then WASM parity, then target build, then physical tests when permitted.

F0 remains NOT RUN; F1 remains IN PROGRESS / NOT PASSED; F2 remains gated by the existing F0/F1 roadmap. These contracts do not authorize bypassing those gates.

## 11. Change and safety boundary

This branch is documentation-only. No DSP, firmware runtime, WebPlayer, physical controls, audio/MIDI drivers, default branch, preset bank, licence, release or firmware image is changed. No PR is merged and no firmware is flashed.


## 12. Divergence and safe integration implications

A direct Git comparison against current `main` confirms that the candidate branches are not simple fast-forward additions:

| Candidate head | Ahead of main | Behind main | Compare status |
|---|---:|---:|---|
| PR #31 head `2e251d5741d1d70f537200a76d2f1d0ce11e6e33` | 74 | 105 | DIVERGED |
| PR #32 head `79f106216b039af77dd1097a865a9733d0785f25` | 112 | 105 | DIVERGED |
| PR #48 head `98b2c4072a855f4784253c13f89bbe491ce1867c` | 34 | 105 | DIVERGED |
| PR #16 head `922ae871fb89dc4fb79010b918fb0b18ee424e08` | 147 | 196 | DIVERGED |
| PR #55 head `ed3bad86d0a7e0ff6e0651b39c14e1b3d3c7e5c3` | 109 | 105 | DIVERGED |
| PR #59 head `04aa480b470e29b6ada74f9fbcbb83593c4e9ebb` | 24 | 226 | DIVERGED |

These counts are branch-history evidence, not estimates of useful feature work. Each candidate contains changes beyond its headline feature, including shared edits to the Makefile, CI, README, WebPlayer and parity documents. A direct merge or blind cherry-pick could reintroduce stale snapshots or overwrite later fixes.

Source checks on candidate heads confirm:
- #48 adds the declared `fm1_pitch_detect_yin_decimated()` interface and 63-tap FIR implementation to the YIN source.
- #31 adds `fm1_output.h/.c` and the -1 dBFS hard sample ceiling.
- #32 adds `fm1_effects.h/.c`, with caller-owned feedback delay memory and bypass semantics.
- #16 adds `Fm1PitchProfileConfig` and a portable MIDI router whose ownership bitmask is indexed by source and note, not channel.

Recommended integration method:
1. Treat current `main` as the base and pin it by SHA.
2. Extract each candidate's feature-specific source and tests, then inspect all shared-file hunks separately.
3. Reconcile dependencies in order: output protection (#31) before character effects (#32); base detector (#25) before decimated detector (#48); profile/runtime and router (#16) as separate workstreams.
4. Reapply only reviewed, non-conflicting changes onto a fresh integration branch from current main.
5. Run native CI, sanitizers, WASM build/parity and feature-parity checks on the exact new head.
6. Keep PR #55/#59 as a separate browser MIDI router decision; do not combine until the canonical router and ownership contract are selected.

No candidate branch is merged by this audit. The divergence makes selective reconciliation mandatory.


## 13. Exact main-source call-site findings (2026-12-31)

The following source checks refine the earlier status labels.

### Firmware runtime

- `firmware/portable/fm1_firmware_runtime.c` contains `fm1_fw_runtime_detect_pitch()`. It calls `fm1_pitch_detect_yin()` directly.
- This runtime wrapper rejects `sample_count > 2048`; it does not call `fm1_pitch_detect_yin_decimated()`.
- `Fm1PitchDetectWorkspace` in the main runtime header contains two arrays of 1024 floats (`difference` and `cmnd`), approximately **8 KiB**, not the 16 KiB decimated workspace.
- The workspace is caller-owned and passed into the function. The runtime struct does not own it.
- The same runtime source exposes separate functions for dynamics, EQ, pitch guard, quantization, pitch ratio, pitch shifting and sequence timing. The inspected file does not define one complete audio-block orchestrator that wires these services into a single firmware signal chain.
- No inspected source proves that `fm1_fw_runtime_detect_pitch()` is called from an actual FM-1 hardware audio callback. The call site is available in the portable adapter; callback integration remains NOT PROVEN.

### WebPlayer AudioWorklet

The current main AudioWorklet still performs F0 estimation in JavaScript:

- It collects a 2048-sample analysis frame from a 4096-sample circular analysis buffer.
- The detector computes a stride-4 difference function and its own CMND/candidate selection.
- It runs analysis at a 2048-sample hop.
- It does not call the portable C `fm1_pitch_detect_yin()` or the PR #48 decimated function for F0 estimation. The shared WASM pitch guard and pitch-ratio functions are called after the JavaScript estimate.

The current browser processing sequence observed in `process()` is:

1. shared WASM input dynamics;
2. shared WASM pitch shifter using the current smoothed ratio;
3. shared WASM EQ;
4. JavaScript robot or telephone character processing;
5. output trim multiplication;
6. JavaScript feedback-delay send/return when enabled;
7. JavaScript nonlinear saturation (`tanh`) when not bypassed;
8. final hard clamp at approximately -1 dBFS;
9. separate monitor gate to output bus and capture/record bus publication.

The detector analyses the post-dynamics sample stream; the analysis update is performed within the AudioWorklet process loop. The exact relationship between analysis update and the pitch ratio used by the same block must be preserved in parity tests.

### Consequences

1. The current main firmware adapter and current WebPlayer do not yet share the same active F0 detector.
2. The PR #48 4096-to-2048 decimated detector is a candidate branch implementation, not part of this main-source call path.
3. The current browser chain includes character, feedback, saturation and output ceiling behavior that is not represented by the main portable firmware runtime source.
4. The candidate #31/#32 portable output/effects code can close some gaps, but must be selectively reconciled onto main and then wired into an explicit runtime block orchestrator.
5. The proposed processing-order list in section 6 must not be promoted to normative until the firmware orchestrator and browser path are reconciled and tested against common vectors.

### Resource accounting correction

The main-source base YIN workspace is approximately **8,192 bytes** (two 1024-float arrays). The separate PR #48 decimated path requires approximately **16,384 bytes** (2048 decimated samples plus two 1024-float arrays). Do not add the 16 KiB decimated workspace to the current main runtime total as if it were already allocated there.

The 16 KiB pitch-shifter buffer is a separate component budget. PR #32 feedback delay memory is also separate and is not present in the current main runtime struct. All totals remain incomplete until the complete service state, audio buffers, stacks and target runtime overhead are included.
