# Live vocal input and target-key correction design

Status: design contract for the next implementation milestone. No pitch-corrected audio is implemented by this document.

## 1. Runtime layers

1. **Capture:** request a mono microphone stream using `getUserMedia` with echo cancellation, noise suppression, and automatic gain control disabled where the browser honors those constraints. Use HTTPS (GitHub Pages provides HTTPS). External USB-C/Lightning microphones are selected by the operating system/browser; device selection UI is a later enhancement.
2. **Analysis:** an AudioWorklet receives audio frames, estimates F0 and confidence, and classifies voiced/unvoiced frames. The main thread must not run per-sample or per-hop DSP.
3. **Target engine:** choose exactly one target policy per frame:
   - `target-key`: an active MIDI note is the absolute target pitch.
   - `scale`: quantize detected F0 against root + scale mask.
   - `bypass`: unity ratio.
4. **Pitch shifter:** apply the ratio in a separately tested, formant-aware pitch-shifter. Do not equate an F0 estimate or ratio calculation with audible correction.
5. **Output:** connect to the Web Audio destination only when the user explicitly enables monitoring. Monitoring defaults OFF. Provide a clear bypass/mute control and warn that loudspeaker monitoring can feed back.

## 2. Target-key semantics

- A UI key press or MIDI Note On (velocity > 0) sets `activeTargetMidi` and enters/maintains target-key mode.
- Releasing the active key or receiving matching MIDI Note Off (or Note On velocity 0) clears the target. If configured fallback is `scale`, return to root/scale correction; otherwise use bypass.
- Multiple held notes require deterministic policy. Initial implementation: last Note On wins; when it is released, restore the most recently held remaining note. Maintain a bounded 27-key/UI plus MIDI note-hold table; do not infer polyphonic vocal correction.
- MIDI Note messages use the configured MIDI channel and must not be confused with CC control messages. Channel/port selection remains a later feature; prototype default is channel 1.
- The 27-key display is a logical 27-note range, not a verified mapping of physical FM-1 buttons.

## 3. AudioWorklet message contract

Main thread to worklet parameter snapshot:

```json
{
  "type": "params",
  "version": 1,
  "mode": "target-key",
  "activeTargetMidi": 60,
  "fallbackMode": "scale",
  "rootPc": 0,
  "scaleMask": 2741,
  "retune": 24,
  "flex": 48,
  "humanize": 12,
  "vibrato": 0,
  "inputGain": 96,
  "outputLevel": 100,
  "monitorEnabled": false,
  "bypass": false
}
```

Validation rules:
- `mode` is one of `target-key`, `scale`, `bypass`.
- `activeTargetMidi` is an integer 0..127 or null.
- `rootPc` is 0..11; `scaleMask` is a 12-bit mask (0..4095).
- Normalized control values are integers 0..127.
- `monitorEnabled` defaults false and must be explicitly enabled by user gesture.
- Invalid or stale messages are ignored; the worklet retains the last valid parameter snapshot.
- Parameter updates are state snapshots, not audio data. Microphone samples remain on the AudioWorklet input.

Discrete note events may use:
```json
{"type":"note-on","note":60,"velocity":100,"channel":0}
{"type":"note-off","note":60,"channel":0}
```

## 4. Capture and mobile constraints

- Request `channelCount: 1` as a constraint, but inspect the actual track settings; browsers may ignore constraints.
- Do not assume iOS Safari/Chrome and Android expose identical Web Audio, Web MIDI, USB audio, or Bluetooth MIDI capabilities.
- Do not assume browser microphone capture can be routed back to the same external interface or DAW.
- Measure actual sample rate, render quantum, end-to-end latency, underruns, and CPU on each target device.
- Start capture from an explicit user gesture. Stop all MediaStream tracks and close AudioContext on stop/page teardown.
- Do not create an audible feedback loop by connecting the microphone directly to speakers. No direct monitoring in the first implementation.

## 5. Implementation order and acceptance criteria

1. Add target-key state and UI note hold/release without audio output.
2. Add MIDI Note On/Off parsing and tests, separate from CC parsing.
3. Implement an AudioWorklet capture/analyser path with voiced/unvoiced and confidence telemetry; still no speaker output.
4. Benchmark F0 candidates on fixed fixtures at 44.1/48 kHz.
5. Implement and independently test a formant-aware pitch-shifter.
6. Enable output behind explicit headphone/monitor consent; default OFF.

Acceptance requires note hold/release correctness, fallback behavior, no leaked mic tracks/AudioContexts, no audio output while monitoring is OFF, and measured latency/CPU reports on real iPhone and Android devices.
