# FM Tune — Open-source audio DSP reuse audit
Date: 2026-12-21
Scope: source-code inspection for live audio input, pitch detection, pitch correction, pitch shifting and FM-1 integration.
Target branch: firmware/multi-source-live-audio-ingress-2026-12-21 (PR #25)
Status: research and engineering recommendations; no third-party source copied into FM Tune.

## Executive decision

1. Keep the current portable C YIN detector as FM Tune's independently authored baseline, but strengthen it before treating it as production vocal tracking.
2. Build the pitch-correction controller and a pitch-synchronous shifter as independent portable C modules. Use Quackapella as an architectural/algorithmic reference only; do not copy its GPL-3.0-or-later code into this repository.
3. Evaluate Bungee (MPL-2.0) as an optional high-quality general pitch/time-shift backend for the iPhone/WebAssembly host. It is not a drop-in vocal autotune engine and does not by itself provide formant-preserving voice correction.
4. Do not adopt OpenTune's current ring-buffer resampling as the production shifter. It is MIT-licensed and useful as a simple prototype, but source inspection shows a basic variable-rate read pointer, not a robust formant-preserving vocal shifter.
5. Study Felucca's FM-1 audio ISR, double-buffer scheduling and USB Audio Class integration as hardware reference only. Its USB audio path taps the synthesizer's master output; it is not evidence that stock FM-1 firmware has a live mic/line input.
6. Keep audio capture on the iPhone as the primary product path. The FM-1 has no analog mic/line input; BLE MIDI remains control-only. Direct FM-1 USB-host audio remains unverified.

## Source-by-source findings

### A. Quackapella — strongest vocal DSP architecture reference
Repository: https://github.com/DuckDSP/quackapella
License: GPL-3.0-or-later (workspace Cargo.toml).
Relevant modules inspected: crates/quack-dsp/src/pitch.rs, shift.rs, autotune.rs, engine.rs, plus the crate architecture overview.

What is technically useful:
- DSP core is independent of the plugin framework; platform adapters feed plain parameter values.
- The documented real-time contract is allocation during prepare only; no allocation, locks or I/O on the audio thread.
- Pitch detector filters and decimates the signal before YIN analysis, uses voicing hysteresis, a level gate, onset handling and a short median in semitone space.
- The shifter uses pitch-synchronous grains (PSOLA-style), separating voiced periodic material from unvoiced consonants/breaths. This is a much better vocal-specific design target than changing a ring-buffer read speed.
- Autotune correction is applied in the shifter's grain/period domain. It separates note choice, retune speed, vibrato retention, humanization and transition behaviour.
- Scale/key selection is a 12-bit pitch-class mask; the design also supports MIDI-held note targets.
- The architecture has explicit latency reporting, reset behaviour, dry/wet and separate signal buses.

What not to do:
- Do not copy or translate its source files into FM Tune under the current project licence assumptions. GPL-3.0-or-later creates a copyleft decision that the project owner has not authorised.
- Do not assume its current Rust engine can run on the FM-1 MCU. Its buffers, memory use, floating-point work and runtime need a target-specific feasibility study.
- Treat its module documentation as a design reference, not as evidence that the full engine has been independently validated on our target.

Decision: use as the main reference for requirements, test cases and architecture; implement an independent C version unless the owner explicitly approves GPL compatibility.

### B. OpenTune — permissive prototype, not production DSP
Repository: https://github.com/bemtorres/opentune
License: MIT.
Files inspected: Source/PluginProcessor.cpp, Source/PluginProcessor.h, CMakeLists.txt.

Useful:
- MIT licensing is compatible with a permissive reuse route, subject to retaining copyright and licence notices.
- It demonstrates a complete JUCE plugin processing loop, parameter retrieval, a rolling analysis buffer, scale snapping, pitch-ratio smoothing, bypass, and a simple output path.
- Its note snapping and parameter concepts can inform our own independent tests and UI requirements.

Limitations found in the actual implementation:
- The source calls its detector “YIN-simple”, but it computes normalized autocorrelation and selects the maximum correlation. This is not a full YIN difference-function/CMND implementation.
- Pitch analysis is performed at 256-sample intervals over a 2048-sample frame; at 48 kHz this is a relatively coarse update interval and has analysis-window delay.
- Pitch shifting is a variable-rate ring-buffer read. The read pointer advances by the pitch ratio, so this is not a pitch-synchronous vocal shifter and risks time/pitch coupling, transient smearing and audible modulation.
- The ring buffer is 65,536 floats (256 KiB) per processor instance, which is not an acceptable default assumption for the FM-1.
- The implementation is JUCE/plugin-oriented and its build configuration targets Standalone/VST3/AU. It is not a ready-made iOS Safari/WebAudio or embedded C module.
- The README's claims of zero latency/formant-friendly quality are not established by the inspected processing code.

Decision: reuse only after isolated review of any small helper that proves necessary; do not adopt the pitch detector or shifter as our reference implementation. The MIT licence is permissive, but technical suitability still governs.

### C. Bungee — candidate general-purpose pitch/time-shift backend
Repository: https://github.com/bungee-audio-stretch/bungee
License: MPL-2.0.
Files inspected: README.md, LICENSE.

Useful:
- C++ library with granular and streaming APIs.
- The library supports continuous pitch and speed changes, and has documented iOS and Android release targets.
- Streaming API can sit behind a host adapter; granular API exposes more control and avoids an extra stream copy.
- MPL-2.0 permits a larger work under other terms, while modifications to covered files remain under MPL-2.0 and notices/source obligations apply.

Limitations:
- It is a phase-vocoder time/pitch processing library, not a complete autotune system.
- It does not supply vocal F0 tracking, key/scale note selection, note hysteresis, retune speed, voicing decisions or MIDI note targeting.
- Do not assume formant preservation for vocals from the generic pitch-shifting description.
- Dependency/submodule/build footprint and WebAssembly integration need measurement. It is C++, not the portable C baseline.
- The open-source library should be benchmarked on the iPhone and browser WASM target before selection.

Decision: keep as a controlled comparison backend for host-side audio pitch shifting, not as the firmware DSP core. Benchmark against a PSOLA implementation using the same input fixtures.

### D. SoundTouch — mature general pitch/time processing
Project: https://www.surina.net/soundtouch/
License: LGPL-2.1 (project documentation; commercial alternative is offered by the upstream author).
The upstream documentation describes real-time processing, iOS/Android support and approximately 100 ms maximum input/output latency in its stated configuration.

Useful:
- Mature API and broad platform history.
- Could be used for a non-vocal pitch/time effect or as a baseline in offline and real-time comparisons.

Limitations:
- LGPL-2.1 has distribution and relinking obligations; it is not equivalent to MIT.
- The documented latency is too high to assume suitability for responsive live vocal correction without measuring the exact configuration.
- It does not provide the pitch detector or scale-aware autotune controller.
- It is not specifically a formant-preserving vocal correction engine.

Decision: benchmark only if a general-purpose shifter is needed. Do not make it the core vocal algorithm.

### E. Felucca / Felucca BSP — FM-1 timing and USB audio reference
Repository: https://github.com/hugelton/Felucca
License: Felucca GPL-3.0-only; its engine and board-support components have separate licences (README identifies Felucca-Engines MIT and felucca-bsp MPL-2.0).
Files inspected: firmware/src/audio.c, firmware/src/felucca.c, BUILDING.md and repository README.

What is useful:
- The audio path is interrupt-driven and processes fixed-size blocks from a double-buffered output buffer.
- The audio ISR has explicit deadline/late-render diagnostics and load measurement.
- The code has a separate USB Audio Class tap of the master output.
- Build flags expose USB audio support and a second-core option, showing the practical importance of CPU budgeting and buffer deadlines.

Critical interpretation:
- The inspected UAC path taps the FM-1 synthesizer's master output for host recording/streaming. It does not establish a general live audio input from an external mic into the FM-1 DSP.
- Felucca's source and SDK/BSP integration must not be copied without a deliberate licence and hardware compatibility review.
- This is not evidence that stock V16 exposes the same USB Audio Class interfaces.

Decision: use timing, buffer and diagnostic concepts as reference only. Keep FM Tune's firmware audio input HAL independent until the exact FM-1 BSP and supported direction are verified.

### F. FM1 Open Workbench / SAMPLA / Fune
These are useful ecosystem references for sample transfer, storage and alternate firmware capabilities, but the reviewed material does not establish a reusable, license-compatible live-vocal pitch-correction engine.
- Sample-bank import/playback is not equivalent to live microphone capture and pitch correction.
- Alternate firmware support for USB-host audio does not prove stock V16 support or that FM Tune can safely reuse that implementation.
- Continue to treat direct FM-1 USB-host audio as an optional research path, not as the primary audio architecture.

## Recommended FM Tune implementation architecture

Input adapters (iPhone microphone, USB-C lavalier/receiver, USB audio interface, future verified FM-1 host input, test fixtures)
  -> canonical mono/stereo float PCM blocks with sample rate, frame count, source generation and discontinuity markers
  -> preconditioning (DC removal, high-pass, anti-alias low-pass, optional decimation)
  -> pitch detector (current C YIN, upgraded with voicing state, hysteresis, onset/release and median semitone history)
  -> note selector (key, scale mask, custom allowed-note mask, MIDI-held note modes)
  -> retune controller (amount, speed, vibrato retention, humanize, transition)
  -> pitch-synchronous shifter (independently authored PSOLA-style C module; voiced grains shifted, unvoiced consonants/breaths blended unshifted)
  -> output limiter / monitor / bypass / output routing.

All audio processing must be allocation-free in the callback after prepare. Device capture, UI, MIDI and diagnostics must not block the audio thread. MIDI must not be used as an audio transport.

## Immediate implementation plan

P0 — Stabilise current detector:
- Compare the current C YIN implementation against a reference set and a second independently implemented detector.
- Add tests for vibrato, noisy voiced input, harmonic-rich voice, unvoiced consonants, octave errors, transients, NaN/Inf, source discontinuity and reset.
- Track detector latency, CPU time and scratch RAM separately.

P1 — Add a portable correction controller (C):
- Convert F0 to fractional MIDI note.
- Use 12-bit pitch-class mask for key/scale and optional custom scale.
- Add target-note hysteresis to prevent toggling around note midpoints.
- Add correction amount, retune time, vibrato retention and humanize.
- Emit a smoothed pitch ratio plus telemetry (sung note, target note, confidence, correction amount).
- Keep controller independent of the pitch shifter so it can be tested without audio rendering.

P2 — Add a portable PSOLA-style shifter (C):
- Fixed-capacity caller-owned buffers; no malloc in process.
- Explicit prepare/reset/process API, sample-rate aware.
- Preserve unvoiced consonants and breath; fade correction with voicing confidence.
- Expose exact algorithmic latency and maximum buffer requirements.
- Include pitch-up/down, ±1/±2/±5 semitone, vibrato and transient fixtures.
- Start mono; stereo link the same pitch marks and ratio to avoid image drift.

P3 — Compare optional backends on iPhone/WebAssembly:
- Bungee (MPL-2.0) as phase-vocoder baseline.
- SoundTouch (LGPL-2.1) as general-purpose baseline.
- Own PSOLA implementation as vocal-first candidate.
- Compare latency, CPU, memory, pitch accuracy, formant stability, consonant preservation and artifacts.

P4 — Host and firmware parity:
- WebPlayer/iPhone remains the primary capture and monitoring host.
- The same detector/controller/parameter contracts must be used by WASM and firmware builds.
- Firmware gets the same features only after its CPU/RAM budget is measured; do not silently reduce the WebPlayer feature set.
- Direct FM-1 USB-host audio remains blocked on exact board/SDK evidence.

## Licence handling

No third-party source was copied into FM Tune as part of this audit. Before any future code reuse:
- retain upstream copyright and licence texts;
- record exact upstream repository, commit and files;
- review transitive dependencies and build flags;
- document modifications;
- get explicit owner approval before accepting GPL/LGPL obligations or changing the project's licence posture.

## Validation status

This is a source inspection and design audit, not a benchmark. No iPhone, FM-1 or GarageBand performance claim is made. No third-party module has been integrated. No firmware was flashed. No licence was changed.
