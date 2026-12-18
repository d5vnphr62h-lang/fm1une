# Initial engineering handover

## Source material received

The accompanying bootstrap proposal contained a split architecture (DSP core, WASM/Web Audio, iOS bridge, standalone firmware), a C11 scale-snap/pitch-slew primitive, unit tests, build script, and dotfile templates.

## What was carried forward

- Scale-aware pitch-class snapping using a 12-bit scale mask.
- A bounded pitch-ratio slew primitive with cents-based modulation input.
- Tests for scale snapping, octave offset, and a small modulation range.
- Separation between DSP, browser, firmware, and transport layers.

## What was not accepted as verified

- Proposed paths and build targets do not prove that the repository already contains those implementations.
- The proposed WASM smoke test referenced exports and source files not included in the bootstrap.
- A proposed ignore rule would have ignored the root Makefile; it was not copied.
- A C++17 DSP core versus C11 firmware requires an explicit ABI/parameter contract.
- No supplied hardware facts establish the FM-1 audio input path, DSP budget, BLE/USB implementation, or safe flashing procedure.

## Next engineering tasks

1. Confirm FM-1 hardware revision and available firmware SDK/toolchain.
2. Build a real F0 detector and test it against clean/noisy/voiced/unvoiced fixtures.
3. Design and benchmark the pitch-shifting stage independently of pitch detection.
4. Define the shared parameter schema and MIDI state synchronization.
5. Implement the Web Audio AudioWorklet and validate end-to-end latency.
6. Only then derive the constrained firmware profile and test on hardware.
