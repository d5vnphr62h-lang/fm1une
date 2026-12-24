# FM1UNE MIDI adapter — FM1LINK integration

**Status:** implementation branch; draft integration, no physical-hardware validation.
**Scope:** browser Web MIDI control transport only. This is not an audio bridge.

## Architecture

`web-player/fm1-midi-adapter.mjs` isolates the physical FM-1 MIDI transport from the voice DSP and audio I/O. The adapter owns:

- Web MIDI capability detection and permission request;
- explicit, independent input and output selection;
- persisted port IDs, with no silent USB/BLE failover;
- stock MIDI as the default decoder profile;
- RemoteFM1 as an explicit opt-in decoder profile;
- MIDI-learn for observed stock-firmware CC/note messages;
- output Note On route capture so Note Off uses the same port and channel;
- input disconnect cleanup scoped to the selected input port.

The WebPlayer consumes normalized events. It does not import the Moog55 application UI or audio engine.

## Firmware profiles

### Stock

Stock is the default. All incoming Note On/Off messages remain ordinary musical notes on their original MIDI channel, including channels 15 and 16. The adapter does not assume stock V16 transmits encoder or button events.

MIDI-learn can associate an observed CC with an encoder target or an observed Note/CC with a button target. Absolute CC learning is the default for stock. Learning cannot create events that the firmware does not transmit.

### RemoteFM1

RemoteFM1 must be selected manually and only when compatible RemoteFM1 firmware is running:

- channel 16, notes 53–79: 27 musical keys;
- channel 15, notes 0–13: 14 buttons;
- channel 15, CC16–22: seven encoders;
- channel 15, CC7 / CC39: 14-bit MASTER.

Encoder mode is selectable (REL64 default, ABS, signed relative). RemoteFM1 SysEx LED and screen-tile commands are not implemented in this adapter.

## Routing and note ownership

- The input and output ports are selected independently.
- On first connection only, exactly one connected FM-1 input may be selected automatically. If there are multiple candidates, the user must choose.
- Once the user makes a choice, including "no input", discovery never overrides it.
- A disconnected input remains the selected ID but is not rebound to a different device. The exact same ID may rebind when it reconnects.
- Input-owned notes are keyed by port ID, MIDI channel and note. Disconnect cleanup releases only notes owned by that input.
- Output Note On captures its output port ID and channel. Note Off uses that captured route even if the current output selection changes.
- No automatic broadcast, output fallback or broad panic is performed.

## iOS and audio boundary

iOS Safari/Chrome WebKit does not expose Web MIDI in the normal browser context. The adapter reports the missing capability and remains inactive; it does not pretend to provide BLE MIDI on iPhone.

This module carries MIDI only. It does not carry microphone audio, processed voice audio, USB Audio Class streams, or GarageBand audio. The live-voice DSP and iOS audio-session diagnostics remain independent.

## Validation

Run:

```sh
node --check web-player/fm1-midi-adapter.mjs
node --test web-player/tests/fm1-midi-adapter.test.mjs
```

These tests cover profile decoding, MIDI learn, port selection, disconnect/reconnect behavior and output Note On/Off route capture. They do not prove physical USB/BLE behavior. Hardware verification remains a separate test.
