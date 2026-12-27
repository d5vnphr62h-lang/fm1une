# FM1UNE audio ingress and DSP workspace ownership contract — draft

**Date:** 27 December 2026  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Status:** Architecture contract draft for review; not an implementation authorization  
**Docs branch:** `architecture/interspecs-runtime-ownership-2026-12-27`  
**Branch HEAD before this document:** `2ac1ebd14b017dd009e5edf9a7a98209efdd9679`

## 1. Purpose and non-goals

This document defines the ownership boundaries that must be resolved before integrating PR #25's audio-input model with the firmware-first runtime baseline in PR #24.

It is not a concrete target implementation, queue-size decision, lock-free algorithm, scheduler design or approved memory budget. Those require the exact FM-1 SDK/BSP, target task/ISR call graph and measured workload. It does not authorize product-source changes, branch creation, PR changes, firmware installation or flashing.

## 2. Source facts that constrain the design

At PR #25 head `ba87602de2fe06dc4ab9ff8ef6550ba18f294b54`:

- `Fm1AudioInput` is explicitly a mutable, non-thread-safe control-plane object.
- Its API expects the caller to serialize init/configure/start/stop and telemetry mutations.
- `fm1_audio_input_make_snapshot()` copies fields into `Fm1AudioInputSnapshot`; the copy itself is not atomic publication.
- Reconfiguration and stop advance a generation and discontinuity count; dropped-block count is cumulative.
- `FM1_AUDIO_SOURCE_FM1_USB_HOST` is reserved and rejected by source validation.
- The audio-input model contains no DMA/USB Audio ingress, sample-block queue, ring buffer, ISR publication mechanism or overrun recovery implementation.
- PR #25's runtime header defines `Fm1PitchDetectWorkspace` with two 1024-float arrays (8192 bytes total) and says it must not live on a small real-time callback stack.
- The same header exposes runtime pitch detection up to 2048 samples, but that does not establish that the workspace and runtime are safely owned by the actual target audio callback.
- PR #24's runtime is one caller-owned mutable aggregate. It is not safe to concurrently mutate from UI/control and process from an audio callback without a defined ownership/serialization mechanism.

## 3. Required ownership model

The following is the minimum contract to be satisfied. The named roles are logical ownership roles, not assumed FM-1 SDK task names.

| Resource | Single owner | Other context may do | Forbidden |
|---|---|---|---|
| Mutable `Fm1AudioInput` control state | Serialized control-plane context | Submit control requests through a bounded command mechanism | Direct mutation from ISR/audio callback or unsynchronized UI access |
| Published `Fm1AudioInputSnapshot` | Audio-side consumer owns its local immutable copy | Control plane may prepare a new snapshot and publish it through a proven handoff | Concurrent plain-struct copy/read without publication protocol |
| Hardware/DMA ingress buffer | Hardware driver/ingress ISR until ownership transfer | Signal completion and enqueue a descriptor/index | DSP retaining a pointer after driver reuses the buffer |
| Audio block queue/ring | Explicit producer/consumer pair (SPSC only if proven exactly one producer and one consumer) | Transfer fixed-size descriptors or blocks | Multiple producers/consumers using an SPSC structure; unbounded allocation or waiting in ISR |
| DSP input block | Audio/DSP processing context for the duration of processing | Read immutable samples and metadata | Mutating the block while DSP reads it; retaining a transient pointer beyond its lease |
| `Fm1FirmwareRuntime` | One designated DSP owner | Control context submits commands; DSP applies them at defined boundaries | Concurrent lifecycle/configure/process calls on the same runtime |
| `Fm1PitchDetectWorkspace` | Same DSP owner as detector call, persistent static/BSS or dedicated audio arena | Reuse sequentially after a detector call completes | Sharing across concurrent detector calls; stack allocation in a constrained callback; reuse while a call is active |
| Pitch estimate output | DSP owner during write; then copied/published as immutable result | UI/telemetry reads a published copy | UI reading a struct while DSP mutates it |
| Counters/telemetry | One owner per counter or defined atomic/message handoff | Read snapshots | Unspecified cross-context increments/reads on plain integers |

## 4. Control-to-audio publication

A correct implementation must provide a defined boundary for configuration changes:

1. Control context validates a requested source/format change and updates its private mutable session model.
2. It creates a complete immutable snapshot with a new generation.
3. It publishes the snapshot through a target-supported, bounded and documented handoff. A plain assignment or copy is insufficient if reader and writer can overlap.
4. Audio/DSP context adopts the new snapshot only at a defined block boundary.
5. On generation change, queued blocks from older generations are discarded or explicitly handled under a documented transition policy before DSP consumes new-session data.
6. Stop/reconfigure must prevent stale blocks from being interpreted as current-session audio.
7. Publication failure or command-queue saturation must have an explicit response; it must not silently leave control and audio contexts believing different sessions are active.

The exact publication primitive (critical section, double buffer with atomic index, message queue or another BSP-supported mechanism) remains **unselected** until interrupt priorities, memory ordering guarantees and SDK primitives are verified.

## 5. Audio block transport contract

Every block delivered to DSP must carry enough metadata to validate it without consulting mutable control state:

