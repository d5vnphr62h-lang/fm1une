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
4. Retune/glide envelope, flex-tune threshold, humanize and vibrato.
5. Formant-preserving pitch shifting (separate algorithm evaluation and listening tests).
6. Optional low-latency, hard-tune and creative modes.

Pitch detection and pitch shifting must be evaluated separately. A good F0 estimate does not imply a transparent pitch-shifted output.

### 2. Web player

- Web Audio graph and AudioWorklet for realtime processing; no main-thread audio DSP.
- Web MIDI adapter for MIDI 1.0 where the browser and OS expose it.
- Explicit capability detection; no claim that iOS Safari supports Web MIDI or Web Bluetooth MIDI universally.
- UI should retain the FM-1's landscape footprint, mini-display feedback, encoder/button model, and 27-key layout.
- UI controls write to a shared parameter model. MIDI feedback updates the same model with echo suppression.

### 3. Firmware

The firmware adapter wraps the shared DSP core and translates physical controls, display feedback, and hardware audio I/O. It must be implemented against a verified FM-1 SDK and memory/audio constraints. The firmware target must remain separate from the web build.

### 4. DAW integration

MIDI is suitable for parameter/control exchange, transport, note/key/scale selection, and automation. It is not a substitute for streaming vocal audio. Audio must reach the processor through a supported audio route (host/browser audio, a compatible audio interface, or a verified hardware audio input path).

GarageBand iOS should be tested for:
- USB MIDI device enumeration and bidirectional CC/SysEx behavior.
- BLE-MIDI pairing and reconnection behavior.
- MIDI clock/transport support actually exposed by GarageBand.
- Audio routing and latency with the selected host/interface.

## Milestones

- **M0 — Repository and constraints:** confirm device revision, SDK, display/control map, memory, audio input/output, USB and BLE capabilities.
- **M1 — Shared contract:** parameter schema, MIDI mapping, portable C DSP primitives, host tests.
- **M2 — Pitch engine:** F0 detector, confidence, scale quantizer, correction ratio, regression fixtures.
- **M3 — Web audio:** AudioWorklet, mic/file input, latency measurement, UI binding.
- **M4 — MIDI:** USB-MIDI and BLE-MIDI adapters, bidirectional state synchronization, DAW test matrix.
- **M5 — FM-1 firmware:** hardware adapter, constrained DSP profile, recovery/flash verification.
- **M6 — Release:** listening tests, CPU/memory/latency reports, compatibility matrix, signed release artifacts.

## Open hardware questions

Do not guess these values: exact FM-1 MCU/SoC and revision, CPU/DSP capability, RAM/flash budget, audio ADC/DAC path, supported sample rates, firmware toolchain/SDK, bootloader and recovery process, USB descriptors, BLE stack/profile, encoder/button/display mapping.
