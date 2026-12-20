# FM1UNE MIDI control protocol (proposal v1)

This is a **project-level proposed mapping**, not a claim about stock M-VAVE FM-1 firmware, its factory CC assignments, or GarageBand behavior. The physical FM-1's outgoing CC numbers still need to be observed on hardware and may require a configurable remap. Do not treat this proposal as a verified stock-device contract.

## RemoteFM1 opt-in profile (proposed mapping)

The WebPlayer exposes an optional `REMOTE FM1` profile in PORTS. It is separate from the stock MIDI channel-1 profile and is disabled by default. The profile choice and explicitly selected MIDI port IDs are retained in browser-local storage; a temporarily disconnected selected port can be rebound when the same ID returns. In this proposal, channel 16 Note On/Off notes 53–79 represent the 27 musical keys; channel 15 note indices 0–12 represent OCT−, OCT+, FX, SEL, ENV, LFO, EDIT, GLO, HOME, SAVE, ARP, SEQ and PLAY/STOP; channel 15 CC 16–22 represent SELECT, ALGORITHM, PRESETS and KNOB1–4 using signed relative values centered on 64. MASTER uses channel 15 CC 7/39 as a 14-bit pair.

This mapping is a software proposal only. The physical FM-1 firmware's exact message assignments have not been verified on hardware. REC is not included in the proposed physical button map. The app's separate on-screen REC control remains independent.

## Transport and channel

- USB-MIDI 1.0 is the preferred wired control path where the FM-1 exposes a class-compliant MIDI port.
- BLE-MIDI is optional; Android pairing, reconnection, and browser exposure require physical testing.
- MIDI carries note/control data, not microphone audio.
- STOCK MIDI uses channel 1 only (status nibble 0). REMOTE FM1 is a separate, manually selected profile using the proposed channel 15/16 mapping above.
- MIDI IN and MIDI OUT are selected independently in the PORTS panel. The browser does not automatically select the first device.
- The SEQ button only opens the sequencer page; PLAY/STOP starts or stops the sequencer transport. Audio capture must first be started from the WebPlayer UI so microphone permission is requested inside a real user gesture. MIDI input must not synthesize a browser click or attempt microphone startup.
- MIDI Target is enabled by default. Incoming Note On/Off from the selected input controls the pitch target. Disable MIDI Target on the NOTES page to ignore incoming note targets.

## Project CC map

| CC | Parameter | Range / encoding | Status |
|---:|---|---|---|
| 20 | Key / root | 0–11 | Existing mapping |
| 21 | Scale | 0–2 | Existing subset |
| 22 | Retune | 0–127 | Existing |
| 23 | Pitch Window | 0–127 | Existing |
| 24 | Sustain | 0–127 | Existing |
| 25 | Vibrato depth | 0–127 | Existing |
| 26 | Reserved | — | Not used by this extension |
| 27 | Input gain | 0–127 | Existing |
| 28 | Output level | 0–127 | Existing |
| 29 | Bypass | 0–1 | Existing |
| 40 | Source Range | 0–3 | Proposed extension |
| 41 | Pitch Tracking | 0–100 normalized | Proposed extension |
| 42 | Detune | -100…+100 cents normalized | Proposed extension |
| 43 | Octave Link | 0/1 | Proposed extension |
| 44 | Transpose | -12…+12 semitones normalized | Proposed extension |
| 45 | Formant Shift | -12…+12 semitones normalized | Host plan only |
| 46 | Vocal Tract | 50…190% normalized | Host plan only |
| 47 | Tone Link | 0/1 | Host plan only |
| 48 | Vibrato Depth | -12…+12 semitones normalized | Host plan only |
| 49 | Vibrato Delay | 0…2000 ms normalized | Host plan only |
| 50 | Vibrato Attack | 0…2000 ms normalized | Host plan only |
| 51 | Keep Natural | 0/1 | Host plan only |
| 52 | Pitch-class Bypass Mask | 0…4095 mapped to 0…127 | Browser pitch path |
| 53 | MIDI Target | 0/1 | Browser note target |
| 54 | Harmony Voices | 0…4 | Host plan only |
| 55 | Selected Harmony Voice Interval | -24…+24 semitones normalized | Host plan only |
| 56 | Selected Harmony Voice Level | 0…127 | Host plan only |
| 57 | Selected Harmony Voice Pan | -64…+63 normalized | Host plan only |
| 58 | Pitch Profile | 0 = Smooth, 127 = Edge | Browser pitch path |
| 59 | Latency Profile | 0 = Live, 64 = Low, 127 = Quality | Host planning only |
| 60 | Voice Effect | 0–2 | Existing effect selector |
| 61 | Bypass Note Select | 0–127 MIDI note | Proposed extension; paired with CC 62 |
| 62 | Bypass Note State | 0 = off, 127 = on | Proposed extension; applies CC 61 to the selected note or pitch class according to Octave Link |

For CC 55–57, SELECT chooses which of the four harmony slots receives the control update. The 7-bit CC ranges are converted to the semantic ranges shown above. On the NOTES page, SELECT toggles bypass for the currently held target note. The browser emits CC 61 (note number) followed by CC 62 (bypass state); when Octave Link is enabled this changes the entire pitch class, otherwise it changes only that MIDI note.

## Note and port behavior

- The virtual 27-key keyboard remains musical input and sends matching Note On/Off events.
- Incoming notes from the selected MIDI input become pitch targets when MIDI Target is enabled.
- Incoming supported CC messages update the corresponding UI controls. They are not echoed automatically.
- If the selected input and output share the same port ID, recent identical transmitted messages are filtered to reduce MIDI echo loops.
- Changing or disconnecting a selected input releases notes owned by that input. Changing the output sends All Notes Off (CC 123) to the old output and resynchronizes the newly selected output. RemoteFM1 keys use distinct note ownership IDs so Note Off releases only the matching held key.

## DSP and compatibility boundary

Source Range, Pitch Tracking, Detune, Transpose, Smooth/Edge response, octave-linked pitch-class bypass, and individual MIDI-note bypass are connected to the browser AudioWorklet. The portable C11 runtime has corresponding pitch-profile configuration and processing hooks.

Formant Shift, Vocal Tract, Tone Link, vibrato shaping, and Harmony Stack currently produce host-side parameter plans only; they are not yet audible processing.

The proposed extension CC numbers must be compared with the actual FM-1's MIDI output before claiming direct factory-firmware compatibility. A future firmware mapping should use this table only after confirming the hardware's available CC/control routing.