- session generation;
- sample rate;
- channel count and sample representation;
- frame count;
- sequence number or monotonic block index;
- discontinuity/overflow indication;
- buffer identity or bounded ownership token.

The transport must define:

- maximum block size and fixed storage capacity;
- producer and consumer identities;
- whether descriptors or sample payloads are copied;
- when ownership transfers and when storage may be reused;
- queue-full behavior;
- stale-generation handling;
- missing/late block handling;
- source stop/restart flush behavior;
- channel-to-mono conversion point and policy for pitch detection;
- treatment of non-finite samples and malformed format metadata.

No numeric queue capacity is specified here. It must be derived from measured worst-case producer/consumer latency, block cadence, target RAM budget and recovery requirements. A drop policy must be bounded and deterministic; an ISR must never wait for the consumer.

## 6. DSP runtime and workspace lifecycle

- Exactly one DSP context owns each mutable `Fm1FirmwareRuntime` instance.
- Lifecycle initialization is a one-time owner-controlled operation. Do not call `fm1_fw_runtime_init()` as a partial reset while processing is active; it clears the runtime aggregate.
- Configuration changes are commands applied by the DSP owner at safe block boundaries.
- The YIN workspace is persistent and exclusive to the detector invocation. Its current declared arrays consume 8192 bytes, excluding alignment, other runtime state and stack.
- If pitch detection and other DSP stages run in different contexts, they require separate workspaces and explicit result handoff; sharing one workspace is prohibited.
- Workspace sizing must match the maximum detector frame and the actual detector implementation. Do not assume the PR #25 2048-sample runtime cap applies to every lower-level path or later decimated implementation.
- Any lazy initialization or large buffer clear in a real-time path must be measured and, if necessary, moved to a non-real-time initialization phase. The existing pitch-shifter initialization behaviour remains a separate known concern.

## 7. Discontinuity, overflow and recovery semantics

The implementation candidate must define observable state transitions for:

| Event | Required semantic outcome |
|---|---|
| Queue full / ingress overrun | Drop a whole block or a documented bounded unit; increment a correctly owned counter; mark discontinuity; never overwrite a block currently owned by DSP |
| Generation changes | Old-generation blocks cannot be processed as current audio |
| Missing block / sequence gap | Reset or re-prime detector history according to a documented policy; do not interpolate silently across unknown audio |
| Stop | Stop accepting new blocks, invalidate or drain old-generation blocks according to a bounded policy, and publish stopped state |
| Restart | Start with a new generation and clean DSP ingress history; no stale samples may leak across sessions |
| Invalid format or unsupported source | Reject before publication and retain a consistent prior state or explicit error state |
| DSP overrun | Record a bounded diagnostic and define whether the block is dropped, processing bypassed or stream stopped; do not block ingress |

The current PR #25 counters do not by themselves implement these transport semantics. In particular, incrementing `dropped_blocks` is not a queue-overflow policy.

## 8. Timing and memory evidence required before implementation acceptance

The target candidate must provide:

1. Exact FM-1 board revision, SDK/BSP and toolchain identity.
2. Task/ISR call graph with priorities, ownership and maximum execution contexts.
3. Audio block cadence and worst-case producer/consumer timing.
4. Queue and payload storage calculation, including alignment and DMA constraints.
5. Static/BSS, heap (if any), stack and total RAM section reports from the linked ELF/map.
6. Worst-case DSP execution time at supported sample rates and block sizes, including detector, EQ, dynamics, pitch shift and control-boundary work.
7. Overrun and recovery measurements under stress.
8. Generated assembly / undefined-symbol audit proving the target math policy is respected.
9. Exact source SHA and reproducible compile/link CI artifacts.

Host tests can verify deterministic state-machine and queue semantics but cannot substitute for target timing, interrupt-safety or RAM evidence.

## 9. Open decisions — no inferred defaults

The following remain open and must not be silently selected:

- actual audio ingress producer and consumer contexts;
- supported physical input sources and exact FM-1 USB host capability;
- block size, queue capacity and storage placement;
- publication primitive and memory-ordering guarantees;
- whether payload blocks are copied or passed by descriptor;
- overflow/drop and recovery policy;
- channel downmix and pitch-detector input contract;
- DSP block-boundary configuration semantics;
- target RAM, stack and WCET budgets;
- expected detector classification at RMS 0.0020, 0.0025 and 0.0030;
- exact 65 Hz / 48 kHz / N=2048 acceptance and 2.75-cycle boundary semantics.

## 10. Review gates

**Gate O1 — platform facts:** identify the exact target SDK/BSP primitives and real call graph.  
**Gate O2 — ownership:** approve one owner per mutable resource and all handoff boundaries.  
**Gate O3 — transport:** approve bounded block transport, generation handling and overflow semantics.  
**Gate O4 — DSP memory/timing:** approve workspace placement, total RAM and measured WCET.  
**Gate O5 — integration candidate:** only after O1–O4, authorize a separate candidate branch and selective source integration.  
**Gate O6 — target verification:** compile/link and inspect artifacts; no install or flash unless separately authorized.

## 11. Change control

This is a documentation-only draft. It does not change product source or tests, does not create an integration branch, and does not modify existing PRs. No rebase, merge, cherry-pick, deployment, firmware installation or flash is performed. No licence or stock firmware change is made.
