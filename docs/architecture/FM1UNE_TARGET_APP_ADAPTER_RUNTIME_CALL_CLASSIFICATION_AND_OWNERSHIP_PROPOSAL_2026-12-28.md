# FM1UNE target app adapter: runtime call classification and ownership proposal — 2026-12-28

Status: DESIGN PROPOSAL / SOURCE-INSPECTED INPUT. Not an implementation authorization, target timing proof, RAM proof, concurrency proof or hardware validation.

## 1. Scope and source identity

Repository: d5vnphr62h-lang/fm1une
Docs branch: architecture/interspecs-runtime-ownership-2026-12-27
Source branch HEAD used for inspection: 1cbe4b295c505fc7bc0a91b24fe179f517df4d5e

Exact inspected source blobs:
- firmware/portable/fm1_firmware_runtime.c: 7b047b943a68ea749d368d789261d64b692b6670
- firmware/portable/fm1_firmware_runtime.h: 384cf622d31af10157c482d89d8d4995e20773a6
- dsp-core/src/fm1_pitch_shifter.c: 0ae223312ede7f1fc7baaa24331a9e6a413560a8
- dsp-core/src/fm1_dynamics.c: 08f440d1a9baf3c2e9f7901c7028775c3bca5e99
- dsp-core/src/fm1_eq.c: 7bd9195d1596ed3fa918901ee4a70144b0b7bd25
- dsp-core/src/fm1_pitch.c: 798ed1ad02eb21075a0ea4d67212ff779e149a98
- dsp-core/src/fm1_sequence.c: edb6cf05f8fcb7608b704b33de16ff325ef3d64a
- dsp-core/include/fm1_pitch_shifter.h: a0a4825c2bbb5a555eba04bb6915b6db68da7e52
- dsp-core/include/fm1_dynamics.h: 49c0c85ab578fcec01ae9bf5dbbfa79e98863bc3
- dsp-core/include/fm1_eq.h: 86eae732b667996ebd8c95eadeaa298e080df4d9

Related existing ownership draft:
- docs/architecture/FM1UNE_AUDIO_INGRESS_AND_DSP_WORKSPACE_OWNERSHIP_CONTRACT_DRAFT_2026-12-27.md
- blob 9126826983ce5d83d3c02e4b9607ee9695750e72

## 2. Core proposal

For the first integrated target candidate, prefer a **single DSP owner on CPU0** and a synchronous block pipeline, unless exact target measurements demonstrate that it cannot meet the audio deadline.

This is a bounded architecture proposal, not a final product topology:
- one context owns one Fm1FirmwareRuntime instance;
- app_render() is the only real-time processing entry point for that instance;
- UI/control code submits parameter and sequence commands; it does not call runtime mutation APIs directly;
- the DSP owner applies validated commands at a defined block boundary;
- no asynchronous sample queue is introduced merely to preserve a callback-scoped USB pointer;
- any required ingress copy is bounded, preallocated and included in the CPU0 deadline measurement;
- CPU1 is not used in the initial adapter proposal.

Reason: the current runtime aggregate combines several independent mutable states. A one-owner model is the smallest ownership surface and avoids inventing an unproven ISR/worker queue. It does not imply the complete DSP workload will meet target WCET.

## 3. Runtime API classification

