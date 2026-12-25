# FM1UNE portable firmware block contract — 2026-12-23

## Purpose

This document describes the host-testable mono block API introduced in `firmware/portable/fm1_firmware_runtime.{h,c}`. It is an adapter contract, not an FM-1 hardware specification.

## API limits

- Format: mono, interleaved concept not applicable, float32 samples.
- Maximum frames per call: `FM1_FW_RUNTIME_MAX_BLOCK_FRAMES = 256`.
- Sample-rate argument: 8,000–192,000 Hz; every enabled stage must already be configured at exactly that rate.
- Input/output: non-null for nonzero frame counts; exact in-place aliasing is supported.
- Invalid configuration, unsupported flags, null nonzero buffers, or over-limit frame counts return 0 before output is written.
- A zero-frame call is a valid no-op and may return current sequencer outputs.

The 256-frame ceiling is deliberately a portable API bound. It is not a claim that FM-1 hardware uses 256-frame callbacks. A target adapter must split a larger callback buffer into bounded chunks.

## Stage order

For each frame, enabled stages run in this exact order:

1. Dynamics (input trim, high-pass, gate and compressor)
2. Four-band EQ
3. De-esser
4. Character processing
5. Pitch shifter

The optional pitch-detector feed receives the finite raw input sample before the effects chain. The block function only pushes samples into the detector ring; it never invokes YIN estimation.

The sequencer advances once after the block using the supplied frame count and sample rate.

## Real-time restrictions

The block function performs no dynamic allocation, locks, logging, storage access, configuration, state clearing, or pitch estimation. All stage configuration and pitch-shifter initialization must happen outside the real-time processing call.

The function has a single-owner contract. Configuration, reset, block processing, detector estimation, and sequencer mutation for one runtime must be serialized by the integrating application. It is not a concurrent UI/audio parameter transport mechanism.

## Channel ownership

This API is mono and stateful. Do not process left and right channels sequentially through the same runtime instance: filter histories, detector history, pitch-shifter delay state, and character phase would be shared. Until a target stereo architecture is defined, use one independent runtime per channel or provide a separately designed stereo-aware DSP layer. The RAM cost of duplicated runtime state must be measured before choosing either approach.

## Detector scheduling gap

YIN estimation is computationally heavier than per-sample detector feed. It must not be called from the audio callback. Because the current detector ring is mutable state, calling estimate concurrently with callback pushes is not safe under this single-owner API. A future target adapter must choose and test a concrete handoff (for example, a bounded frame snapshot or SPSC queue) and prove its memory cost, overflow behavior, synchronization semantics, and analysis cadence on the actual C11 toolchain.

## Required target validation

Before claiming firmware readiness, confirm the FM-1 board revision, MCU, toolchain/ABI, audio sample format, channel count, callback quantum, DMA buffer ownership, memory map, task priorities, concurrency primitives, and recovery/bootloader path. Then measure per-stage and complete-chain worst-case execution time, stack use, and static RAM under the actual target build.
