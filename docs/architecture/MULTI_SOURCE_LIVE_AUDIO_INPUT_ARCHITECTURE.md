# FM Tune — multi-source live-audio input architecture

Date: 2026-12-21  
Workstream: firmware-first / live pitch correction  
Status: engineering contract; hardware-specific USB audio support remains unverified

## 1. Product requirement

FM Tune is a live audio pitch-correction instrument. A USB-C lavalier is one supported use case, not the architecture's assumed or exclusive input. The system must accept live audio from the iPhone's selected input, a USB-C microphone/receiver, a class-compliant USB audio interface (including older interfaces where compatible), and a future direct FM-1 USB-host audio path if the device hardware and SDK permit it.

The preferred everyday setup is deliberately simple: **iPhone + FM-1 + FM Tune**. External audio interfaces are compatibility options, not mandatory equipment. Do not require a separate sound card when the iPhone can provide a usable audio input.

## 2. Equal-status input profiles

These profiles are peers at the product/API level. Their implementation status may differ until each transport is validated.

| Profile ID | Physical/logical source | First intended owner | Firmware/WebPlayer handling | Status |
|---|---|---|---|---|
| `PHONE_INPUT` | iPhone built-in mic or iOS-selected input | iPhone | Native iOS audio capture / supported WebPlayer capture; send processed audio to output | Host path; Safari getUserMedia was observed working |
| `USB_C_MIC` | USB-C lavalier or USB-C wireless receiver | iPhone or USB host | Treat as ordinary selected USB audio input; do not special-case the brand/type | Host enumeration and route selection required |
| `USB_AUDIO_IF` | Class-compliant USB audio interface, old or new | iPhone or compatible USB host | Negotiate actual device format; convert to canonical DSP format | Compatibility depends on interface, power and iOS support |
| `FM1_USB_HOST` | USB audio peripheral connected to FM-1 as USB host | FM-1 | USB host + UAC driver + bounded DMA/ring-buffer adapter | Hardware/SDK capability NOT VERIFIED; do not claim implemented |
| `FILE_TEST` | Audio file / deterministic fixture | WebPlayer or host test harness | Feed the same DSP input contract for repeatable tests | Host/test path |

A USB-C connector alone does not determine host/peripheral role or guarantee USB Audio Class support. A passive splitter is not a valid assumption for sharing one USB-C port. A powered hub may be required for power and topology, but is not part of the minimum iPhone + FM-1 promise.

## 3. Signal-flow separation

Audio and MIDI are independent planes:

- **Audio plane:** microphone / audio interface / file → input adapter → format normalization → bounded audio queue → shared pitch analysis and correction DSP → output protection → audio output.
- **Control plane:** FM-1 keys, encoders and buttons / iPhone UI → normalized semantic events → parameter/state model → DSP parameter snapshot and host feedback.
- **MIDI plane:** USB MIDI or BLE MIDI transports control and note events only. BLE MIDI does not carry microphone audio.

The same pitch-correction DSP must process audio regardless of source. Do not fork separate autotune algorithms for a USB-C lavalier, phone microphone and audio interface.

## 4. Canonical DSP input contract

The platform-specific adapter owns device discovery, permission prompts, host/peripheral negotiation, clock handling and transport errors. It must deliver bounded PCM blocks to a platform-neutral DSP interface with explicit:

- source profile and source instance identifier;
- sample rate, channel count, sample representation and frame count;
- monotonic capture timestamp or sample counter;
- discontinuity / overrun / underrun flags;
- channel layout and input gain metadata;
- input-present, permission, and stream-running state.

The adapter must not silently resample, downmix or change latency. Any conversion must be explicit, measured and reported in telemetry. DSP code must not call USB, CoreAudio, Web APIs, filesystem, UI or MIDI APIs.

## 5. Real-time rules

