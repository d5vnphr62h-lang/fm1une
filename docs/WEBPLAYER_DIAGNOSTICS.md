# FM1UNE WebPlayer diagnostics

The DIAG control opens a compact, collapsible event console on supported desktop and mobile browsers. It records technical state transitions only: audio startup and failures, worklet/DSP selection, first meter and pitch events, monitor state, and MIDI access/port/traffic events.

## Audio interpretation

- **Input detected** means the worklet is receiving audio samples; it does not prove audible output.
- **DSP mode: shared-wasm** means the shared pitch/DSP module loaded. **meter-only** means pitch processing is unavailable.
- **Output graph connected** means the worklet is connected to AudioContext.destination; it does not guarantee that the operating system has routed sound to the expected physical speaker.
- Microphone monitoring remains off until the user explicitly confirms a wired headphone connection. The independent 440 Hz test tone is routed directly to the browser's system output and can distinguish output routing from microphone-monitor gating.
- The WebPlayer uses the operating-system audio route. The page does not pretend to select speaker or Bluetooth sinks; choose those in iOS/Android system controls.

## MIDI interpretation

Audio and MIDI are separate paths. MIDI status reports Web MIDI API availability, enumerated ports, selected IN/OUT ports, and a bounded sample of transmitted/received messages. API availability alone is not proof that the physical FM-1 exposes class-compliant USB-MIDI or BLE-MIDI.

iOS Safari and Chrome share WebKit and normally do not expose Web MIDI. Audio, virtual keys and diagnostics remain available; physical MIDI requires a native bridge or a browser/platform that exposes Web MIDI.

## Copy and GitHub report

- **Copy Log** copies the visible technical event log for pasting into a support conversation.
- **Prepare GitHub report** opens a prefilled issue draft in the FM1UNE repository. Nothing is submitted automatically. The user must inspect the draft and press GitHub's submit button.
- The draft contains technical capability/state fields and a bounded recent event log. It does not contain microphone audio, audio files, credentials, or device identifiers. Review the draft before submitting.

No diagnostics are transmitted in the background. Opening the DIAG panel is user-controlled.