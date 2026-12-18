> **Current product boundary:** FM1U is maintained as three technically separate tracks: Live Media Player, GarageBand integration, and native AUv3. The canonical component boundaries and build separation are documented in [PRODUCT_ARCHITECTURE.md](PRODUCT_ARCHITECTURE.md). This file records the earlier staged DSP implementation plan; it does not imply the listed future modules are already implemented.

# Architecture and staged implementation plan

## System decomposition

```text
                  Shared parameter model
                 /          |            \
                /           |             \
        Web Player      MIDI router     FM-1 firmware
       Web Audio API   USB/BLE adapters  device audio/DSP
             |              |                |
             +---------- DSP core -----------+
                    pitch + correction
```

### 1. Portable DSP core

The DSP core owns musical decisions and signal-processing primitives. It must not depend on browser APIs, MIDI transports, UI code, or FM-1 hardware headers. Real-time functions should be deterministic, bounded, and allocation-free.

Initial primitive: convert a detected/selected pitch class to the nearest enabled scale note and smooth the correction ratio. This is **not yet a complete pitch shifter** and does not by itself correct audio.

Planned DSP stages:

1. Input conditioning, DC removal, level and clipping monitor.
2. Fundamental-frequency estimator with confidence and voiced/unvoiced detection.
3. Scale/key quantizer with hysteresis and configurable note mask.
4. Target-key engine: absolute MIDI-note target with note-hold/release and configurable scale/bypass fallback.
5. Retune/glide envelope, flex-tune threshold, humanize and vibrato.
6. Formant-preserving pitch shifting (separate algorithm evaluation and listening tests).
7. Optional low-latency, hard-tune and creative modes.

Pitch detection and pitch shifting must be evaluated separately. A good F0 estimate does not imply a transparent pitch-shifted output.

### 2. Web player

- Static WebPlayer is published from `web-player/` only; GitHub Pages workflow does not package firmware, repository docs, or local build artifacts.
- Web Audio capture and realtime processing use AudioWorklet; no main-thread audio DSP.
- Microphone capture starts only after a user gesture. Output monitoring is OFF by default and requires explicit user activation.
- Target-key mode uses held UI/MIDI notes as absolute pitch targets; scale mode uses root + scale mask. These modes are not conflated.
- Web MIDI adapter handles CC parameter control and Note On/Off target selection where browser/OS support it.
- Explicit capability detection; no claim that iOS Safari supports Web MIDI or Web Bluetooth MIDI universally.
- UI retains FM-1 landscape footprint and 27-key logical layout. The visual key range is not a verified hardware note map.

### 3. Firmware

The firmware adapter wraps the shared DSP core and translates physical controls, display feedback, and hardware audio I/O. It must be implemented against a verified FM-1 SDK and memory/audio constraints. The firmware target must remain separate from the web build.

### 4. DAW integration

MIDI is suitable for parameter/control exchange, transport, note/key/scale selection, and automation. It is not a substitute for streaming vocal audio. Audio must reach the processor through a supported audio route (host/browser audio, a compatible audio interface, or a verified hardware audio input path).

GarageBand iOS should be tested for USB MIDI device enumeration, bidirectional CC/Note behavior, BLE-MIDI pairing/reconnection, and audio routing/latency. Compatibility is not assumed.

## Milestones

- **M0 — Repository and constraints:** confirm device revision, SDK, display/control map, memory, audio input/output, USB and BLE capabilities.
- **M1 — Shared contract:** parameter schema, MIDI mapping, portable C DSP primitives, host tests.
- **M2 — Pitch engine:** F0 detector, confidence, scale quantizer, target-key policy, correction ratio, regression fixtures.
- **M3 — Web audio:** mic capture, AudioWorklet analysis, latency measurement, UI binding; monitor output remains disabled until safe.
- **M4 — Pitch shifting:** formant-aware shifter, offline and real-time tests, explicit monitoring gate.
- **M5 — MIDI:** USB-MIDI and BLE-MIDI adapters, bidirectional state synchronization, DAW test matrix.
- **M6 — FM-1 firmware:** hardware adapter, constrained DSP profile, recovery/flash verification.
- **M7 — Release:** listening tests, CPU/memory/latency reports, compatibility matrix, signed release artifacts.

## Open hardware and platform questions

Do not guess these values: exact FM-1 MCU/SoC and revision, CPU/DSP capability, RAM/flash budget, audio ADC/DAC path, supported sample rates, firmware toolchain/SDK, bootloader and recovery process, USB descriptors, BLE stack/profile, encoder/button/display mapping. Mobile browser microphone, Web Audio, Web MIDI and USB-audio behavior must be measured on target OS/device versions.