| API | State effect | Proposed call context | Constraint |
|---|---|---|---|
| fm1_fw_runtime_init() | memset of entire aggregate; initializes pitch guard | One-time lifecycle owner before audio starts | Never use as a partial reset while processing |
| fm1_fw_runtime_set_sequence() | copies and sanitizes sequence; resets sequence state | Control command applied by DSP owner at block boundary | Do not call concurrently with tick |
| fm1_fw_runtime_start()/stop() | mutates sequence lifecycle and note state | DSP owner at block boundary | No concurrent UI call |
| fm1_fw_runtime_tick() | mutates sequence timing/index/note state | DSP owner | Uses 64-bit elapsed sample state and sequence step calculation |
| fm1_fw_runtime_eq_configure() | initializes/configures EQ coefficients and may reset filter history | Prepared configuration, applied by DSP owner | Uses transcendental coefficient calculations; do not assume cheap in callback |
| fm1_fw_runtime_eq_process() | mutates four biquad histories | DSP owner | Sequential sample processing; one writer |
| fm1_fw_runtime_dynamics_configure() | initializes/configures dynamics and may reset envelopes | Prepared configuration, applied by DSP owner | Uses expf/powf/log-derived parameter mapping; measure or precompute outside callback |
| fm1_fw_runtime_dynamics_process() | mutates high-pass, gate and compressor state | DSP owner | Sequential sample processing; one writer |
| fm1_fw_runtime_filter_pitch() | mutates pitch-guard history | DSP owner | One detector result stream; no concurrent call |
| fm1_fw_runtime_quantize_midi() | reads scale context | Any context only if immutable publication is proven | Prefer DSP owner or copied immutable context |
| fm1_fw_runtime_pitch_ratio() | mutates pitch-slew state | DSP owner | One pitch-control stream; no concurrent call |
| fm1_fw_runtime_pitch_shift_sample() | mutates pitch-shifter buffer/phase/index | DSP owner | Current wrapper can lazily initialize and clear 4096 floats on first use or sample-rate change |

## 4. Lifecycle and real-time hazards identified in source

### 4.1 Whole-runtime initialization
fm1_fw_runtime_init() calls memset(runtime, 0, sizeof(*runtime)). It clears sequence, EQ, dynamics, pitch shifter and all other state. It is lifecycle initialization only. Calling it from a control callback or during active audio would destroy live DSP state.

### 4.2 Lazy pitch-shifter initialization
fm1_fw_runtime_pitch_shift_sample() calls fm1_pitch_shifter_init() when the shifter is not initialized or sample rate changes. The initializer clears the entire Fm1PitchShifter object, including its 4096-float buffer (16 KiB). The reset function also clears the 4096-float buffer.

This means the first process call and a sample-rate transition can trigger a large memory clear in the audio path. The current API does not expose a separate prepare/activate lifecycle. Do not claim callback boundedness until this is addressed by an owner-approved API/design change or the cost is measured and accepted.

### 4.3 Configuration cost
EQ configuration calculates filter coefficients using sinf/cosf/sqrtf/powf and writes filter state. Dynamics configuration uses expf and powf-derived values and may reset state. These are configuration operations, not per-sample processing, but if called from app_render() they consume render budget and mutate live state.

A future design may compute a complete pending coefficient/configuration object outside the callback and apply it at a block boundary. That requires an explicit immutable handoff primitive and a source-level API design; it is not implemented here.

### 4.4 Per-sample processing
EQ and dynamics processing mutate filter/envelope histories. Pitch shift processing mutates its delay-line buffer and phase. Pitch guard and pitch slew mutate temporal state. These are not pure functions and cannot be split across CPU0/CPU1 by simply sharing the same runtime object.

### 4.5 Sequence timing
fm1_fw_runtime_tick() mutates sequence state and calls fm1_sequence_step_samples(), whose implementation uses double arithmetic. The PI32v2 platform audit has already identified unsupported soft-double helper risk. Sequence timing must be treated as a separate target-build/math-policy gate, not assumed portable to the target merely because host tests pass.

### 4.6 Pitch detector workspace
The runtime aggregate does not contain the PR #25 YIN workspace. That workspace is a separate caller-owned object and must have its own exclusive owner and static memory placement. Do not place it on a small callback stack or share it between concurrent detector invocations.

## 5. Proposed app lifecycle boundaries

The following is a logical allocation of responsibilities. It does not assert that the current CI probe implements these functions.

### app_init() — non-audio lifecycle
- Initialize the runtime exactly once.
- Initialize any detector workspace and other fixed DSP storage.
- Validate a complete default configuration and prepare DSP coefficients.
- Initialize ingress/session metadata and counters.
- Establish the audio sample-rate/block contract from the exact generated target configuration.
- Do not start DSP processing until all required state is valid.

### app_render() — bounded real-time owner
- Read only the callback-valid input pointer while inside the callback.
- Validate frame count/format against the compiled contract.
- Process one bounded block using state exclusively owned by this callback context.
- Apply only already-prepared configuration at a defined boundary; do not call whole-runtime init.
- Avoid allocation, locks, logging, UI, file/network operations and blocking waits.
- Emit deterministic output for invalid/missing input according to an owner-approved audio policy.
- Record only bounded diagnostics whose ownership is explicit.

