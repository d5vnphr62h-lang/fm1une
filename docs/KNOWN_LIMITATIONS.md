# Known limitations of FM1U prototype 0.1

## Live Media Player
- The browser captures microphone/lavalier or audio-file input and runs a provisional YIN-style F0 estimator in an AudioWorklet. The estimator has synthetic sine-wave tests, but has not yet been validated against recorded singing, consonants, breathy voice, vibrato, background noise or real iPhone audio.
- Input gain, 70 Hz high-pass, downward expander/noise gate and feed-forward compressor now run in the shared C11 core, called by WebPlayer through WASM and by the native firmware adapter directly. The ENV page exposes gate threshold, compressor threshold, ratio and makeup gain. Output gain and the -1 dBFS hard peak ceiling now use the shared C11 output stage through WASM and the native firmware adapter.
- A first-pass dual-head delay-line pitch shifter in the shared C11 core now applies scale/key correction to both monitor and record buses. YIN confidence gates correction; a flex deadband preserves small deviations and the retune control smooths ratio changes. Synthetic A4-to-C5 and unvoiced-release tests cover the signal path. This is not yet a studio-grade phase-vocoder: expect transient smearing/phasiness, and validate on real singing before relying on it. Formant preservation, humanize, vibrato processing, full delay/reverb FX and durable preset management remain unimplemented.
- The EDIT page exposes a four-band corrective EQ: high-pass, low-mid bell, presence bell and high-shelf air control. Its cascaded biquads now run in the shared C11 core, called by WebPlayer through WASM and by the native firmware adapter directly. Frequency-response tests cover the four bands; the controls remain generic starting points, not a calibrated vocal preset.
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
- The portable C core now includes scale quantization, absolute-note pitch slew, voiced-confidence hysteresis/octave-jump guarding, sequence timing/tie/rest handling, input gain/high-pass/gate/compressor dynamics, four-band biquad EQ, output gain/-1 dBFS peak ceiling and a fixed-memory dual-head delay-line pitch shifter. The WebPlayer calls these same C functions through WebAssembly; the native firmware adapter calls them directly.
- The shared pitch shifter uses a 4096-float ring buffer (16 KiB) and supports 8–88 kHz and pitch ratios from 0.25 to 4.0. This budget is not yet verified against the FM-1 MCU's available RAM.
- The shifter remains a first-pass time-domain design. Formant preservation, transient quality and real-vocal artifacts still require recorded-singing tests; the shared algorithm does not make it a studio-grade phase-vocoder.
- No FM-1 firmware image is flashable. Exact hardware revision, SDK/ABI, audio I/O, memory map, USB/BLE stack and recovery path must be verified before hardware firmware work is treated as deployable.
