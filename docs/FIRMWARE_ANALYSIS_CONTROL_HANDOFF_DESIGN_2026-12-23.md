# FM1UNE firmware analysis and control handoff design — 2026-12-23

## Status

Design gate only. This document does not claim that concurrent handoff is implemented or target-safe. The current `Fm1FirmwareRuntime` remains single-owner: configure, reset, block processing, detector push and detector estimate must be serialized.

## F-04 — pitch-analysis scheduling

### Required ownership split

- **Audio producer:** owns the real-time input path. It must not call `fm1_pitch_detector_estimate()`.
- **Analysis consumer:** owns a separate `Fm1PitchDetectorState`. It drains copied samples into that private state and runs YIN at a controlled cadence.
- **Result consumer:** reads a compact pitch-result snapshot (voiced flag, frequency, confidence, sequence number/sample position). It must never read the analysis detector's mutable arrays directly.

The current detector state cannot be shared between producer and estimator: `push()` mutates the ring while `estimate()` reads the ring and overwrites difference/CMND work arrays. Concurrent access is a C data race.

### Candidate bounded handoff

A single-producer/single-consumer (SPSC) sample ring is the preferred candidate only if the actual target supports lock-free atomic indices:

- Fixed power-of-two capacity, initially evaluate 2048 float samples (8 KiB payload).
- Producer writes a sample slot, then publishes the new head with release ordering.
- Consumer observes head with acquire ordering, copies available samples into its private detector, then publishes tail with release ordering.
- Producer observes tail with acquire ordering before reusing a slot.
- On full: drop the newest sample; never advance the consumer-owned tail and never overwrite unread data.
- Track dropped-sample count outside the real-time path or via a separately validated bounded counter.
- Analysis cadence is driven by accumulated samples and a minimum hop; do not estimate once per audio callback.

This is a candidate contract, not implemented code. C11 atomics are not automatically lock-free on the FM-1 target. Before enabling the queue, the target build must verify `atomic_is_lock_free()` for both indices and inspect generated code. If not lock-free, use a target-provided ISR/task-safe primitive or keep the feature disabled; do not silently fall back to a mutex in the callback.

### Memory and latency

The proposed queue adds 8192 bytes for samples, plus indices/alignment. A private analysis detector adds approximately 16 KiB for its sample/difference/CMND arrays. This can add about 24 KiB beyond the existing runtime detector state if the current detector remains allocated. A target RAM map and lifetime review are mandatory before selecting this architecture.

The consumer must drain fast enough to avoid sustained overflow. Overflow is observable data loss, not a reason to block the producer. WCET and cadence must be measured for worst-case 65 Hz and 1000 Hz inputs at the supported sample rate.

## F-07 — control-to-audio parameter handoff

### Ownership

The audio task is the sole writer of mutable DSP processing state. UI, MIDI and host callbacks must not call stage configure/reset functions on a live runtime.

### Candidate event queue

Use a separate bounded SPSC queue for normalized parameter events:

- Each event contains a stable parameter ID, normalized value, and monotonically increasing sequence number.
- Producer is the serialized control/MIDI ingress task; consumer is the audio task at a block boundary.
- Queue-full policy is explicit: coalesce latest value per parameter in a control-side staging snapshot where feasible; otherwise reject newest and expose an overflow diagnostic. Never block the audio consumer.
- Consumer validates ranges and applies only prevalidated, bounded parameter updates. Expensive coefficient calculation, `expf()`, `powf()`, memory clearing and stage reinitialization must occur outside the audio callback; publish prepared coefficient snapshots or apply bounded scalar ramps.
- Configuration changes that reset large state require a separate non-real-time transition protocol, not an ordinary parameter event.

As with F-04, atomic lock-freedom and target ISR/task semantics must be proven. No mutex, allocation, logging, or unbounded retry loop is permitted in the audio callback.

## Acceptance tests required before implementation is accepted

1. Producer/consumer wraparound and empty/full transitions.
2. Full-queue drop policy and exact dropped-event/sample accounting.
3. No overwrite of unread slots under stress.
4. Sequence-number ordering and parameter coalescing semantics.
5. Sanitizer and long-run host stress tests.
6. Compile-time and runtime atomic lock-free checks on the actual FM-1 compiler/MCU.
7. Target WCET, stack and RAM measurements under simultaneous audio, MIDI and analysis load.
8. Pitch fixtures retain the existing 65–1000 Hz range and existing RMS/voicing contract.

## Explicit non-claims

No SPSC queue, concurrent parameter transport, target atomic guarantee, target WCET, or firmware readiness is claimed by this design note. Until these gates pass, the existing single-owner runtime contract remains mandatory.
