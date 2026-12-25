# FM1UNE iOS browser and MIDI bridge strategy

## Capability boundary

Safari on iOS and Chrome on iOS both run on WebKit. Changing the browser brand does not add the Chromium Android Web MIDI implementation. A secure origin and user gesture are still required for browser microphone/audio permissions, but neither grants access to CoreMIDI.

| Capability | iOS Safari / Chrome | Android Chrome |
|---|---|---|
| Web Audio / AudioWorklet | Supported on current iOS releases; resume AudioContext from a user gesture | Supported |
| Microphone capture | getUserMedia, secure context and explicit permission | getUserMedia, secure context and explicit permission |
| Web MIDI API | Not exposed in ordinary browser WebKit | Available on supported devices/origins; explicit permission and port selection |
| USB MIDI device access | No general WebUSB/WebMIDI path for arbitrary class-compliant devices | Depends on Android USB host/device and browser MIDI support |
| BLE MIDI | No general browser MIDI API path | Depends on Android BLE MIDI service and browser exposure |
| Audio output selection | OS route / system audio session; do not promise setSinkId | OS route; setSinkId support varies |

The WebPlayer must remain one responsive application. Capability detection selects an adapter; it must not fork the UI or silently claim unsupported connectivity.

## iOS solution hierarchy

1. Browser-only fallback: microphone/file input, Web Audio DSP, local diagnostics, virtual 27-key musical input and file export. This works without a helper app.
2. Native iOS bridge (required for reliable physical MIDI): a small signed iOS host containing a WKWebView and a CoreMIDI adapter. The same hosted WebPlayer assets run inside WKWebView. Native code enumerates USB/BLE MIDI endpoints, requests OS permission/pairing as applicable, and forwards normalized MIDI events to JavaScript.
3. No token or direct GitHub credentials in the client: diagnostic export remains copy/paste or a user-reviewed GitHub issue draft. A future authenticated report service would require a separately secured backend and explicit consent.

A PWA installed from Safari remains WebKit and does not gain CoreMIDI or Web MIDI access. A custom URL scheme alone is not a continuous MIDI transport.

## Versioned JavaScript bridge contract (proposal v1)

The native host injects window.fm1NativeBridge only when the real bridge is available:
- version: integer protocol version, initially 1.
- getCapabilities(): returns midiIn, midiOut, usbMidi and bleMidi booleans.
- requestPorts(): requests access through native OS APIs and returns { inputs: [{ id, name }], outputs: [{ id, name }] } using session-scoped port handles.
- sendMidi({portId,bytes,timestampUs}): sends a validated 1–3 byte MIDI packet to a selected output.
- setEventHandler(handler): registers callbacks for { type: 'midi', portId, bytes, timestampUs } and { type: 'portsChanged' } events.
- close(): releases endpoint handles and listeners.

WKWebView transport uses a dedicated WKScriptMessageHandler for JS-to-native commands and a serialized event channel back to the page. Validate protocol version, payload size, MIDI byte ranges and selected-port ownership on both sides. Never expose raw CoreMIDI object identifiers as persistent IDs.

The page must feature-detect the bridge; it must not spoof navigator.requestMIDIAccess. The browser MIDI adapter and native bridge adapter normalize packets into the same event model, including source ownership, echo suppression and all-notes-off resynchronization.

## Audio and MIDI remain separate

CoreMIDI transports notes and controls; it does not carry microphone audio. Audio still uses the Web Audio graph inside WKWebView unless a later native audio engine is explicitly designed. Native route selection is an AVAudioSession responsibility, not an HTML speaker selector. Monitor defaults OFF and remains protected by the wired-headphone confirmation already used by the WebPlayer.

## Acceptance tests before claiming iOS hardware support

- Safari and Chrome iOS: microphone permission, AudioContext resume, AudioWorklet load, file decode and local diagnostic export.
- WKWebView bridge: capability handshake, port enumeration, user-approved connection, note/CC in, note/CC out, disconnect/reconnect, malformed-message rejection and app-background handling.
- USB and BLE separately: verify both directions, MIDI timestamps, channel handling, source-owned note release and no echo loops.
- GarageBand iOS: confirm the actual host route and whether the physical FM-1 appears as a CoreMIDI endpoint. Browser success alone is not evidence of GarageBand integration.
- Audio: verify output route, clipping, latency, monitor feedback and route changes on the exact iPhone/iOS release.

This is a design contract, not evidence that a native iOS companion app or hardware connection already exists.
