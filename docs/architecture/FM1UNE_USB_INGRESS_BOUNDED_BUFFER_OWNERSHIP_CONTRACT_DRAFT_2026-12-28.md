# FM1UNE USB ingress bounded-buffer and ownership contract — 2026-12-28

Status: DESIGN PROPOSAL / documentation-only. Not owner-approved implementation requirements. No code, tests, build configuration or firmware changed.

## 1. Scope and evidence baseline

This contract applies only to the computer-to-FM-1 USB playback route exposed to an application through `APP_USB_ROUTE` and `plat_usb_audio_in()`.

Pinned sources:
- `tidelands/fm1-base@ef33f45cd9ed0b999e897378cb549922cf6f0176`
- `hugelton/felucca-bsp@5e54988edf17cb2c189de1c1abbfcbbc92541824`

Related source audits:
- `FM1UNE_USB_PLAYBACK_INGRESS_EXACT_PLATFORM_CONTRACT_2026-12-28.md`
- `FM1UNE_USB_PLAYBACK_BSP_PACKET_TO_APP_TRACE_2026-12-28.md`
- `FM1UNE_RUNTIME_OWNERSHIP_SOURCE_AUDIT_2026-12-27.md`
- `FM1UNE_TARGET_RUNTIME_INTEGRATION_GAP_AUDIT_2026-12-27.md`

The platform supplies a callback-scoped stereo interleaved block in 24-bit signal range represented by `int32_t`. The app must not retain the pointer after `app_render()`. The USB wire stream is 16-bit stereo / nominal 44.1 kHz by default; optional 24-bit playback alternate exists. The BSP ring and clock adaptation are platform-owned.

## 2. Goals and non-goals

Goals:
- Never retain or dereference the platform input pointer after `app_render()`.
- Never allocate memory in the real-time render callback.
- Bound memory, queueing delay and work per callback.
- Give every sample block one explicit owner at every stage.
- Make loss, discontinuity, stream stop and restart observable.
- Prevent a consumer from reading a slot while the producer is writing it.
- Keep ingress copying and any synchronous work within the render deadline.

Non-goals:
- This contract does not select the actual worker execution context.
- It does not claim that a general-purpose RTOS task, lock-free queue, C11 atomics or generic ISR publication primitive exists on FM-1.
- It does not authorize concurrent access to the existing mutable `Fm1FirmwareRuntime`.
- It does not specify a final queue capacity, target sample rate conversion policy, or product UX.
- It does not prove target WCET, RAM fit or end-to-end latency.

## 3. Data block contract

A logical block contains exactly one app-render input block:
- `frames = REND_FRAMES` for the current render invocation.
- `channels = 2`.
- `format = signed 24-bit signal carried in int32_t`.
- `layout = interleaved L, R`.
- `sample_rate = FM-1 app render domain`; do not label it 44,100 Hz until the exact target configuration and clock contract confirm that.
- `sequence`: monotonically increasing block sequence, with wrap-safe comparison.
- `stream_epoch`: increments on each observed stop/restart, route reset or format discontinuity.
- `flags`: at minimum VALID, SILENCE, DISCONTINUITY, OVERRUN_BEFORE, UNDERRUN_BEFORE and FORMAT_CHANGE.
- `frame_count`: explicit, even if current contract uses fixed-size blocks.

A block must not contain a borrowed pointer to platform memory. Samples are copied into slot-owned storage before the callback returns.

The producer must determine the platform API result only within the callback. A returned silence block is not necessarily proof of an active USB stream; stream activity and BSP diagnostics must be tracked separately if the platform exposes them.

## 4. Ownership state machine

Each fixed slot has exactly one state:

1. FREE — available for producer reservation.
2. WRITING — exclusively owned by callback producer; sample copy and metadata construction in progress.
3. READY — fully written and published; immutable to producer.
4. READING — exclusively owned by consumer; producer cannot reuse it.
5. FREE — consumer has completed processing and released it.

