# FM Tune — firmware integration contracts and source reconciliation

Date: 2026-12-31  
Repository: `d5vnphr62h-lang/fm1une`  
Branch: `audit/fm1-integration-contracts-2026-12-31`  
Parent: PR #61 documentation branch at `5e26e18dad0e59b890cb1b36526e847f8c15aa84`  
Status: **AUDIT / PROPOSED INTEGRATION CONTRACTS — NOT IMPLEMENTED**

## 1. Purpose and evidence boundary

This document reconciles the source-level findings from the FM Tune function audit with the existing firmware-first architecture and the UI/registry work on PR #61. It defines the next integration contracts without claiming that portable components are already connected to a physical FM-1 audio or control path.

Evidence labels used here:

- **SOURCE-INSPECTED** — implementation or contract exists in repository source.
- **HOST-CI-PROVEN** — exact commit has a successful native/host CI run.
- **WASM-PARITY-PROVEN** — canonical native/WASM vectors pass.
- **TARGET-BUILT** — exact target toolchain produced and audited target outputs.
- **HARDWARE-TESTED** — tested on an identified physical unit.
- **NOT-RUN / BLOCKED / HARDWARE-PENDING** — no pass is claimed.

The staged V0–V4 verification method in `shared-fm1-verification-method-2026-12-27.md` remains authoritative. V3 is blocked while the pinned fm1-emu cannot execute the actual `.fwsc` package. A WASM app running inside the emulator is not execution of that target package.

## 2. Source and PR reconciliation

The current repository state must not be inferred from the old 2026-12-19 feature matrix alone. The following later work exists:

| Work | Current evidence/status | Integration consequence |
|---|---|---|
| PR #16 — pitch profiles and portable C MIDI router | Open draft; exact head `922ae871fb89dc4fb79010b918fb0b18ee424e08`; no pull_request workflow runs returned for that exact SHA | Preserve its pitch-profile and router functionality, but do not treat it as merged or CI-proven on its exact head |
| PR #25 — multi-source audio ingress and YIN C detector | Merged; head `ba87602de2fe06dc4ab9ff8ef6550ba18f294b54` | Session model and portable detector work are part of the merged source line; hardware ingress remains unproven |
| PR #31 — output trim and hard peak ceiling | Merged | Shared output-stage code exists; the ceiling is a hard sample clamp, not a true-peak limiter |
| PR #32 — robot, telephone and feedback effects | Merged | Shared C effects and firmware adapter support exist; caller-owned feedback memory and target profiling remain required |
| PR #48 — anti-aliased decimated YIN path | Merged; head `98b2c4072a855f4784253c13f89bbe491ce1867c` | C decimator/workspace and runtime exposure exist; callback integration and target resource proof remain separate |
| PR #54 — lag-bounded YIN C/JS parity | Open draft; standalone reference path | Keep its lag-bounded reference role distinct from the active decimated detector |
| PR #55 — iOS CoreMIDI bridge and browser/native MIDI router | Open draft; based on an older feature branch | Review as a bridge/router candidate; native WKWebView/CoreMIDI host is not supplied by the JS bridge |
| PR #59 — port-scoped browser note ownership | Open draft, based on main | Overlaps the browser router in #55; do not integrate both as independent production routers |
| PR #61 — verification, inventory, UI and registry documentation | Open draft; exact head `5e26e18dad0e59b890cb1b36526e847f8c15aa84`; registry-contract workflow run #44 succeeded | Use as documentation parent; successful registry contract is not an F0/F1 pass or hardware proof |

PR #61's exact-head workflow run #44 completed successfully. That is evidence for its registry-contract workflow only. It does not validate all candidate services or physical controls.

## 3. Canonical F0 detector contract

### 3.1 Roles

The F0 layer must distinguish the active production detector from reference implementations and test oracles.

