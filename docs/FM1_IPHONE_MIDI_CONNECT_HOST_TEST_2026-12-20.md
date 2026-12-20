# FM-1 Stock V16 — iPhone MIDI Connect Host Test (2026-12-20)

## Scope

Owner-reported and screenshot-supported test of the FM1UNE/M55 webplayer hosted inside the iPhone MIDI Connect app/browser environment. This is a shared FM-1 host-platform finding, not a transfer of M55-specific instrument code into FM1UNE.

The physical FM-1 remains on official stock V16. No firmware was flashed or changed.

## Observations

- Owner installed MIDI Connect on the iPhone and opened the webplayer in its browser/host environment.
- The MIDI I/O panel reports `devices: 2 IN / 2 OUT`.
- The screenshot shows incoming Bluetooth log entries including `80 00 64` and `90 00 00`, displayed by the webplayer as note 0.
- Owner confirms physical FM-1 piano keys send notes to the iPhone and the webplayer generates audible sound on the iPhone.
- Owner reports the webplayer itself otherwise operates, but physical encoders/knobs and preset selection do not control it.
- Owner reports webplayer-side changes do not control or update the physical FM-1.
- The panel visibly says **`MIDI OUT: UIT`**, meaning MIDI output is disabled in this configuration.

## Interpretation

1. This is evidence that the physical FM-1 → BLE-MIDI → MIDI Connect iPhone host → webplayer note/audio path works for musical keys.
2. The screenshot is from MIDI Connect's own browser/host environment. It must not be used as proof that ordinary iOS Safari or Chrome exposes Web MIDI; treat the app's host/browser bridge as a separate platform adapter.
3. `devices: 2 IN / 2 OUT` means ports are enumerated, not that the correct FM-1 output is selected or enabled.
4. With MIDI OUT explicitly disabled, the current observation cannot establish that host-to-FM-1 MIDI is broken. Enable MIDI OUT and verify the selected output endpoint before testing return messages.
5. The byte pairs shown resemble MIDI Note Off and Note On with velocity zero, but the screenshot alone does not validate BLE-MIDI packet framing or the decoder. The UI labels the events as note 0; compare a raw capture against one known physical key.
6. No raw MIDI capture exists for encoders, buttons, MASTER, or preset selector. Their lack of visible effect remains unresolved; distinguish device non-transmission from host decoder/profile mapping with a raw event monitor.
7. Do not make manual MIDI Learn for every control the default product workflow. Keep it as an optional fallback only. Default mappings must be known, versioned, and enabled only for a matching firmware profile.

## Follow-up validation

- Enable MIDI OUT in the host panel.
- Select the actual `FM-1_BLE` output endpoint, not a virtual/loopback or unrelated port.
- Send only a harmless, documented MIDI test message; do not send undocumented SysEx or firmware commands.
- Capture raw input bytes while testing one encoder, MASTER, each relevant function button, and preset selector separately.
- Validate the iPhone MIDI Connect adapter separately from ordinary Safari/Chrome.
- Test MIDI IN and MIDI OUT independently, then verify actual bidirectional parameter feedback.

## Acceptance status

| Capability | Status |
|---|---|
| Physical stock V16 keys → iPhone MIDI Connect | Owner-tested, working |
| iPhone webplayer audio | Owner-tested, working |
| MIDI ports enumerated | Screenshot: 2 IN / 2 OUT |
| MIDI OUT enabled | No; UI shows UIT |
| Correct FM-1 MIDI OUT endpoint | Not confirmed |
| Encoder/button/preset MIDI traffic | Not captured |
| Host → FM-1 MIDI | Not demonstrated |
| Bidirectional control | Not demonstrated |
| Ordinary iOS Safari/Chrome Web MIDI | Not tested |
| Firmware flash/recovery | Not tested; no flash authorized |
