# Shared DSP parity — design

Date: 2026-12-19  
Status: Approved direction from the project owner; implementation is phased.

## Intent

The FM1UNE WebPlayer and the future FM-1 firmware must not drift into two products with different musical or audio behavior. Any new DSP or musical feature must have one canonical implementation that is consumed by both products. The WebPlayer must not gain a feature that is silently absent from firmware, and firmware must not reimplement scale, pitch, sequence or effect logic independently.

## Chosen architecture

Use the existing portable C11 DSP core as the canonical implementation:
- WebPlayer: compile the C core to a freestanding WebAssembly module and call it from the AudioWorklet.
- Firmware: compile the same C sources natively and call them from a thin, device-specific adapter.
- Platform-specific code remains in adapters: Web Audio capture, monitor routing, browser MIDI, physical keys, TFT, USB/BLE, hardware audio I/O and preset storage.
- No second algorithm implementation in JavaScript or in firmware. JavaScript may validate/transport normalized parameters, but pitch/sequence/audio decisions belong to the shared core.

The existing browser AudioWorklet currently contains JS YIN pitch estimation, pitch shifting, gate, compressor, EQ and character effects. These are legacy browser-only stages until each is moved into the shared core. They must be tracked explicitly and must not be described as firmware-equivalent yet.

## Goals

1. Make scale quantization, pitch-slew and sequence timing/advance run through the same C implementation in WebAssembly and native C.
2. Add a firmware-facing portable runtime adapter that consumes the same C core without importing vendor SDK headers.
3. Add deterministic cross-target tests comparing native C and WebAssembly outputs for identical inputs.
4. Add a feature parity matrix that marks each feature as shared, web-only, firmware-adapter-only, hardware-unverified or not implemented.
5. Make CI build/test both the native C core and WebAssembly target; keep WebPlayer Pages deployment building the WASM artifact before publishing.
6. Establish a rule: future features are not accepted as complete until shared-core implementation and both adapters/tests exist.

## Non-goals

- Claiming the FM-1 hardware can run the current full vocal DSP before hardware revision, SDK, CPU, RAM, audio path and memory map are verified.
- Claiming firmware is flashable or a vendor SDK build exists.
- Rewriting the whole existing WebPlayer in one change.
- Duplicating JS DSP algorithms as a permanent firmware counterpart.
- Changing the 27-key FM-1 visual geometry or inventing a physical note map.

## Constraints

- Portable C11; no browser, Swift/UIKit, MIDI transport or vendor hardware headers in `dsp-core/`.
- No dynamic allocation, locks, logging, filesystem or unbounded work in real-time callbacks.
- Keep monitor OFF by default and maintain monitor/record bus parity.
- Exactly 27 logical FM-1 keys; internal memory slots only; no SD-card assumptions.
- Native firmware build claims remain blocked until the actual FM-1 toolchain and hardware are identified.
- WebAssembly must load locally from the deployed static WebPlayer and be initialized before the AudioWorklet starts processing.

## Approaches considered

1. **One shared C core compiled to WASM and native C — selected.** Guarantees one source of truth and enables deterministic parity tests. Requires a WASM build step and a careful migration of the existing JS worklet.
2. Duplicate the current JS implementation in C for firmware. Faster initial port, but two algorithms will diverge and test coverage becomes harder to trust; rejected.
3. Keep the WebPlayer in JS and only port selected helpers to C. Lowest short-term cost, but does not satisfy the explicit parity requirement; allowed only as a temporary migration state with a visible gap matrix.

## First implementation phase

- Export stable C wrappers for pitch quantization, pitch slew and sequence timing/advance.
- Build a no-JS-glue WebAssembly module from the exact same C sources used by native tests.
- Load the WASM module in the WebPlayer and pass its compiled module to the AudioWorklet.
- Route WebPlayer quantization, correction-ratio smoothing and sequencer step calculations through the WASM exports.
- Add a firmware runtime adapter that calls the same native C functions.
- Add cross-target test vectors and CI gates.
- Document remaining browser-only DSP stages in the parity matrix.

## Acceptance criteria

- The same deterministic input vectors produce equivalent quantized MIDI targets, pitch ratios and sequence step timings in native C and WebAssembly within stated floating-point tolerances.
- WebPlayer uses the WASM exports for the shared functions; its old JS quantizer/slew/sequence timing paths are removed or unreachable.
- Firmware adapter calls the shared C functions and does not contain a second implementation.
- CI builds and tests native C, WASM and browser syntax/tests.
- No claim is made that firmware is flashable or that all legacy browser DSP stages have already reached parity.
