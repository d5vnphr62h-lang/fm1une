# FM1U product architecture

FM1U is developed as three related but independently buildable products. They share a versioned parameter contract and portable DSP, not platform UI or audio lifecycle code.

\`\`\`text
FM1U LIVE MEDIA PLAYER                 GARAGEBAND INTEGRATION
Standalone browser app                 MIDI / recording / transport adapters
Chrome iOS / Safari / Android          FM-1 USB-MIDI / BLE-MIDI / host MIDI
          |                                           |
Web Audio Engine                           GarageBand host boundary
AudioWorklet · capture · monitor           Host transport · MIDI mapping
          |                                           |
          +-------------------+-----------------------+
                              |
                       SHARED DSP CORE
                 C/C++ · pitch tracking · correction
                 scale/key · retune · formant · FX
                              |
                     +--------+--------+
                     |                 |
              WebAssembly         Native AUv3
              WebPlayer           iOS Audio Unit Extension
                                      |
                              GarageBand / AU hosts

FM1U AUv3 is a native extension target. It is not a browser page,
WebView, Web MIDI device, or a feature that can be enabled in Chrome.
\`\`\`

## 1. FM1U Live Media Player

**Purpose:** independently useful, installable/openable browser application and the first end-user test surface.

Owns:
- microphone/lavalier and audio-file capture;
- AudioWorklet audio graph and live input/output meters;
- live pitch tracking, note/key/scale display and correction controls;
- real-time vocal DSP via the shared WebAssembly build when available;
- explicit monitor enable, mute and bypass;
- local preset storage, recording and audio export;
- FM-1-like 1200×675 landscape control surface, 27-key keyboard and TFT mini-display.

Boundary:
- Browser capture, Web Audio nodes, permissions, file URLs, page lifecycle and display are web-only adapters.
- AudioWorklet must not allocate per sample or perform UI work.
- Monitoring stays OFF by default. Analysis-only mode must never be labelled as pitch-corrected audio.
- The 27-key graphic preserves the FM-1 visual constraint; exact physical MIDI note mapping remains a hardware-validation item.

## 2. GarageBand integration

**Purpose:** connect external FM-1 control and the FM1U processing workflow to GarageBand on iPhone without conflating MIDI with audio.

Separate adapters:
- MIDI input/output: Note On/Off, CC, channel/port handling and bidirectional parameter state.
- Transport: host transport where an AU host exposes it; external MIDI clock/transport only where GarageBand and the connected interface demonstrably support it.
- Recording workflow: GarageBand records its own track/host output. The browser app cannot silently insert its audio stream into GarageBand.
- Audio integration: the native AUv3 effect is the reliable in-host audio-processing route. External audio interfaces or system audio routes are separate options and must be tested.

Important constraints:
- MIDI carries control and note events, not microphone audio.
- USB-MIDI, BLE-MIDI, CC learn, transport commands and parameter feedback must be tested against the actual GarageBand/iOS version.
- Do not claim arbitrary MIDI CC can automate all GarageBand AU parameters until verified on-device.
- GarageBand integration must not become a dependency of the standalone Live Media Player.

## 3. FM1U Audio Unit

**Purpose:** a native iOS Audio Unit Extension that can be loaded by GarageBand and other compatible AUv3 hosts.

Initial product: **FM1U Voice Processor Effect (aufx)**.
- Host supplies the audio input; the extension returns processed audio.
- Mono first, stereo where the DSP and host path support it.
- Host-automatable parameter tree with stable IDs.
- Preset/state restoration, latency reporting, click-safe bypass and render-thread safety.
- No microphone permission/capture or standalone audio routing inside the AU render path.

Later optional product: **FM1U Instrument (aumu)** only if there is a separate instrument use case. It is not required for vocal correction.

Native requirements:
- Separate Xcode project/targets for containing app and AUv3 extension.
- Swift/Objective-C++ host adapter and C/C++ DSP library.
- Code signing, provisioning, iOS build, installation and physical-device GarageBand validation on macOS/Xcode.
- The browser WebPlayer is not itself an AUv3 plug-in.

## Shared DSP core and versioned contracts

The portable C11 DSP core is the single source of truth for deterministic audio and musical processing. It must not depend on browser, Swift/UIKit, GarageBand, MIDI transport or FM-1 device headers. The WebPlayer consumes this core through WebAssembly; native firmware consumes the same C sources through a thin adapter.

Planned reusable modules:
1. Input conditioning and level protection.
2. F0 estimator with voiced/unvoiced state and confidence.
3. Scale/key quantizer with hysteresis and target-key policy.
4. Retune/glide and correction-ratio generation.
5. Pitch shifter with formant preservation.
6. Humanize, vibrato, flex and optional FX.
7. Parameter/state serialization contract shared by web, MIDI and AU adapters.

Build targets:
- Web: compile the portable C11 core to a self-contained WebAssembly module and pass the compiled module to the AudioWorklet.
- Firmware: compile the exact same C sources natively and call them from `firmware/portable/`; no device SDK headers enter `dsp-core/`.
- AUv3: link the same source as a native static library/framework.
- FM-1 hardware: only after exact hardware revision, SDK, memory, audio I/O and recovery path are verified. No flashable firmware is implied by the host adapter, browser or AU targets.

Current shared coverage is tracked in [FEATURE_PARITY.md](FEATURE_PARITY.md): scale quantization, absolute-note pitch slew, voiced-confidence guarding, dual-head pitch shifting, input dynamics, four-band EQ, output trim, hard peak ceiling, robot/telephone character, feedback delay and sequence timing/tie/rest behavior use the portable C core through WebAssembly and the native firmware adapter. FX punch markers remain metadata only. Browser YIN estimation remains platform-side; the shared effects adapter requires a caller-owned 280 ms delay workspace. Hardware equivalence is not claimed until the vendor target and audio path are validated.

Real-time contract:
- no heap allocation, locks, file I/O or logging in render callbacks;
- bounded CPU and memory per block;
- explicit sample-rate/block-size handling;
- deterministic reset and bypass behavior;
- tests with synthetic tones, recorded voice/noise fixtures, silence, transients and pitch transitions.

## Build and verification separation

| Target | Build/test route | What it does not prove |
|---|---|---|
| Live Media Player | Node checks, browser tests, HTTPS/device tests | AUv3 or GarageBand integration |
| Shared DSP | C unit tests, WASM tests, audio fixtures | iPhone performance until profiled |
| GarageBand adapters | MIDI/host/device test matrix | Audio processing unless AU path is active |
| AUv3 | Xcode build, AU validation, GarageBand device test | Browser feature parity automatically |
| FM-1 native adapter | Strict host C11 build and shared-core tests | Does not prove FM-1 MCU compatibility or hardware I/O |
| FM-1 hardware | Verified SDK/toolchain + hardware bench | Not validated by WebPlayer or AU tests |

## FM-1 interface invariants

- landscape chassis and recognizable physical FM-1 control geometry;
- exact 27-key visual keyboard;
- compact TFT is a primary status/analysis surface, not decoration;
- retro voice-production / broadcast studio identity using the agreed anthracite, nickel, ivory, slate, copper and vermilion palette;
- preserve physical-control semantics; remap function only where the project needs it.

## Current implementation status

- Browser capture and file input, AudioWorklet pass-through, RMS/peak metering and explicit monitor-off default: implemented prototype.
- YIN-style F0 estimate and pitch telemetry: provisional prototype; needs voice/noise fixture and device validation.
- Portable C11 scale quantization, absolute-note pitch slew, voiced-confidence guard, input gain/high-pass/gate/compressor dynamics, dual-head pitch shifting, and sequence timing/tie/rest handling: implemented and tested natively.
- Self-contained WebAssembly build of the shared C core: built in CI; WebPlayer uses it for quantization, pitch-ratio retune, voiced-confidence/octave-jump guarding, input dynamics, four-band EQ, sequence timing and pitch shifting.
- Host-buildable native firmware adapter: implemented and tested against the same C core; no verified vendor target or hardware HAL exists.
- Audible first-pass dual-head time-domain pitch shifting: implemented in the shared C core and consumed by WebPlayer through WASM and the native firmware adapter; still requires recorded-vocal and hardware-budget validation.
- Formant preservation: not implemented.
- GarageBand MIDI/transport integration: architecture and protocol work only; host behavior not yet verified.
- Native AUv3 target: not yet present; no signed/buildable extension claimed.
- FM-1 firmware: not flashable; hardware and SDK constraints remain open.

## Related documents

- [AUv3 and GarageBand integration plan](AUV3_GARAGEBAND_INTEGRATION.md)
- [Live vocal input and target-key semantics](LIVE_AUDIO_TARGET_MODE.md)
- [MIDI protocol](MIDI_PROTOCOL.md)
- [Known limitations](KNOWN_LIMITATIONS.md)
