# FM Tune / FM1UNE — shared DSP workspace and memory-lifetime review

Date: 2026-12-27
Status: Documentation/design note only. No firmware or WebPlayer code changed.

## Plaits reference pattern

Plaits initializes each mutually exclusive synthesis engine against the same fixed 16 KiB arena by resetting a bounded BufferAllocator before each engine's Init. The transferable idea is to share **scratch whose lifetimes do not overlap**, not to share persistent DSP history or active I/O buffers.

## FM Tune applicability

A pitch-correction pipeline has several different lifetime classes:
- persistent input/history ring and analysis-window history across hops;
- transform/window scratch used during one analysis phase;
- pitch candidate / correction scratch used during a later phase;
- overlap-add or output FIFO state spanning render blocks;
- audio input/output blocks and transport/monitor buffers.

The transform and candidate work areas may be candidates for reuse only if their phases are sequential and no pointer or consumer survives the handoff. Input history, overlap-add state, output queues, and simultaneously live input/output buffers must remain independently owned.

The firmware-first C runtime and browser AudioWorklet should follow equivalent memory-lifetime contracts. In C, prefer fixed aligned arrays plus a bounded initialization-time arena. In JS, allocate typed arrays during processor/module initialization and reuse them; do not create arrays, typed arrays, or other garbage-producing objects inside the per-sample/per-quantum hot path.

## Stereo and monitor paths

If the product exposes stereo input/output or monitor/bypass paths, count each simultaneously live channel buffer and any conversion/resampling copy. Planar and interleaved stereo carry the same sample payload. An in-place transform or shared scratch buffer is acceptable only after read/write dependencies, aliasing, and asynchronous WebAudio/firmware ownership are proven.

## Required evidence

1. Draw the DSP stage graph and label each buffer's first write, last read, owner, and lifetime.
2. Calculate peak live bytes for supported sample rates, quantum sizes, channel counts, and correction modes.
3. Add exact-capacity and overflow tests for the C allocator.
4. Add JS tests that verify typed-array capacities and no per-quantum allocation in the hot path where measurable.
5. Verify numerical parity and audio timing at the same candidate commit; hardware timing remains a separate gate.

Do not adopt Plaits' 16 KiB constant. The required arena size must come from FM Tune's own stage-liveness analysis and target RAM budget. This note does not authorize implementation, merge, or firmware flashing.