# iOS Safari diagnostics

Open the WebPlayer with `?diag=1`, for example:

`https://d5vnphr62h-lang.github.io/fm1une/?diag=1`

The console is opt-in and does not change the normal FM1-physical-layout UI when the query parameter is absent. When `?diag=1` is present, it starts as a compact **DIAG** button. Expand it to open a dock beside the FM-1 in landscape or below it in portrait; the player resizes into the remaining viewport, so the 27-key keyboard stays visible. **Hide** collapses the panel without deleting the log; tap **DIAG** to reopen it.

## Run order

Use **Run All** from a direct tap. The diagnostic AudioContext is created/resumed before network requests so iOS Safari receives the audio-unlock gesture.

1. **ENV / LIVE_APP** — secure context, audio-session type where exposed, latency, selected app route, live app AudioContext/worklet state, source, monitor, bypass and current RMS.
2. **MIME / ADD_MODULE** — fetches the actual `fm1-media-processor.js`, rejects HTML fallback responses and checks JavaScript MIME plus `registerProcessor`; then calls `audioWorklet.addModule()` in an isolated diagnostic context.
3. **PRESET** — fetches X01–X08 and H01–H06 JSON banks and checks HTTP status, contract/bank ID, exact slot coverage, read-only flags, profile scope and parameter shape.
4. **TONE** — emits a 440 Hz tone directly from a regular AudioContext oscillator, outside the AudioWorklet.
5. **FILE** — choose a local audio file in the console to test `decodeAudioData()` and a short direct playback.
6. **MIC** — requests microphone access, captures a short analyser window and reports RMS/peak. Tracks are stopped after the measurement.

Each test is isolated: a failed worklet or missing preset file does not prevent later checks from running.

## Interpreting iOS results

- Run the test from HTTPS. A non-secure context cannot use the required microphone/worklet APIs.
- Tap **Run All** or **440 Hz Tone** directly. Do not trigger audio tests from an automatic page-load callback; iOS Safari requires user activation to resume audio.
- The browser does not provide a portable API to force or reliably identify the physical output route. The console reports `navigator.audioSession.type` and AudioContext latency only where exposed. Confirm the selected wired/Bluetooth/speaker route in iOS Control Center and listen for the test tone.
- A non-zero microphone RMS means samples reached the analyser. A near-zero RMS can mean silence, wrong input selection, denied permission, or no samples reaching the graph; speak close to the microphone during the sample window.
- The microphone diagnostic uses a separate analyser graph and stops its stream in a `finally` block. It does not replace or reconfigure the live WebPlayer input.
- The worklet check uses an isolated context and confirms module registration, not full DSP audio output. Start the actual WebPlayer separately to test the complete live signal chain.

## Preset-bank boundary

The X/H banks are validated as versioned read-only metadata. They are not yet selectable runtime presets. See [PRESET_BANK_AUDIT.md](./PRESET_BANK_AUDIT.md) before treating their values as executable controls.