Allowed transitions:
- Producer: FREE → WRITING → READY.
- Consumer: READY → READING → FREE.

Forbidden transitions:
- WRITING → READING.
- READY → WRITING without consumer release.
- READING → WRITING.
- Any simultaneous writer/reader access to the same slot.
- Retaining platform pointer in any slot metadata.

Publication of READY and release to FREE require a proven target synchronization mechanism. A `volatile` flag alone is insufficient evidence. The existing CPU0↔CPU1 mailbox `csync` contract cannot be generalized to an arbitrary queue without a separate proof.

## 5. Producer contract: app_render callback

Within each callback:
1. Read the platform input pointer only while the callback is active.
2. Confirm the expected frame count and format for this build.
3. Reserve a FREE slot using the selected, target-proven queue mechanism.
4. If a slot is available, copy exactly `2 * REND_FRAMES` samples into that slot.
5. Write sequence, epoch, frame count, flags and any timestamp/counter metadata.
6. Publish the slot READY using the proven synchronization operation.
7. Return without waiting for the consumer and without allocating memory.

The callback must not:
- block on a mutex, semaphore, worker completion or I/O;
- wait for a free slot;
- run an unbounded retry loop;
- mutate a slot in READY or READING;
- retain `plat_usb_audio_in()` beyond callback return;
- reset or reinitialize the whole runtime;
- clear large DSP workspaces;
- perform logging, file I/O, network I/O or dynamic allocation.

If no FREE slot exists, the callback must apply a preselected bounded overflow policy and return. It must not block.

## 6. Consumer contract

The consumer:
1. Acquires only a READY slot using the proven synchronization mechanism.
2. Transitions it to READING.
3. Processes only that slot's immutable sample block and metadata.
4. Releases it to FREE after all reads finish.
5. Never retains slot sample pointers after release.

The consumer must be the exclusive mutating owner of any runtime/workspace it uses. Until the exact execution topology proves this, the existing `Fm1FirmwareRuntime` must not be shared concurrently between callback and worker contexts.

If processing must happen in the audio callback, the architecture is a synchronous bounded pipeline, not a producer/consumer queue. Its full DSP WCET must then be measured against the render deadline before acceptance.

## 7. Queue capacity and latency budget

Capacity is deliberately parameterized until the actual target `REND_FRAMES`, callback cadence, worker scheduling and RAM budget are known.

Let:
- `B` = frames per render block;
- `F` = actual app render sample rate in frames/second;
- `N` = number of queue slots;
- `T_b = B / F` = duration represented by one block;
- `T_q,max ≈ (N - 1) * T_b` = maximum queueing delay before service, excluding processing and output buffering.

Required constraints:
- `N >= 2` if a separate producer and consumer are proven; this is a minimum structural bound, not a recommended latency target.
- Select `N` from a measured worst-case consumer service gap and explicit maximum latency budget, not by convenience.
- Include slot memory in the actual linker map and RAM budget:
  `M_slots = N * B * 2 * sizeof(int32_t)`, plus metadata/alignment.
- Include all existing DSP workspaces, stacks, DMA buffers and platform pools in the same RAM accounting.
- If the required N violates RAM or latency constraints, reject this topology or redesign the processing schedule; do not silently enlarge buffers.

No concrete value for N is approved by this document.

## 8. Overflow, underflow and discontinuity policy candidates

These are policy choices requiring owner approval. Do not mix them implicitly.

### Overflow (producer has no FREE slot)
Candidate A — drop newest:
- Keep already queued audio in order.
- Drop the current callback block.
- Increment `ingress_drop_newest`.
- Mark the next successfully queued block DISCONTINUITY and OVERRUN_BEFORE.

Candidate B — drop oldest READY:
- Producer may reclaim only a READY slot after a proven atomic ownership transition.
- Never reclaim READING.
- This reduces staleness but adds synchronization complexity and risks violating FIFO continuity.
- Do not implement without a target-proven queue primitive and explicit owner approval.

