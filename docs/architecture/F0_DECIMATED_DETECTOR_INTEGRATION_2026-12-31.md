# Decimated F0 detector integration — 31 December 2026

## Scope

This candidate adds an opt-in anti-aliased factor-2 detector path for 4096-sample mono frames at 44.1 kHz or 48 kHz. A 63-tap Blackman-windowed FIR produces 2048 samples for the YIN core. The supported lower-frequency boundary is 65 Hz.

The path is exposed by `fm1_pitch_detect_yin_decimated()` and `fm1_fw_runtime_detect_pitch_decimated()`. It is not yet wired into the physical FM-1 audio callback. Existing direct YIN callers retain their 0.008 RMS floor and 2048-sample frame contract.

## Detector contract

- Input: exactly 4096 finite float samples; sample rate exactly 44100 or 48000 Hz.
- Original-frame RMS gate: 0.0025.
- Decimator: 63-tap FIR, unity DC gain, factor 2, output length 2048.
- YIN rate: input sample rate / 2.
- Decimated YIN RMS gate: 0.0025.
- Workspace: 2048 float decimated samples plus two 1024-float YIN arrays (16 KiB total).
- Reported RMS: RMS of the original 4096-sample input frame.
- The direct `fm1_pitch_detect_yin()` API remains unchanged at its public contract and 0.008 RMS floor.

## WebPlayer parity

The AudioWorklet uses the same FIR coefficients, phase, frame sizes, hop size, YIN bounds, difference/CMND selection, and binary32 scratch storage. The WebPlayer keeps its existing signal-processing and output-bus implementation; only the F0 analysis path is replaced.

## Activation boundary

This is a candidate detector path, not proof of end-to-end firmware integration. Before selecting it as the production detector, the physical FM-1 audio callback must be identified and wired, the workspace must be allocated outside the real-time stack, and target-side timing/RAM evidence must be recorded. The isolated target CI workflow builds probe profiles only; it does not demonstrate live audio capture or real-time pitch tracking.
