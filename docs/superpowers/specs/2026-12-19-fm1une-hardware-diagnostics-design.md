# FM1UNE Hardware Diagnostics Design

**Status:** Approved implementation direction, 2026-12-19  
**Branch:** `feat/diag-midi-hardware-observer-2026-12-19`  
**Stacked on:** Diagnostic dock PR #9

## Goal

Make the FM1UNE diagnostic console able to distinguish browser API availability, actual MIDI port enumeration, and incoming physical FM-1 MIDI traffic, without changing device state or claiming unsupported USB audio routing.

## Current evidence

- `web-player/app.js` already calls `navigator.requestMIDIAccess({sysex:false})` from the MIDI Connect button.
- The app enumerates MIDI inputs and outputs, attaches `onMidiMessage` to inputs, and handles Note On/Off plus mapped Control Change messages on MIDI channel 1.
- The diagnostic console currently reports audio context, worklet, presets, tone, file decode and microphone RMS, but has no hardware/MIDI test.
- iOS Safari does not expose Web MIDI; browser capability must be detected at runtime, not inferred from a USB cable being connected.
- WebUSB and Web Bluetooth are separate APIs and must not be presented as USB-MIDI or Bluetooth-MIDI support unless the browser actually exposes a compatible transport.

## Design

1. **Capability report (read-only):** report secure context and presence/absence of Web MIDI, WebUSB, and Web Bluetooth. Do not request USB/Bluetooth permissions and do not infer a connected device from API presence.
2. **Audio endpoint inventory:** enumerate browser-visible audio inputs and outputs without requesting permission. The RMS capture test must use the input currently selected in the WebPlayer; if an exact selected input cannot be opened, report that failure rather than silently falling back to the iPhone microphone.
3. **Reuse the app MIDI session:** the diagnostic receives read-only callbacks from the existing app connection and a snapshot of its enumerated ports. The diagnostic must not call `requestMIDIAccess` independently or create a competing listener.
4. **Explicit connection action:** a diagnostic button invokes the existing `connectMidi()` function from a direct user gesture. Permission prompts therefore remain user-initiated.
5. **Incoming event monitor:** an explicit 10-second monitor records incoming Note On, Note Off, CC, and other MIDI status messages. It reports per-type counts and a small bounded sample with port name/channel/data bytes. It observes the app's existing event handler and does not change note ownership or parameter values.
6. **No outbound probe:** do not send MIDI notes, CC, SysEx, Active Sensing, or clock messages as part of diagnosis. Outbound support is reported from enumerated output ports only.
7. **Clear interpretation:** distinguish API unavailable, permission denied, API available but no ports, input/output ports present, and incoming traffic observed. Never call this an end-to-end hardware pass.

## Safety and scope boundaries

- No USB audio routing, DAC switching, or suppression of the FM-1's internal sound is claimed or implemented.
- No stock firmware CC map is invented; only observed raw MIDI messages and the app's existing channel-1 mappings are reported.
- No firmware, hardware configuration, or saved presets are modified.
- WebUSB/Web Bluetooth presence is capability metadata only; this implementation does not pair devices through those APIs.
- The monitor is opt-in and time-bounded; it stops automatically after 10 seconds and can be stopped manually.
- Port identifiers are not written to the log; human-readable port names are used where available.

## Acceptance criteria

- On iOS Safari, capability report clearly says Web MIDI unavailable and does not show a false USB-MIDI connection.
- Audio input/output enumeration lists the browser-visible endpoints without logging opaque device IDs; selected-input RMS uses the exact selected device.
- Where Web MIDI exists, Connect MIDI invokes the app's existing connection path and shows actual input/output counts and port names.
- With no MIDI API or no MIDI ports, the UI gives a precise result without throwing.
- During the 10-second monitor, physical key/encoder messages are counted and classified; the normal app MIDI handler continues to run.
- The monitor ends on timeout, manual stop, or unmount and removes its timer/state cleanly.
- No MIDI message is sent by diagnostics.
- Node tests cover API capability states, port snapshots, MIDI message classification/counting, bounded samples, timeout/manual stop, and safe no-API behavior.
- CI runs the new test file and syntax-checks the modified JavaScript.