| Component | Role | Status |
|---|---|---|
| `fm1_pitch_detect_yin()` | Portable C YIN core | SOURCE-INSPECTED |
| `fm1_pitch_detect_yin_decimated()` | Active low-frequency candidate: exact 4096-sample input at 44.1/48 kHz, anti-aliased factor-2 decimation to 2048 samples, then YIN core | SOURCE-INSPECTED; runtime reachability and target execution not proven |
| `Fm1PitchDetectWorkspace` | Caller-owned working memory: 2048 + 1024 + 1024 floats, approximately 16 KiB | SOURCE-INSPECTED; target memory placement not proven |
| `detectYinLagBounded()` in PR #54 | Standalone C/JS reference path for bounded-lag comparison | REFERENCE ONLY; not the active detector |
| AudioWorklet detector | Browser-side active detector/decimator path | Browser implementation; must be checked against the exact merged C path and vectors |

### 3.2 Required interface

Define one versioned detector result and configuration contract. At minimum it must carry:

- detector implementation/version identifier;
- sample rate and input frame length;
- F0 value with explicit validity/voiced state;
- confidence/periodicity value with defined range;
- selected lag/period and candidate status where available;
- RMS/gate decision and stable reason code;
- reset/discontinuity generation;
- deterministic error/unsupported-input status.

The firmware runtime must call exactly one selected production detector through a bounded interface. Reference functions must never be selected by accidental linkage or UI configuration.

### 3.3 Acceptance

- Native C tests cover 65–1000 Hz, 44.1/48 kHz, silence, noise, harmonic-rich input, RMS gate boundaries and discontinuities.
- Native/WASM parity uses identical canonical input vectors and declared tolerances.
- A runtime call-site test proves which detector is active.
- A target build and measured callback timing prove target viability; host tests alone do not.
- The hardware audio adapter must prove that it can supply the required frame length and cadence without overruns.

**Current conclusion:** detector implementation and numerical test infrastructure are substantial. Full detector-to-correction integration, real callback reachability, 4096-sample hardware framing, and target RAM/CPU fit remain unproven.

## 4. Canonical MIDI event and note-ownership contract

### 4.1 Normalized event identity

The canonical event envelope must preserve transport and source identity rather than collapsing it prematurely.

Required fields:

- `source_id` — stable identity for the physical/logical input endpoint during its connection generation;
- `source_generation` — incremented on disconnect/reconnect or source reset;
- `channel` — MIDI channel 0–15;
- `event_type` — Note On, Note Off, CC, pitch bend, system/realtime or supported extension;
- `note_or_controller` and value fields with validated ranges;
- monotonic source sequence/timestamp where available;
- origin/group identity for echo suppression where applicable.

### 4.2 Note ownership

Canonical ownership key:

`(source_id, source_generation, channel, note)`

Rules:

1. Note On creates or increments ownership only for that exact key.
2. Note Off releases only the matching source, generation, channel and note.
3. Disconnect releases every note owned by the departing source generation; it must not emit Note Off back to the disconnected source.
4. CC120 and CC123 release notes for the sending source and channel, with distinct event semantics retained for downstream consumers.
5. Velocity-zero Note On is normalized as Note Off.
6. Queue overflow and transport loss trigger deterministic resynchronization; Note Off and panic/release events must not be starved behind ordinary control traffic.
7. Echo suppression is separate from ownership and must use explicit origin/group metadata or a documented bounded fingerprint policy.

### 4.3 Firmware/browser reconciliation

The PR #16 firmware router currently uses source/note ownership, while the browser router uses port/channel/note identity. The firmware representation cannot distinguish two channels from the same source holding the same note. Do not silently map one model to the other.

Preferred resolution: upgrade the portable firmware ownership key to include channel and source generation, then adapt USB, BLE and local sources to stable source IDs. If a target constraint makes this impossible, a normalization/ownership layer must preserve the full key and document where ownership is enforced.

