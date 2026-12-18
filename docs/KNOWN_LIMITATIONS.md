# Known limitations of FM1U prototype 0.1

- The AudioWorklet applies input gain, a 70 Hz high-pass, an adjustable downward expander/noise gate, an adjustable feed-forward compressor, output gain and a -1 dBFS peak ceiling to both monitor and record buses. The ENV page exposes gate threshold, compressor threshold, ratio and makeup gain. Pitch correction remains unimplemented: live pitch target and cents are analysis telemetry, not evidence of audible correction.
- Formant preservation, retune/glide application to audio, flex-tune behavior, humanize, vibrato processing, full delay/reverb FX and durable preset management are not implemented. Gate/expander and compressor are implemented in the browser AudioWorklet and covered by signal-path tests. Recording is a first-pass browser MediaRecorder export and requires iPhone validation.
- The AudioWorklet output is an opt-in monitor with input/output gain and a bounded feedback-mode toggle. It does **not** pitch-shift or pitch-correct the audio. The REC control records the independent input/FX capture bus even when speaker monitoring is OFF. The current capture path is input-gain plus optional bounded delay feedback; it is not pitch-corrected audio. The speaker monitor remains separately muted unless explicitly enabled. The live pitch target and cents display are analysis telemetry, not evidence of audible correction.
- Formant preservation, retune/glide application to audio, flex-tune behavior, humanize, vibrato processing, echo/FX and persistent preset management are not implemented. Recording is a first-pass browser MediaRecorder export and requires iPhone validation.
- Microphone monitoring is OFF by default. Feedback mode is a separate explicit control and remains output-bounded; it is not a guarantee of safe acoustic behavior. Use low output levels. Bluetooth output is subject to iOS routing and codec latency; the web app cannot reliably force the iPhone speaker or a specific Bluetooth device on iOS.
- Browser capture requires a secure context and a user gesture. Device selection labels and input routing depend on browser/OS support.
- iOS Chrome and Safari use platform WebKit. Microphone and Web Audio behavior must be tested on the target iPhone/iOS version; browser success on desktop is not proof of iPhone behavior.
- Web MIDI is available only in supported browser/OS combinations. iOS support must be verified on the target device.
- The current MIDI prototype uses channel 1, selects the first output automatically and listens to all inputs. Port selection, robust multi-device arbitration, full bidirectional state reconciliation and reconnect behavior remain incomplete.
- BLE-MIDI, USB-C MIDI device interoperability, GarageBand CC learn and transport behavior have not been validated.
- The 27-key view preserves the FM-1 visual constraint; the exact physical note-to-button map is not verified.

## GarageBand and AUv3
- GarageBand integration is currently an architecture and test plan, not a working audio bridge.
- MIDI carries note/control data, not vocal audio. Browser audio cannot be assumed to enter a GarageBand track directly.
- A native AUv3 extension is not yet in the repository as a buildable Xcode target. No signed, installed or GarageBand-loaded FM1U AU is claimed.
- Native AU render, parameter automation, state restoration, latency and transport access require Xcode and on-device testing.

## Shared DSP and hardware
- The portable C core currently contains pitch-class quantization and pitch-ratio slew primitives. It does not yet contain a complete pitch shifter or formant-preserving processor.
- A WebAssembly build of the shared DSP core is not yet wired into the AudioWorklet.
- No FM-1 firmware image is flashable. Exact hardware revision, SDK/ABI, audio I/O, memory map, USB/BLE stack and recovery path must be verified before hardware firmware work is treated as deployable.
