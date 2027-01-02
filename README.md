# FM1UNE WebPlayer

FM1UNE is an original, license-clean voice input, pitch-correction and vocal-production project built around the M-VAVE FM-1 control layout. The product is deliberately split into three technically separate tracks: (1) FM1UNE Live Media Player, (2) GarageBand integration, and (3) a native FM1UNE AUv3 extension. The portable C11 DSP core is the single source of truth for shared musical/audio behavior; WebPlayer and native firmware consume it through WebAssembly and C adapters.

## Product architecture

- **FM1UNE Live Media Player:** standalone browser app for microphone/file input, live analysis, vocal processing, meters, presets and recording/export.
- **GarageBand integration:** separate MIDI, recording workflow, transport and eventual host-audio adapters. MIDI is control data, not vocal audio.
- **FM1UNE Audio Unit:** native iOS AUv3 Voice Processor Effect for GarageBand and other AUv3 hosts. A browser page cannot appear as a native AUv3 plug-in.
- **Shared DSP:** portable C11 source with WebAssembly, native firmware-adapter and native AU build paths; no UI or platform audio lifecycle in the DSP core.

See [Gemini pack v4 review](docs/GEMINI_PACK_V4_REVIEW.md), [feature parity matrix](docs/FEATURE_PARITY.md), [product architecture](docs/PRODUCT_ARCHITECTURE.md), [future feature roadmap](docs/FUTURE_FEATURE_ROADMAP.md), [firmware engineering scaffold](firmware/README.md), and [AUv3 / GarageBand integration plan](docs/AUV3_GARAGEBAND_INTEGRATION.md).

## Project goals

1. **FM1UNE WebPlayer:** real-time vocal processing in a browser, with the recognizable FM-1 landscape control surface and exact 27-key visual keyboard.
2. **Standalone firmware:** self-contained operation on the FM-1, gated on verified hardware, SDK/ABI, audio I/O, memory map, and recovery procedure.
3. **Two-way MIDI:** USB-MIDI and BLE-MIDI where supported, with parameter feedback and DAW integration. GarageBand for iOS is a priority compatibility target, not an assumed capability.
4. **Original DSP:** pitch detection, scale-aware correction, retune/glide, humanize/vibrato, and further vocal effects implemented independently, without copying Antares code, presets, assets, or protected implementation details.

## Current implementation status

- Portable C11 pitch quantization, absolute-note pitch slew, voiced-confidence hysteresis/octave-jump guard, dual-head pitch shifting, input dynamics (gain/HPF/gate/compressor), four-band EQ, and sequence timing/sanitization: shared core, native-tested.
- WebPlayer loads the same C core as a self-contained WebAssembly module for scale quantization, pitch-ratio retune, voiced-confidence hysteresis, octave-jump rejection, dual-head pitch shifting, input dynamics and four-band EQ.
- A native firmware adapter uses the same C pitch, dynamics and sequence primitives; host tests pass, but the vendor FM-1 SDK/audio HAL is not present.
- The WebPlayer retains first-pass YIN analysis, output gain/peak ceiling and character effects in JavaScript; those stages are **not yet firmware-equivalent**. Input gain, high-pass, gate, compressor, dual-head pitch shifting and four-band EQ now use the shared C core in both WASM and the native firmware adapter.
- WebPlayer sequence transport uses the same WASM step timing and advance functions as the native firmware adapter; tie/rest handling is tested, while FX punch markers remain metadata only.
- FM-1 firmware: native adapter scaffold only; **not flashable**.
- USB-C/BLE and GarageBand interoperability: requires hardware and platform validation.

## Web deployment

A GitHub Pages workflow is defined at `.github/workflows/pages.yml`. It publishes **only** `web-player/` after a push to the default branch `main` or a manual workflow dispatch from `main`. Feature-branch pushes run validation but do not attempt a Pages deployment; merge the reviewed feature branch into `main` to publish. Before upload it installs Emscripten, builds the native C tests and WebAssembly module, runs WASM parity tests, and then runs the WebPlayer F0/monitor tests. It does not package firmware or local build output. Repository Pages settings must be enabled and configured to use GitHub Actions before the first deployment.

## Build

```sh
make test wasm-test parity-check
```

The C core has no dynamic allocation in its per-step function. It is intentionally independent of Web Audio, MIDI, and device-specific firmware code.

## Safety and integration gate

Do not flash an experimental image until the exact FM-1 hardware revision, firmware SDK/ABI, audio path, memory map, bootloader behavior, and tested stock-firmware rollback path are documented. Do not assume the FM-1 exposes raw microphone/audio input or enough DSP throughput for a full vocal processor until measured.

See the [feature parity matrix](docs/FEATURE_PARITY.md), [shared DSP parity design](docs/superpowers/specs/2026-12-19-shared-dsp-parity-design.md), [Gemini ZIP v2 technical review](docs/GEMINI_TECHNICAL_REVIEW.md), [architecture](docs/ARCHITECTURE.md), [MIDI protocol](docs/MIDI_PROTOCOL.md), [handover notes](docs/HANDOVER.md), the [FM1U visual design proposal](docs/FM1U_VISUAL_DESIGN.md), and the [standalone HTML visual review brief](docs/FM1U_VISUAL_REVIEW.html).


## Diagnostics and preset metadata

- [iOS Safari diagnostic console](docs/IOS_DIAGNOSTICS.md)
- [Preset bank audit](docs/PRESET_BANK_AUDIT.md)


## Control Room communication

This repository is a **project** coordinated by the private [Moog Control Room](https://github.com/d5vnphr62h-lang/control-room). The workstreams within this project are treated as **workshops**.

All material workshop handoffs, status reports, audit results, blockers, and owner-decision requests must be posted directly to the [Control Room central intake and decision log — issue #2](https://github.com/d5vnphr62h-lang/control-room/issues/2). Include this project's PR/issue URL and exact evidence (branch, full HEAD SHA, tested SHA, CI run/job URLs, result, and remaining gaps). Do not send new reports to the archived [moog55 issue #245](https://github.com/d5vnphr62h-lang/moog55/issues/245).

Keep technical code discussion and review comments in this project's PRs/issues when needed, but mirror each material handoff to central issue #2. The Control Room will respond in the relevant project workshop when a technical reply is required and record the disposition centrally. See the [Project Communication Protocol](https://github.com/d5vnphr62h-lang/control-room/blob/main/docs/PROJECT_COMMUNICATION_PROTOCOL.md).