PR #55 and PR #59 overlap. Select one browser production router after comparing exact head diffs and tests. Retain unique regression tests from the other branch, but do not maintain two competing ownership stores.

### 4.4 Acceptance

- Same note held simultaneously by two ports/channels remains independent.
- Per-source Note Off, CC120, CC123, disconnect and reconnect cleanup are deterministic.
- Stale events from an old source generation are rejected.
- Echo suppression cannot suppress a legitimate independent source event.
- Fixed queue capacity and overflow behavior are tested.
- Browser router and portable C router pass equivalent semantic vectors, allowing implementation-specific transport adapters.

## 5. Audio ingress contract

The PR #25 session model (`Fm1AudioSource`, `Fm1AudioState`, `Fm1AudioFormat`, `Fm1AudioInput`, `Fm1AudioInputSnapshot`) is a control-plane/session abstraction, not a hardware driver or a thread-safe audio ring buffer.

Contract requirements:

- A platform-specific producer owns actual capture and DMA/driver buffers.
- Control-plane mutations are serialized.
- Realtime consumers receive immutable snapshots with source generation and discontinuity identity.
- Audio samples move through a separately specified bounded buffer/queue with explicit ownership, capacity, overrun and underrun policy.
- Unsupported source types, including the currently rejected FM-1 USB-host source, remain unavailable until board/SDK evidence exists.
- USB-MIDI support must not be treated as evidence of USB audio support.

**Current conclusion:** multi-source session architecture is present. FM-1 USB-host audio, board HAL, actual microphone/codec path and target callback integration are HARDWARE-PENDING.

## 6. Canonical processing-order contract

The pipeline must be specified once and consumed by the firmware runtime and WebPlayer adapter. No processing order is inferred from the existence of individual modules.

The proposed stage inventory is:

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

This list is a **candidate ordering for reconciliation**, not an approved exact signal graph. The exact order, sidechain taps, mono/stereo state, feedback send/return point, bypass rules and latency alignment must be confirmed against the current C runtime and AudioWorklet call sites before this sequence becomes normative.

Bypass requirements:

- distinguish global bypass, per-stage enable and monitor mute;
- preserve only those controls explicitly specified to remain active during bypass;
- PR #32's character-effect bypass must disable character processing, feedback and saturation while retaining output trim, as documented by that PR;
- output protection must not be bypassed accidentally by monitor routing;
- transitions must be click-safe and deterministic.

## 7. Resource-budget contract

All memory is budgeted by lifetime and owner. No large workspace may be allocated on an audio callback stack.

Known declared workspace figures:

| Resource | Declared size | Notes |
|---|---:|---|
| Decimated YIN workspace | 16,384 bytes | 4096 floats total across sample/difference/CMND arrays |
| Dual-head pitch-shifter buffer | 16,384 bytes | Fixed 4096-float buffer |
| Feedback delay, mono @ 44,118 Hz | 49,412 bytes | 12,353 floats for 280 ms |
| Feedback delay, mono @ 48 kHz | 53,760 bytes | 13,440 floats for 280 ms |
| Feedback delay, stereo @ 44,118 Hz | 98,824 bytes | Two independent delay lines |
| Feedback delay, stereo @ 48 kHz | 107,520 bytes | Two independent delay lines |

These figures are component requirements, not a claim that the complete product fits in target RAM. Add all other DSP state, audio buffers, stacks, UI state, MIDI queues, telemetry, runtime/SDK overhead and allocator/arena overhead before claiming fit.

Resource report must include:

- static RAM by symbol/section and linker map;
- stack maximum per task/callback, with measured high-water where available;
- heap/arena maximum and fragmentation policy (prefer no heap in realtime);
- flash/code size and constant data;
- worst-case callback execution time and block deadline;
- per-stage CPU cost and worst-case combined profile;
- mono/stereo and sample-rate variants;
- safety margin and disabled-feature fallback profile.

