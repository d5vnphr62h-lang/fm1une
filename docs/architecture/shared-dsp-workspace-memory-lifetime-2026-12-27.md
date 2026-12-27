# FM Tune / FM1UNE — shared DSP workspace and memory-lifetime review

Date: 2026-12-27
Status: Documentation/design note only. No firmware or WebPlayer code changed.

## Evidence classification

- **PROVEN — source-inspected (Plaits reference only):** Plaits constructs a 16 KiB BufferAllocator and calls `allocator->Free()` before each registered engine's `Init`. Sources: https://github.com/pichenettes/eurorack/blob/f4cfa7697095a28d292bff758beb51deb49b5a86/plaits/plaits.cc and https://github.com/pichenettes/eurorack/blob/f4cfa7697095a28d292bff758beb51deb49b5a86/plaits/dsp/voice.cc.
- **DERIVED:** this reuses the same allocator address space across successive engine initializations.
- **HYPOTHESIS / PROPOSED (FM Tune):** sequential DSP phases may share temporary scratch if their lifetimes are proven non-overlapping.
- **NOT PROVEN:** that the current FM Tune pipeline has the required sequential phases, that its scratch allocations fit one arena, or that this reduces RAM.

## FM Tune memory-lifetime candidates — hypotheses

Potential buffers to inspect, not confirmed current allocations:
- transform/window scratch used during analysis;
- pitch candidate and correction scratch;
- resampling or format-conversion scratch.

Potentially long-lived resources that must remain distinct until source proves otherwise:
- input/history ring and analysis history spanning hops;
- overlap-add or output FIFO state spanning render blocks;
- input/output audio blocks and transport/monitor buffers;
- state referenced asynchronously by WebAudio or firmware consumers.

The C firmware runtime and browser AudioWorklet should only be required to share equivalent capacity/lifetime contracts after their actual implementations are inspected. Allocating typed arrays during processor initialization and reusing them in the hot path is a proposed JS practice, not evidence that current AudioWorklet code already satisfies it.

## Stereo and monitor paths — arithmetic and unknowns

Planar and interleaved stereo have the same sample payload for the same sample type and frame count. Count each simultaneously live input/output channel and conversion/resampling copy. This is arithmetic, not a measured FM Tune memory profile.

Whether FM Tune currently exposes stereo paths, how its buffers are laid out, and whether an in-place transform is safe remain **UNKNOWN** pending exact source inspection.

## Required evidence

1. Inspect the exact firmware/runtime and WebPlayer source revisions.
2. Draw the DSP stage graph; label each buffer's first write, last read, owner and lifetime.
3. Calculate peak live bytes across sample rates, quantum sizes, channel counts and correction modes.
4. Add exact-capacity/overflow tests for any future C allocator.
5. Verify typed-array capacities and hot-path allocation behaviour in JS where measurable.
6. Verify numerical parity and audio timing at the same candidate commit; target/hardware timing remains a separate gate.

Do not adopt Plaits' 16 KiB constant. No FM Tune arena size or RAM saving is currently established. This note does not authorize implementation, merge or firmware flashing.