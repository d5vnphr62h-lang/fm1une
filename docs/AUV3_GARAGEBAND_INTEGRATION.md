# FM1U AUv3 and GarageBand integration plan

## Objective
Deliver FM1U as a native iOS Audio Unit Extension that can be inserted into a GarageBand vocal/audio track as an effect. The browser WebPlayer remains independently usable; it is not embedded as an AU and does not become an AU merely by running in Safari or Chrome.

## Three product tracks
1. **FM1U Live Media Player** — standalone browser application for capture, tuner/analysis, live controls, vocal processing and recording/export.
2. **GarageBand integration** — separate MIDI, recording workflow, transport and eventual host-audio adapters. MIDI is control data, not vocal audio.
3. **FM1U Audio Unit** — native iOS Audio Unit Extension for GarageBand and other AUv3 hosts. The initial target is a Voice Processor Effect because the primary use case is processing a live vocal/audio track.

**Shared DSP** is a cross-cutting library, not a fourth product. The AUv3 extension requires a containing iOS app target for packaging/signing, but that container is not a separate FM1U product. Platform-specific audio I/O, UI, MIDI and lifecycle code remains in adapters.

## GarageBand workflow target
- Create or open a GarageBand project.
- Add an Audio Recorder / vocal track.
- Open Track Controls → Plug-ins & EQ → Edit → Audio Unit Extensions.
- Select FM1U Voice Processor.
- Adjust key, scale, retune, flex, humanize, vibrato, formant and mix parameters in the AU view.
- Record the processed track in GarageBand.

Apple documents this Audio Unit Extensions insertion flow for GarageBand on iPhone. Exact UI labels can vary by GarageBand/iOS version.

## AU component design
**First component: effect (aufx)**
- One mono-compatible input bus and one output bus; support stereo when available.
- In-place processing when safe, otherwise separate output buffer.
- No allocations, locks, file I/O, logging or UI work in the render callback.
- Parameter tree with stable identifiers and bounded values.
- Host automation and preset/state restoration.
- Bypass must be click-safe and deterministic.
- Report latency and tail time accurately.
- Silence-safe startup: no microphone monitoring or standalone capture is started by the extension itself; GarageBand supplies the audio input.

**Optional later component: instrument (aumu)**
Only add this if a useful FM1U tone/reference instrument is required. Do not make the vocal effect depend on an instrument component.

## Parameter contract v1 proposal
| Parameter ID | Name | Range | Default |
|---:|---|---:|---:|
| 0 | Key | 0–11 | 0 |
| 1 | Scale | 0–2 | 0 |
| 2 | Retune | 0–127 | 24 |
| 3 | Flex | 0–127 | 48 |
| 4 | Humanize | 0–127 | 12 |
| 5 | Vibrato | 0–127 | 0 |
| 6 | Formant | 0–3 | 0 |
| 7 | Input Trim | 0–127 | 96 |
| 8 | Mix | 0–127 | 127 |
| 9 | Bypass | 0–1 | 0 |

These are proposed AU parameter identifiers, not final public API. Freeze identifiers before shipping presets or automation projects.

## MIDI and FM-1 control boundary
- AU parameter automation is the reliable first control contract.
- The FM-1 can send MIDI CC/Note data to compatible hosts, but GarageBand's ability to route arbitrary external CC messages to third-party AU effect parameters must be verified on a real iPhone/iPad.
- Do not claim that a MIDI controller can directly automate every FM1U AU effect parameter until the GarageBand host test passes.
- If GarageBand does not expose the required mapping, use a companion host workflow or a compatible AU host for MIDI-learn; do not silently substitute MIDI note data for vocal audio.
- MIDI is control data. The vocal audio stream enters the AU through GarageBand's audio graph.

## Build and signing requirements
Native AUv3 development requires Xcode on macOS, an iOS App + Audio Unit Extension target, valid bundle identifiers, signing/provisioning, and physical-device validation. The repository can hold Swift/C++ source and project configuration, but this browser-only development session cannot truthfully claim to have built, signed, installed, or loaded the extension in GarageBand.

## Verification gates
1. Xcode build for the supported iOS deployment target.
2. AU extension appears in GarageBand's Audio Unit Extensions browser.
3. Mono and stereo render tests at supported sample rates and buffer sizes.
4. No render-thread allocation/locking; CPU and memory profiling.
5. State/preset restoration after GarageBand closes and reopens the project.
6. Automation playback and parameter changes without zipper noise.
7. Bypass, silence, clipping, interruption, route changes and app suspension.
8. FM-1 USB-MIDI and BLE-MIDI tests, including disconnect/reconnect and duplicate-event handling.
9. End-to-end vocal recording, round-trip latency measurement and listening tests.

## Current status
The WebPlayer currently has microphone/file capture, RMS/peak metering, monitor-off safety, MIDI Note On/Off and CC controls, plus a provisional YIN-based F0 display added on the feature branch. It does not yet pitch-shift audio. There is no native AUv3 target in the repository and no GarageBand test result.