### app_input_only()/app_frame() — control and UI
- Poll physical controls and UI events.
- Validate and enqueue semantic commands into a bounded command mechanism only after a target-supported publication primitive is selected.
- Do not directly mutate Fm1FirmwareRuntime or detector workspace.
- Read telemetry only from a properly published snapshot, not by reading live mutable DSP fields.

## 6. CPU1 assessment

CPU1 is not recommended for the first adapter candidate.

The existing runtime object cannot safely be concurrently accessed by CPU0 and CPU1. A valid split would require separate stage state and explicit buffers, for example:
- CPU0 owns ingress and stage A state;
- CPU1 owns a disjoint stage B state;
- sample buffers have explicit producer/consumer leases;
- CPU0 waits for completion before reusing shared storage;
- all work completes within the ALNK0 render deadline.

That design would still need target proof of CPU1 execution cost, mailbox latency, stack budget, failure fallback and shared-memory ownership. The BSP's one-job mailbox is not a streaming queue. The documented 8 ms worker timeout is a fault threshold, not a suitable audio deadline.

No stage split is selected. CPU1 remains an option only after CPU0 baseline timing and a target resource profile exist.

## 7. Candidate block-level processing order — logical only

This order describes a possible adapter orchestration, not a committed signal-flow or product feature decision:

1. Acquire callback-scoped input and validate metadata.
2. Apply session-generation/discontinuity handling.
3. Convert stereo interleaved input to the detector/DSP working representation under an explicit mono policy.
4. Run pitch estimation with an exclusively owned persistent workspace.
5. Apply pitch guard and scale/sequence target logic.
6. Apply pitch-slew ratio.
7. Process dynamics and EQ with persistent state.
8. Process pitch shift only after its buffer has been initialized outside the active render callback.
9. Write stereo output according to the approved channel and monitoring policy.
10. Publish a compact telemetry snapshot through a proven mechanism.

The exact ordering of pitch shift, dynamics, EQ, dry/wet mix, monitor and bypass is a product audio-design decision and is not approved by this document.

## 8. Required gates before an implementation proposal

1. **Target config:** exact generated APP_BLOCK, HALF_FRAMES, REND_FRAMES, sample rate, USB route and CPU2 flags.
2. **Target build closure:** compile all intended runtime/DSP sources with no unsupported double helpers or unresolved math symbols.
3. **Memory:** linked RAM/stack/pool reports include runtime, 16 KiB pitch shifter, detector workspace, ingress buffers and UI state.
4. **Lifecycle:** separate prepare/init/configure/reset operations from per-block processing; identify every possible large clear and coefficient calculation.
5. **Command publication:** choose a BSP-proven bounded control-to-audio handoff. No generic atomics or volatile-only assumptions.
6. **Single-owner proof:** source-level call graph proves only the DSP owner mutates runtime and workspace.
7. **WCET:** measure complete callback worst-case under pitch detection, dynamics, EQ, pitch shifting and command adoption at the exact supported block/rate.
8. **Failure semantics:** approve stop, restart, invalid input, USB disconnect, stale generation, underrun and bypass behaviour.
9. **Hardware gate:** separately validate real host playback, output, disconnect/reconnect and physical controls. CI compile/link is not hardware proof.

## 9. Conclusion

The current portable runtime is a mutable state aggregate, not a thread-safe service. Its API divides naturally into lifecycle, configuration, per-block/per-sample state mutation and read-only operations. Two concrete callback hazards are visible in source: lazy pitch-shifter initialization clears 16 KiB, and EQ/dynamics configuration performs coefficient calculations and state mutation. Sequence timing also retains a double-precision target blocker.

The smallest defensible initial adapter proposal is one CPU0 DSP owner with explicit lifecycle separation and no asynchronous sample queue. It remains a design proposal until target build, memory, publication and WCET gates are satisfied.

No product source, tests, target configuration, CI, PR, branch topology, release artifact, license or stock firmware changed. No target build, install, flash or hardware test was performed.