Candidate C — stop/re-prime:
- Invalidate queued blocks, advance stream epoch, reset the consumer pipeline through its owner, and restart from a clean boundary.
- Requires a safe lifecycle handshake; callback must not directly reset consumer-owned DSP state.

### Underflow (consumer has no READY slot)
- Consumer must not read stale or partially written data.
- The output policy (silence, hold-last, bypass, or other) is a separate product decision.
- For pitch correction, stale-frame replay can produce audible discontinuity and incorrect pitch state; no default is selected here.
- Increment `ingress_consumer_underflow` and mark the next valid block DISCONTINUITY.

### Stream stop / disconnect / restart
- Increment stream epoch when a reliable stream-state transition is observed.
- Stop consuming old-epoch blocks after the transition is committed.
- Do not assume a zero-filled block means stream active or inactive.
- Re-prime DSP state only from its exclusive owner, not from an unrelated callback/ISR.
- Preserve counters across restart where practical; reset only under an explicit diagnostics lifecycle.

### Format / alternate-setting change
- Treat any change in sample format, channel count, frame count or app render rate as a discontinuity.
- Reject unsupported format rather than reinterpret samples.
- The default USB wire stream is 16-bit stereo/44.1 kHz; optional OUT_24 changes wire sample width. App-facing conversion remains in the platform path.
- Re-check the actual target build flags and host-selected alternate setting.

## 9. Diagnostics contract

Minimum counters:
- `ingress_blocks_seen`
- `ingress_blocks_published`
- `ingress_drop_newest`
- `ingress_drop_oldest` (if policy B is approved)
- `ingress_consumer_underflow`
- `ingress_discontinuities`
- `ingress_epoch_changes`
- `ingress_queue_high_water`
- `ingress_max_consumer_gap_ticks`
- `ingress_max_copy_ticks`
- `ingress_max_process_ticks`

Counters must have one writer or a target-proven synchronization scheme. They must not introduce unbounded callback work. Define counter width and wrap handling before implementation.

BSP USB counters (packets, underruns, overruns, missed tokens, stalls, active alternate setting) remain separate from FM1UNE queue counters. Do not conflate BSP ring loss with app-queue loss.

## 10. Required target proof before implementation acceptance

1. Exact call graph: audio IRQ, render function, app callback, USB service, optional CPU1 dispatch and consumer context.
2. Actual `REND_FRAMES`, `HALF_FRAMES`, callback cadence and render deadline from the candidate build.
3. Synchronization primitive proof for producer publication and consumer release, including compiler/CPU ordering and interrupt nesting.
4. Runtime/workspace owner table proving one mutating owner per state aggregate.
5. Static RAM calculation and linker-map confirmation for slots, runtime, DSP workspace, stacks and platform pools.
6. Worst-case copy cost and processing WCET under realistic load, including contention and interrupt latency.
7. Stress tests for bursty service, prolonged consumer stall, repeated disconnect/reconnect, format change, sequence wrap, queue full/empty and corrupted metadata.
8. Hardware tests for real USB host playback, stream stop/restart, alternate-setting negotiation and end-to-end latency.
9. Explicit rollback path for any later firmware deployment; this document does not authorize deployment.

## 11. Decision log and unresolved choices

Not decided:
- synchronous callback processing versus a separate consumer;
- the actual consumer execution context;
- queue primitive and memory-ordering proof;
- slot count and maximum latency budget;
- overflow policy (drop newest / drop oldest READY / stop and re-prime);
- underflow output behaviour;
- timestamp clock source;
- whether host-attached USB ingress is an accepted product mode.

The only source-grounded constraints are the callback-scoped platform input block, its stereo int32 app-facing representation, and the BSP route behaviour described in the linked source audits.

## 12. Change boundary

Documentation only. No product source, tests, firmware runtime, CI, build configuration, PR, branch topology, release artifact, license or stock firmware changed. No install, flash, deploy or hardware modification performed.
