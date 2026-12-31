# FM Tune — F0/F1 roadmap under the shared FM-1 verification method

Date: 2026-12-27  
Status: documentation-only roadmap. No DSP, firmware, WebPlayer or hardware changes authorized.

## Parent architecture and method

- Existing firmware-first feature-parity contract: FIRMWARE_FIRST_FEATURE_PARITY_PLAN.md, especially F0 and F1.
- Shared staged verification method: shared-fm1-verification-method-2026-12-27.md.
- Existing isolated platform bring-up proof and B1 evidence: fm1-target-bringup-proof-plan-2026-12-27.md.

The five-stage method is a verification ladder, not one binary being promoted unchanged through every stage. In pinned fm1-base, fm1-emu executes an app.wasm compiled from the same app source; it does not execute the native PI32v2 .fwsc. The .fwsc execution stage is blocked pending a genuine compatible emulator.

## F0 — hardware and recovery baseline (no flashing)

### Objective

Establish actual FM-1 hardware, boot and recovery facts before any write operation. Existing B1 probe CI is target-build evidence only and does not satisfy F0.

### Work items

1. **Hardware identity:** record physical unit identifiers needed for engineering (board/revision markings, SoC identity if verifiable, flash layout and relevant hardware variants). Do not publish personal/account identifiers.
2. **Stock baseline:** record currently installed stock firmware version and observable behaviour without replacing it. Capture the 27-key layout, buttons, encoders, display, speaker/headphone behaviour, USB descriptors and BLE capabilities only where observable.
3. **Boot/recovery:** document vendor update entry, verified backup method, recovery/rollback route, required cable/host/software, and failure modes that could make recovery unavailable.
4. **Platform evidence:** distinguish source-documented SoC/SDK facts from facts measured on the physical unit. Record actual CPU clock, audio clock and board-specific values only when measured through a trustworthy method.
5. **Compatibility lock:** record exact candidate fm1-base, felucca-bsp, SDK, compiler/toolchain and build configuration. Keep licence and package identity metadata explicit; do not select or change a licence.
6. **Risk review:** identify any operation that writes flash, changes boot state, pairs/connects external devices, or may alter stock settings. Treat these as separate actions requiring explicit approval.

### Verification mapping

- V0: native host tests for portable inventory/contract tooling only; not a substitute for hardware facts.
- V1: WASM/fm1-emu can verify app-level simulated control and status paths, not physical identity or recovery.
- V2: PI32v2 build and package audit establish target buildability/identity, not safe installation.
- V3: blocked for actual .fwsc execution in the currently pinned fm1-emu.
- V4: physical inspection and non-writing observations only for F0. Any firmware write is outside F0 and requires separate explicit authorization.

### F0 exit gate

F0 passes only when hardware identity and stock baseline are documented, a credible recovery/rollback procedure is independently reviewed, and all unknowns are explicitly listed. If recovery is not credible or a required fact is unknown, the gate remains BLOCKED and no firmware is flashed.

## F1 — WebPlayer feature inventory and parity contract

### Objective

Freeze a reproducible baseline of what FM Tune currently offers, then give every feature an explicit firmware/host disposition. Do not design firmware UI from memory or from partial screen captures.

### Inventory domains

1. Audio ingress, source selection, input conditioning, monitoring, bypass, recording and output.
2. Pitch detection: F0 range, voiced/unvoiced discrimination, confidence, latency and detector diagnostics.
3. Correction: key/scale, target-note mode, retune/glide, flex, vibrato/humanize, formant policy and pitch-shifter behaviour.
4. Dynamics and tone: gate/expander, compressor/leveler, de-esser, EQ and limiter.
5. Musical/workflow features: scale library/editor, tuning reference, presets, sequence/phrase features, A/B/undo, recording/export.
6. MIDI: input/output directions, channel and source ownership, note lifetime, CC mapping, clock/transport, reconnect and state resynchronization.
7. Diagnostics and lifecycle: meters, error states, device capability report, persistence, reset, update and recovery visibility.
8. Physical control access: each of the 27 keys, every physical button, every encoder/knob, display pages, focus/navigation and feedback.
9. Host-specific capabilities: WebPlayer browser constraints, native iOS/CoreMIDI bridge, and DAW-specific capability boundaries. Do not generalize GarageBand support beyond tested directions/features.

### Required inventory record per feature

- Stable feature/parameter ID, description, units, range, default and validation rules.
- Current WebPlayer implementation status and exact source/test location.
- Portable C/service owner and current implementation status.
- Firmware UI route and physical control mapping, or explicit host-only/unavailable disposition with reason.
- Native iOS/CoreMIDI and DAW route, including direction and platform constraints.
- Persistence/preset ownership and MIDI mapping/version where applicable.
- Required V0/V1 parity vectors, V2 target-build evidence, V3 status and V4 hardware acceptance.
- Dependencies, resource/latency cost and unresolved risk.

### Required outputs

1. A versioned machine-readable feature inventory or equivalent structured table.
2. A physical control coverage matrix proving every physical control has a meaningful mapping or a justified reserved/unavailable status.
3. A host capability matrix separating MIDI IN, MIDI OUT, audio IN, audio OUT and monitoring.
4. A parity report marking every item IMPLEMENTED, PARTIAL, HOST-ONLY, NOT-IMPLEMENTED or BLOCKED; no blank/implicit statuses.
5. A gap list identifying which features are ready for F2 portable-core work and which still lack a stable semantic contract.

