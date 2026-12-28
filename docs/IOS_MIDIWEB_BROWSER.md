# FM1UNE on iPhone through a Web MIDI host browser

## Purpose

This note separates the iPhone MIDI transport question from the live-audio question. The FM1UNE WebPlayer remains a web application. A host browser may supply a Web MIDI-compatible JavaScript API backed by iOS Core MIDI even though stock Safari/WebKit does not expose `navigator.requestMIDIAccess()`.

## Candidate: MIDIWeb Browser

MIDIWeb Browser is a third-party iOS browser intended for Web MIDI sites. Its published implementation description says it bridges JavaScript Web MIDI calls to Apple's Core MIDI through a JavaScript shim and native Swift code. It is therefore a candidate host for the existing FM1UNE `Fm1MidiAdapter`; it is not an FM1UNE dependency and FM1UNE must not assume it is installed.

The adapter intentionally depends on the standard Web MIDI surface, not on MIDIWeb-specific globals. Before treating a host as compatible, verify that its bridge provides all of the following:

- `navigator.requestMIDIAccess({ sysex: false })` and a Promise resolving to a MIDI access object;
- iterable `access.inputs` and `access.outputs` collections;
- input ports with stable `id`, `name`, `state`, and `onmidimessage`;
- output ports with stable `id`, `name`, `state`, and `send(bytes)`;
- `access.onstatechange` notifications when ports connect or disconnect.

The Web MIDI API requires a secure context (HTTPS) and user permission. FM1UNE requests access only after the user taps its MIDI control, with SysEx disabled. The MIDIWeb developer describes a JavaScript polyfill bridged to Apple's Core MIDI; that supports the architectural premise, but does not by itself prove every method and event above behaves identically on every app/iOS release. The physical compatibility check remains mandatory.

The adapter must use feature detection at runtime:

- If `navigator.requestMIDIAccess` exists, offer MIDI connection and request access from a user gesture.
- If it does not exist, report Web MIDI unavailable and leave the rest of the WebPlayer usable.
- Do not reject a host solely because its user-agent identifies iOS. An iOS host may inject a compatible API.
- Keep stock MIDI as the default. RemoteFM1 remains explicit opt-in.
- MIDI remains control data only. This path does not provide microphone input, USB Audio Class routing, speaker/headphone selection, or live audio loopback.

## iPhone validation procedure

Run this only after loading the FM1UNE page in the candidate host browser:

1. Connect the physical FM-1 to the iPhone over USB-C or pair it as a Bluetooth MIDI device.
2. Open the FM1UNE WebPlayer in MIDIWeb Browser over HTTPS.
3. Tap the MIDI connect control and grant the browser's MIDI-device permission.
4. Confirm that the FM-1 appears as an input and output. Select each explicitly; do not infer USB/BLE from a display name alone.
5. In stock profile, press several FM-1 keys and confirm the incoming note monitor reports ordinary MIDI notes. Confirm the 27-key musical input is not reinterpreted as RemoteFM1 controls.
6. Enable MIDI output deliberately and use a low-volume test note. Confirm Note On and Note Off arrive on the same selected output.
7. Disconnect and reconnect the device. Confirm that no silent port switch or duplicate route occurs.
8. Repeat using BLE MIDI after the USB test, not simultaneously unless the test explicitly checks duplicate paths.

Record host app version, iOS version, FM-1 firmware, transport (USB/BLE), selected port names, and the diagnostic log. A successful MIDI test does not prove that the WebPlayer's microphone or AudioWorklet output is routed correctly.

## GarageBand boundary

GarageBand for iPhone documents connecting a compatible Bluetooth MIDI device to play and control Touch Instruments. That makes GarageBand a valid MIDI destination/instrument host, but it should not be assumed to provide general-purpose MIDI-thru from an incoming FM-1 port to another app or back to the FM-1.

For live vocal processing in GarageBand, the repository's separate target is a native FM1UNE Audio Unit Extension (AUv3) effect. GarageBand supplies the audio graph to the AU; the FM-1 MIDI adapter remains a separate control path. External MIDI CC mapping to third-party AU parameters is still a hardware/host validation item, not a guaranteed feature.

## Known limitations and non-claims

- Stock iOS Safari and other ordinary iOS browsers using WebKit do not provide native Web MIDI.
- MIDIWeb Browser is a third-party host candidate; FM1UNE has not yet been physically tested inside it.
- The MIDI host bridge does not fix iOS Web Audio input/output routing or audio-session behavior.
- No physical USB-C/BLE-MIDI result is claimed by this document.
- No firmware installation, flashing, or firmware modification is part of this test.

## References

- MIDIWeb Browser App Store listing: https://apps.apple.com/us/app/midiweb-browser/id6757226617
- MIDIWeb implementation overview: https://5of12.co.uk/journal/why-we-made-midiweb/
- MIDIWeb MIDI API notes: https://maypop.ai/docs/sdk/midi/
- Apple GarageBand Bluetooth MIDI guide: https://support.apple.com/en-euro/guide/garageband-iphone/chse356a0321/ios
- FM1UNE AUv3 plan: [AUV3_GARAGEBAND_INTEGRATION.md](./AUV3_GARAGEBAND_INTEGRATION.md)
