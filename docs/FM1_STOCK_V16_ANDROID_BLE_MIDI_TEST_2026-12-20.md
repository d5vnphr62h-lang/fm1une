# FM-1 Stock V16 — Physical BLE-MIDI Host Test (2026-12-20)

## Scope and separation

This is a shared FM-1 platform finding for FM1UNE and other FM-1 projects. It records an owner-reported physical test using the stock FM-1 V16 firmware and an Android BLE-MIDI bridge. It does not import M55 Pocket instrument-engine code or its custom panel protocol into FM1UNE.

No firmware was flashed or changed during this test.

## Test setup

- Physical M-VAVE FM-1 confirmed by the owner to be running official stock firmware V16.
- Nubia Android phone, Android 16.
- Android BLE-MIDI connection utility used to connect the FM-1 and expose it to Android's MIDI subsystem.
- FM1UNE WebPlayer opened in Chrome over HTTPS.
- The WebPlayer's MIDI IN/OUT list initially showed only `MIDI DRC (connected)`; the physical FM-1 BLE endpoint was not exposed to Chrome until the BLE-MIDI connection utility was used.

## Confirmed owner-reported results

1. After connecting the FM-1 through the Android BLE-MIDI utility, playing the physical FM-1 keys caused the FM1UNE/M55 browser player to receive the musical key events.
2. The browser UI visibly reflected physical key presses and the Android phone produced audio from the WebPlayer's sound engine.
3. The FM-1's own sound engine also continued producing audio. Turning down the physical FM-1 MASTER reduced its own output while the Android WebPlayer audio remained audible. These are separate audio paths.
4. Physical FM-1 encoders/knobs did not change WebPlayer parameters.
5. Physical preset/program selection did not change the WebPlayer program.
6. The owner has now installed a MIDI connection utility on the iPhone and intends to test the WebPlayer there. That iPhone test is pending; no result is claimed here.

This establishes the practical Android path:

`FM-1 stock V16 → BLE MIDI → Android BLE-MIDI bridge → Android MIDI subsystem → Chrome Web MIDI → WebPlayer note/audio path`.

## Important interpretation

- This is a successful physical BLE-MIDI musical-note test, not just a GATT discovery or simulated test.
- The test confirms note input, but does not yet prove that stock V16 sends encoder, button, MASTER, or preset-selection events.
- No raw MIDI event capture was made while moving the encoders, MASTER, function buttons, or preset selector. Their absence from the WebPlayer UI is therefore not sufficient to conclude that the FM-1 sends no such events. A raw incoming MIDI monitor is needed to distinguish device-side non-transmission from a channel/message-map mismatch or host decoder issue.
- Existing FM1UNE RemoteFM1 mappings are opt-in/proposed mappings; do not assume that a custom panel map applies to stock V16.
- Keep the 27 physical piano keys as musical Note On/Off input. Do not repurpose them as control buttons.
- BLE MIDI transports MIDI/control data, not the FM-1's audio. The FM-1 speaker/headphone output and the Android WebPlayer audio are independent audio paths.

## Consequences for FM1UNE

1. Add a repeatable physical BLE-MIDI acceptance test to the platform validation matrix: pair/connect through an Android BLE-MIDI bridge, select the actual FM-1 MIDI input in Chrome, play and release notes, and verify browser event/audio response.
2. Add or use the diagnostic MIDI event monitor to capture raw messages while testing one physical control at a time: encoder clockwise/counter-clockwise, MASTER movement, each relevant function button, and preset selector movement.
3. Record MIDI status byte/channel, data bytes, timestamp, selected port identity, and source. Do not log device identifiers unnecessarily.
4. Verify MIDI IN and MIDI OUT independently. Successful note input does not establish that MIDI OUT or bidirectional panel feedback works.
5. Repeat the test over USB-MIDI separately if/when a suitable cable and host path are available. Do not infer USB behaviour from BLE results.
6. Test iPhone separately. iOS browser Web MIDI support differs from Android Chrome; an installed MIDI connection app alone does not establish that Safari/Chrome on iOS can access that MIDI endpoint. Validate the actual host app/bridge route before claiming iPhone browser support.

## Relation to custom firmware

A custom FM-1 firmware may be able to emit a dedicated panel-control MIDI protocol, but that is a separate firmware/host contract and must be explicitly versioned/profile-gated. It is not evidence that stock V16 already emits those events. FM1UNE must keep stock MIDI as the safe default and enable any RemoteFM1/custom panel mapping only when the matching firmware/profile is selected.

Do not copy M55 Pocket-specific CC assignments or instrument-engine behavior into FM1UNE without an independent FM1UNE protocol audit and tests.

## Acceptance status

| Capability | Evidence status |
|---|---|
| Stock FM-1 V16 identity | Owner-confirmed |
| Android BLE-MIDI bridge exposes FM-1 to Chrome | Owner-tested, working |
| Physical FM-1 keys → Chrome Web MIDI | Owner-tested, working |
| Android WebPlayer audio from physical keys | Owner-tested, working |
| FM-1 internal audio and Android WebPlayer audio are separate | Owner-tested, working |
| Encoder/knob MIDI traffic | Not captured; unresolved |
| Button and preset-selection MIDI traffic | Not captured; unresolved |
| FM-1 → host MIDI OUT/bidirectional control | Not validated |
| iPhone MIDI host route | Pending owner test |
| USB-MIDI route | Not tested in this session |
| Any firmware flash/recovery | Not tested; no flash authorized |