### F1 exit gate

F1 passes only when every currently visible WebPlayer feature and every physical FM-1 control is accounted for, all host-only limitations are explicit, and the feature/parameter inventory has been reviewed and frozen as the baseline for F2. F1 does not require every feature to be implemented.

## Current baseline and immediate sequence

- B1 isolated probe target build: PASS for the minimal probe only; not a DSP runtime fit claim.
- F0: NOT-RUN / hardware facts and recovery evidence incomplete.
- F1: existing parity contract defines the intended structure, but a complete frozen inventory and full physical-control mapping must be produced and reviewed before F1 can pass.
- F2 portable core and DSP integration remain gated by F0/F1; do not infer authorization to integrate or alter product DSP from this roadmap.

### PI32v2 probe toolchain incident — 2026-12-30

Evidence is tied to FM1UNE PR #61 HEAD `7af1da9e45de1021e97985fd10d5aba101ff41d3`, workflow run `52771675014`, job `163343150472`, and the exact `fm1-base` checkout `ef33f45cd9ed0b999e897378cb549922cf6f0176`.

- The registry-contract PR and push checks passed on that exact FM1UNE HEAD.
- The PI32v2 probe job failed during `Install pinned JieLi toolchain and AC79 SDK`. The app staging, PI32v2 build and ELF/report generation steps were skipped. No target ELF or retained build evidence was produced.
- The lock remains pinned to Gitee tag `AC79NN_SDK_V1.2.1_2023-12-13` and commit `d179b4484759423312073f5fbb232501aa491047`. Public Gitee ref evidence and independent FM-1 tooling documentation corroborate that the annotated tag peels to this commit. Do not change the SDK tag, commit or lock hash on the basis of this CI failure.
- Source inspection of `fm1-base/tools/setup_toolchain.sh` at the pinned checkout shows that its generic `checkout()` helper uses `git clone --depth 50 --no-checkout --filter=blob:none --branch "$ref"` for sparse Git checkouts, then attempts to check out the pinned commit. The CI log reports the annotated tag object as “not a commit” and then says the tag does not reach the pinned commit.
- Current diagnosis: SDK identity is corroborated; the failure is in the tag-resolution/shallow partial-clone path or its interaction with the Gitee server. This is a tooling-fetch failure, not evidence of an FM Tune source/compiler defect. The exact Git transport failure mechanism still requires a controlled reproduction.
- The affected script belongs to the separately pinned `tidelands/fm1-base` repository, not FM1UNE. A durable fix should be made and reviewed in that repository, preserving the existing commit pin and verifying the three SDK payload hashes. Do not patch around it by silently changing the SDK pin.
- Evidence status at the time of this incident: SDK tag/commit relationship SOURCE-CORROBORATED; registry checks CI-PROVEN; PI32v2 target build NOT-RUN; no ELF/package evidence; F0 NOT-RUN; F1 IN PROGRESS / NOT PASSED; F2 BLOCKED BY F0/F1.
- No firmware was flashed, no release/package was produced, and no default branch was changed.

### PI32v2 isolated probe rerun — 2026-12-30

A subsequent push-triggered run on FM1UNE HEAD `ffd5f012deaa79870b1178dec15b81f0c488f816` succeeded:

- Workflow: `FM-1 isolated target bring-up`, run `52809333578`, job `163466717506`.
- The pinned JieLi toolchain and AC79 SDK setup completed. The log still contains a warning that the annotated tag object is not itself a commit, but setup continued and the pinned SDK checkout completed.
- The isolated `ci/fm1-bringup` probe compiled and linked for PI32v2 with `--no-ble`; the build's SDK payload mismatch guard did not trigger.
- Generated target outputs in the CI workspace: probe app binary 82,312 bytes; loader 13,739 bytes; generated `.fwsc` package 616,895 bytes. These outputs were not uploaded.
- Retained evidence uploaded as artifact `fm1-target-bringup-evidence-52809333578` (artifact ID `18265451146`): ELF, sizes, sections, symbols, full disassembly, build log, manifest and SHA-256 manifest. Artifact ZIP digest: `bdbaf3607accdfe180b162638c6fecaf947a2981164af1cb427d6d369a78be9a`.
- The probe source explicitly renders silence and does not link `dsp-core` or `Fm1FirmwareRuntime`; Bluetooth is disabled. Therefore this is CI-PROVEN isolated platform build evidence only, not a complete FM Tune firmware build, audio/DSP validation, installable package or flashable candidate.
- Updated evidence status: isolated PI32v2 probe build CI-PROVEN; full FM Tune target integration NOT-YET-BUILT; F0 NOT-RUN; F1 IN PROGRESS / NOT PASSED; F2 remains BLOCKED BY F0/F1.
- The workflow's successful result does not authorize flashing, release, signing, or physical installation.

Next execution order: complete source-backed WebPlayer inventory and control mapping as F1 preparation; separately collect non-writing F0 hardware/recovery facts when the physical unit and evidence are available. Resolve the pinned fm1-base SDK-fetch failure without changing the SDK identity, then rerun the target probe on a new exact, recorded commit. F0 is a prerequisite gate and must not be bypassed because F1 can be documented sooner.
