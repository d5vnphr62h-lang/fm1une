# iOS Safari diagnostics

Open the WebPlayer with `?diag=1`, for example:

`https://d5vnphr62h-lang.github.io/fm1une/?diag=1`

The console is opt-in and does not change the normal FM1-physical-layout UI when the query parameter is absent.

## Run order

Use **Run All** from a direct tap. The diagnostic AudioContext is created/resumed before network requests so iOS Safari receives the audio-unlock gesture.

1. **ENV / LIVE_APP** — secure context, audio-session type where exposed, latency, selected app route, live app AudioContext/worklet state, source, monitor, bypass and current RMS.
2. **Live Audio Buses** — post-dynamics input RMS, processed output/capture RMS, AudioWorklet-output RMS, output-level setting, pitch/confidence/correction ratio, meter freshness and privacy-safe microphone track settings.
3. **MIME / ADD_MODULE** — fetches the actual `fm1-media-processor.js`, rejects HTML fallback responses and checks JavaScript MIME plus `registerProcessor`; then calls `audioWorklet.addModule()` in an isolated diagnostic context.
4. **PRESET** — fetches X01–X08 and H01–H06 JSON banks and checks HTTP status, contract/bank ID, exact slot coverage, read-only flags, profile scope and parameter shape.
5. **TONE** — emits a 440 Hz tone directly from a regular AudioContext oscillator, outside the AudioWorklet.
6. **FILE** — choose a local audio file in the console to test `decodeAudioData()` and a short direct playback.
7. **MIC** — requests microphone access, captures a short analyser window and reports RMS/peak. Tracks are stopped after the measurement.

Each test is isolated: a failed worklet or missing preset file does not prevent later checks from running.

## Interpreting iOS results

- Run the test from HTTPS. A non-secure context cannot use the required microphone/worklet APIs.
- Tap **Run All** or **440 Hz Tone** directly. Do not trigger audio tests from an automatic page-load callback; iOS Safari requires user activation to resume audio.
- The browser does not provide a portable API to force or reliably identify the physical output route. The console reports `navigator.audioSession.type` and AudioContext latency only where exposed. Confirm the selected wired/Bluetooth/speaker route in iOS Control Center and listen for the test tone.
- A non-zero microphone RMS means samples reached the analyser. A near-zero RMS can mean silence, wrong input selection, denied permission, or no samples reaching the graph; speak close to the microphone during the sample window.
- The microphone diagnostic uses a separate analyser graph and stops its stream in a `finally` block. It does not replace or reconfigure the live WebPlayer input.
- The worklet check uses an isolated context and confirms module registration, not full DSP audio output. Start the actual WebPlayer separately to test the complete live signal chain.

## Interpreting Live Audio Buses

Run **Live Audio Buses** while the microphone is active and you are speaking or singing, first with MONITOR OFF and then with MONITOR ON.

- `postDynamicsInputRms` is the signal level after the input dynamics stage; it is not raw microphone ADC RMS.
- `processedOutputRms` is the processed capture/record bus after pitch/effects/output gain.
- `audioWorkletOutputRms` is the AudioWorklet's first output bus, measured before the browser's AudioContext destination and the physical device route. It should be zero when MONITOR is OFF and should become non-zero when MONITOR is ON and valid input is present. It does **not** prove that the iPhone speaker or selected headset is producing sound.
- If processed output is non-zero but speaker monitor RMS stays at zero with MONITOR ON, investigate the monitor gate or graph routing.
- If both processed and AudioWorklet-output RMS are non-zero but the sound remains quiet, compare the measured levels with the iOS 440 Hz Tone result and check the system output route/volume manually. The browser cannot measure acoustic output. Do not raise DSP gain blindly; confirm headroom and clipping first.
- The microphone track report contains only sample rate, channel count and the three requested browser processing flags. Device identifiers are deliberately excluded.

For a useful capture, start the actual WebPlayer, speak a sustained vowel for several seconds, enable MONITOR, then tap **Live Audio Buses**. Copy the complete diagnostic log while audio is still running. Repeat once with MONITOR OFF for comparison.

## Preset-bank boundary

The X/H banks are validated as versioned read-only metadata. They are not yet selectable runtime presets. See [PRESET_BANK_AUDIT.md](./PRESET_BANK_AUDIT.md) before treating their values as executable controls.