Feedback buffers must be caller-owned and placed in a verified static/audio arena, not on the callback stack. Configuration/reset and coefficient calculation occur outside the realtime callback.

## 8. Service and parameter registry contract

Every service and control must have a stable ID and an explicit implementation/availability state. The PR #61 F1 registry and UI contracts are the starting point; they must be reconciled with the actual DSP and firmware runtime symbols.

Each parameter entry requires:

- stable parameter ID, type, units, range, default and validation;
- owning service and canonical implementation symbol;
- WebPlayer binding and firmware runtime binding;
- UI page/knob assignment, if available;
- MIDI mapping/version, if supported;
- persistence policy (transient, working state, factory read-only or user-persisted);
- telemetry field and validity/freshness semantics;
- native/WASM/target/hardware tests and evidence IDs;
- explicit status: IMPLEMENTED, PARTIAL, HOST-ONLY, NOT-IMPLEMENTED, BLOCKED or HARDWARE-PENDING.

Pitch profiles from PR #16 must not disappear during registry reconciliation. Include Smooth/Edge, source range, tracking, detune, octave synchronization, pitch-class bypass, per-note bypass, MIDI target and transpose. Their current UI binding and exact-head CI status remain unproven until the branch is reconciled and tested.

No UI knob or MIDI CC may be presented as a working firmware control solely because a matching label exists.

## 9. Verification matrix

| Evidence layer | Required proof | Current status |
|---|---|---|
| Source inventory | Exact source refs, symbols and active call sites | PARTIAL / SOURCE-INSPECTED |
| Native host C | Strict build, unit/negative tests, sanitizers | Existing component coverage; integrated contract not yet tested |
| WASM parity | Same canonical vectors and declared tolerance | Existing parity for several shared services; full F0/pipeline parity not proven |
| Firmware adapter | Runtime call path and parameter binding | PARTIAL; service-specific gaps remain |
| PI32v2 target | Exact toolchain/SDK build, ELF/map/section/stack and artifact hashes | Isolated probe evidence only; full FM Tune runtime not proven |
| fm1-emu package execution | Actual .fwsc executed by pinned emulator | BLOCKED / NOT SUPPORTED |
| Physical FM-1 | Exact hardware, input/output, controls, MIDI, display, timing, soak and recovery | HARDWARE-PENDING |

A successful registry-contract workflow is not evidence that the audio path, detector, MIDI bridge, or target firmware is integrated. A target probe that renders silence and does not link the FM1UNE runtime is not a full product build.

## 10. Ordered next work

1. **Finish source reconciliation:** inspect exact active C and AudioWorklet call sites for detector, processing order, MIDI and effects; update the inventory with source blob identities.
2. **Resolve F0 contract:** define the active detector API/result and add call-site proof without changing the detector algorithm.
3. **Resolve MIDI contract:** compare #16, #55 and #59 exact heads; choose canonical firmware/browser ownership and write cross-runtime vectors.
4. **Resolve signal graph:** record the actual current processing order and bypass semantics from source, then approve one normative order.
5. **Reconcile service registry:** bind every existing service and parameter to actual runtime symbols and UI/telemetry contracts; preserve pitch-profile functionality.
6. **Build resource report:** total all component state and produce linker/stack/WCET evidence only when the exact target build is available.
7. **Add integrated verification:** native contract tests first, then WASM parity, then target build, then physical tests when permitted.

F0 remains NOT RUN; F1 remains IN PROGRESS / NOT PASSED; F2 remains gated by the existing F0/F1 roadmap. These contracts do not authorize bypassing those gates.

## 11. Change and safety boundary

This branch is documentation-only. No DSP, firmware runtime, WebPlayer, physical controls, audio/MIDI drivers, default branch, preset bank, licence, release or firmware image is changed. No PR is merged and no firmware is flashed.

The next implementation task should be a narrowly scoped, owner-reviewed contract/test change. It must not be conflated with a vendor-target firmware build or physical hardware validation.
