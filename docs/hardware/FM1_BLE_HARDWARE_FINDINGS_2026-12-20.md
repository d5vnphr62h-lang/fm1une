# FM-1 BLE Hardware Findings — 2026-12-20

## Status and scope

This note records observations supplied by the hardware tester while connecting an M-VAVE FM-1 to a Nubia Z2462N running Android 16 (MyOS 16.0.9, build family EEA_P720F11). It is a hardware-discovery record, not proof of the FM-1's MCU, firmware source, USB descriptors, or bootloader.

No firmware was written, no bootloader mode was entered, and no flash operation was attempted.

## Confirmed observations

- The FM-1 advertises as `FM-1_BLE` and can be bonded and connected to the Nubia over Bluetooth LE.
- The phone's BLE tool exposes the FM-1 in both client and server views.
- Discovered services include:
  - Generic Access: `0x1800`.
  - An unknown service: `0xAE40`.
  - The Bluetooth MIDI service: `03b80e5a-ede8-4b33-a751-6ce34ec4c700`.
- Within the MIDI service, the discovered characteristic is:
  - `7772e5db-3868-4112-a1a9-f2669d106bf3`
  - Properties shown by the app: NOTIFY, READ, WRITE, WRITE WITHOUT RESPONSE.
  - Client Characteristic Configuration descriptor: `0x2902`; notifications were enabled.
- The tester pressed and released piano keys. One note was held for at least approximately two seconds, followed by several additional key presses. The app displayed successive notifications with changing byte values. This establishes that the FM-1 is sending changing BLE characteristic notifications during the key test; it does not yet establish the exact MIDI decoding or note-event timing.

## Interpretation

The service and characteristic UUIDs match the standardized BLE MIDI GATT service/characteristic identifiers. The observed notification path is therefore strong evidence that the FM-1 exposes BLE MIDI, rather than merely a generic proprietary BLE control channel.

The observed notification byte strings must be decoded as BLE MIDI packets before mapping them to MIDI Note On/Off, velocity, channel, timestamps, or controller events. Do not infer note semantics from individual byte values alone. Capture a complete, timestamped trace containing a known single-key press, a sustained hold, release, and a second key.

The Nubia is acting as the BLE central/client in this test, while the FM-1 exposes the GATT server/peripheral. This is compatible with a wireless phone-to-FM-1 MIDI control path. BLE 2M PHY capability on the phone does not by itself prove that this connection negotiated 2M PHY or guarantee a particular end-to-end latency.

## Audio-path inventory supplied by tester

- FM-1 has a built-in speaker and a 3.5 mm headphone output.
- The silver USB-C audio/charging splitter is an audio-output accessory; it is not a validated stereo line-input or MIDI interface. Do not use it as an FM-1 audio capture path.
- The ZealSound wireless lapel microphone system can provide an acoustic bridge: place its transmitter near the FM-1 speaker and connect its USB-C receiver to the Nubia. This records sound through a microphone, not a direct electrical line-level feed. Disable aggressive noise gating where possible and avoid input clipping.
- BLE MIDI carries MIDI/control data, not the FM-1 audio signal.

## Project implementation implications

1. Treat BLE MIDI as a supported connection candidate and build a packet-capture/decode test before implementing note mapping.
2. Keep transport parsing separate from the event router. Preserve source identity, timestamp, MIDI channel, message type, and note ownership.
3. Test Note On/Off pairing, sustained notes, overlapping notes, disconnect/reconnect, and panic/All Notes Off behaviour.
4. Keep USB discovery separate. The BLE evidence does not identify the USB device class, VID/PID, MCU, USB-MIDI endpoints, or firmware-update protocol.
5. Do not attempt firmware flashing until the exact hardware revision, vendor update mechanism, image format, and recovery procedure are established.

## Next evidence required

- Export or photograph the complete notification log with timestamps.
- Repeat with exactly one key: press, hold for 2–3 seconds, release; then repeat with a second key.
- Capture the raw notification bytes without truncation and identify whether the app displays each notification as one packet or a fragment.
- Separately inspect USB descriptors when a suitable USB-C/OTG connection is available.

## Evidence classification

| Finding | Status |
|---|---|
| FM-1 BLE advertising, bonding, and connection | Observed |
| BLE MIDI service and characteristic UUIDs | Observed |
| Notifications enabled and changing during key presses | Observed |
| Exact Note On/Off decoding and timing | Not yet verified |
| Negotiated BLE PHY and measured latency | Not yet verified |
| USB descriptors, MCU, bootloader, flash layout | Unknown |
| Safe firmware update/recovery method | Unknown |