1. Audio callbacks perform bounded copy/conversion only; no allocation, locks, logging, file I/O, network or UI calls.
2. Use preallocated, bounded queues or DMA buffers. Define overflow behavior and count every dropped block.
3. The DSP consumes blocks with explicit frame counts and sample rates; never assume 48 kHz just because one iPhone test used it.
4. Sample-rate conversion and channel mapping are explicit stages with deterministic tests.
5. Audio input selection is independent of MIDI IN/OUT selection.
6. Monitor, bypass and output routing are separate states. Bypass must be click-safe.
7. Input clipping and output peak protection remain active regardless of monitor state.
8. Source changes increment an audio-session generation, flush stale queued blocks and reset pitch-tracker history to avoid carrying an old note into a new source.
9. If the FM-1 target cannot meet worst-case block deadlines, use the iPhone as audio host for that profile. Do not hide overload by increasing latency indefinitely.

## 6. Firmware-first implementation sequence

### A0 — portable audio ingress contract
- Add source-profile identifiers and stream-format/status structures in portable C.
- Add validation for malformed descriptors and source transitions.
- Add deterministic host tests for valid/invalid formats, generation changes and discontinuity handling.
- No vendor SDK or device assumptions.

### A1 — shared DSP integration
- Connect normalized input blocks to the existing shared DSP core.
- Port or replace the browser-only YIN F0 estimator with a portable implementation and parity vectors.
- Add end-to-end fixtures: sine, vibrato, noisy voice, unvoiced speech, octave-jump challenge and abrupt source change.
- Measure algorithmic latency and worst-case processing time.

### A2 — iPhone-host audio path
- Native iOS/CoreAudio host owns microphone permission and input selection.
- USB-C lavalier, wireless receiver, built-in microphone and compatible USB interface appear as selectable system inputs where iOS exposes them.
- FM-1 controls the same parameter registry through BLE MIDI or a native bridge.
- WebPlayer remains available as a host UI/reference, but ordinary iOS Safari's missing Web MIDI API must be represented honestly.

### A3 — direct FM-1 USB audio path
- Blocking hardware gate: verify exact board/SoC, USB controller role, host stack, USB Audio Class support, power budget, DMA and audio output route.
- Verify class-compliant USB microphone/interface enumeration and actual PCM streaming.
- Implement only after the hardware/SDK proof; do not infer support from the USB-C socket or another custom firmware project.
- Keep the same canonical DSP input contract as A2.

### A4 — external interface compatibility
- Test at least one class-compliant older audio interface if available.
- Record supported sample rates, channels, power draw, enumeration behavior, latency and dropout rate.
- Unsupported devices must fail visibly with a useful status, not appear connected while silent.

## 7. User-facing behavior and parity

Every audio source page must show:
- selected source and device name;
- host owner (iPhone or FM-1);
- permission / connected / streaming / unavailable status;
- sample rate and channel count when known;
- input meter and clipping;
- pitch detected / unvoiced, confidence and target note;
- monitor, bypass and output status;
- explicit reason when a route is host-only or hardware-unverified.

The FM-1's 27 keys remain musical input in every mode. Audio-source navigation must use the existing encoder/button/page model, never repurpose piano keys.

The WebPlayer and firmware use the same source-profile IDs, parameter IDs and status vocabulary. The display may show less at once but must provide a discoverable route to every setting and status.

## 8. Acceptance gates

- [ ] All five source profiles are represented in the shared model.
- [ ] USB-C lavalier is not hard-coded as the only or default input type.
- [ ] iPhone built-in mic path works without an external audio interface.
- [ ] Compatible USB-C lavalier / wireless receiver can be selected when iOS exposes it.
- [ ] USB audio interface is optional and its compatibility is reported per device.
- [ ] Audio and MIDI IN/OUT can be configured independently.
- [ ] Source changes flush stale blocks and reset analysis safely.
- [ ] Identical fixture vectors produce equivalent shared DSP results across native and WASM builds.
- [ ] Direct FM-1 USB-host audio is labelled HARDWARE NOT VERIFIED until measured on the exact board/SDK.
- [ ] No firmware flash, stock firmware overwrite or release occurs before recovery and explicit authorization.

## 9. Explicit non-claims

- This contract does not prove stock FM-1 V16 supports USB audio input.
- It does not prove the FM-1 USB-C port can operate as a USB host.
- It does not prove every USB-C lavalier or legacy audio interface is compatible with every iPhone.
- It does not define an assumed FM-1 sample rate, buffer size, CPU budget or USB power budget.
- It does not authorize hardware flashing or change the project's licensing.
