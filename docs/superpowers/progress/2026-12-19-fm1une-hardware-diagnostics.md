# FM1UNE Hardware Diagnostics Progress

**Date:** 2026-12-19  
**Branch:** `feat/diag-midi-hardware-observer-2026-12-19`  
**PR:** [#12 — physical FM-1 MIDI and USB audio diagnostics](https://github.com/d5vnphr62h-lang/fm1une/pull/12)  
**Base:** `main` (includes the diagnostic dock work from draft PR #9)

## Completed

- Read-only capability report for Web MIDI, WebUSB and Web Bluetooth.
- Actual MIDI port enumeration via the app's existing MIDIAccess session.
- Explicit Connect MIDI button reuses the same app connection; no second MIDIAccess request.
- 10-second incoming MIDI monitor, manual stop, 12-message sample cap, Note On/Off, CC, pitch bend and other event counts.
- Diagnostic observer is isolated so a diagnostic exception cannot interrupt normal MIDI handling.
- Audio input/output enumeration without a permission request or device-ID logging.
- Mic RMS test now opens the exact input selected in the WebPlayer. A selected-device failure is reported; it does not silently fall back to the phone microphone.
- CI and Pages workflows include the hardware diagnostic tests.
- iOS diagnostic documentation updated.

## Test-first evidence

1. MIDI diagnostics acceptance tests were committed before implementation and failed because `inspectHardwareCapabilities` was not exported. The failure was confirmed in CI run [50486744765](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50486744765).
2. The MIDI diagnostics implementation passed all four initial hardware tests in CI run [50486970778](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50486970778).
3. Audio endpoint tests were added before the audio implementation and failed because `summarizeAudioDevices` was not exported. The failure was confirmed in CI run [50487181860](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50487181860).
4. Final CI run [50487340654](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50487340654) passed: native/WebAssembly build, sanitizers, existing WebPlayer tests, six hardware diagnostics tests, diagnostic dock UI test, syntax check and feature-parity checks.
5. The WebPlayer checks run [50487340617](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50487340617) passed.
6. CodeQL run [50487340633](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50487340633) passed for JavaScript/TypeScript and C/C++.

## Remaining physical validation

Not performed in CI and not claimed:
- iPhone Safari / iOS Chrome external audio endpoint enumeration with the physical FM-1.
- Selected FM-1 audio input RMS while a signal is present.
- MIDI input observation from physical keys and encoders on a browser that supports Web MIDI.
- Real device output response; diagnostics intentionally send no MIDI test command.
- USB audio output routing or disabling the FM-1's internal sound engine.

## Safety / integration

- PR #12 remains draft and unmerged.
- PR #9 remains open; PR #12 currently includes its diagnostic-dock changes because the hardware work is validated against `main`.
- No firmware flashing, merge, release, or hardware configuration changes were performed.


## Final head verification

Final branch head: `4bc0de1b514349f9036c327523edd1252a41bb00`.

- [FM1U WebPlayer CI run 50487774026](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50487774026): passed. Includes native/WebAssembly build, sanitizers, all browser/DSP tests, six hardware diagnostics tests, diagnostic dock UI test, syntax check and feature-parity checks.
- [FM1U WebPlayer checks run 50487774051](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50487774051): passed.
- [CodeQL run 50487774118](https://github.com/d5vnphr62h-lang/fm1une/actions/runs/50487774118): JavaScript/TypeScript and C/C++ analyses passed.

The diagnostic button label is **Input RMS** (rather than Mic RMS) because the test now measures whichever audio input is selected, including an exposed USB audio interface.
