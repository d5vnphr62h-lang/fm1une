# FM-1 BLE Hardware Findings — 2026-12-20

## Status and scope

This note records observations supplied by the hardware tester while connecting an M-VAVE FM-1 to a Nubia Z2462N running Android 16 (MyOS 16.0.9, build family EEA_P720F11). It is a hardware-discovery record, not proof of the FM-1's MCU, firmware source, USB descriptors, or bootloader.

The physical unit was confirmed by the owner to remain on official stock firmware V16. No firmware was written, no bootloader mode was entered, and no flash operation was attempted.

## Confirmed BLE/GATT observations

- The FM-1 advertises as `FM-1_BLE` and can be bonded and connected to the Nubia over Bluetooth LE.
- Discovered services include Generic Access (`0x1800`), an unidentified service (`0xAE40`), and the standard Bluetooth MIDI service (`03b80e5a-ede8-4b33-a751-6ce34ec4c700`).
- The MIDI characteristic is `7772e5db-3868-4112-a1a9-f2669d106bf3`; nRF Connect showed NOTIFY, READ, WRITE and WRITE WITHOUT RESPONSE.
- The Client Characteristic Configuration descriptor is `0x2902`. Its value was initially `00-00` (notifications disabled); writing `01-00` enabled notifications.
- With notifications enabled, nRF Connect displayed changing notification payloads while the tester pressed and released physical piano keys.
- The Nubia acted as BLE central/client and the FM-1 as GATT peripheral/server in this observed connection.

## Isolated single-key Note On/Off capture

A follow-up nRF Connect screenshot isolated one physical key press, a sustained hold, and release. The two relevant notification records were:

| Android receiver-log time | Notification value | MIDI event |
|---|---|---|
| 14:46:43.012 | `82-DC-90-41-5A` | Note On, channel 1, note 65 (`0x41`), velocity 90 (`0x5A`) |
| 14:46:45.891 | `99-92-80-41-64` | Note Off, channel 1, note 65 (`0x41`), release velocity 100 (`0x64`) |

The MIDI status bytes `0x90` and `0x80` identify Note On and Note Off on channel 1. Both records refer to the same note number. The Android receiver-log timestamps are 2.879 seconds apart, consistent with the tester's report of holding the key for roughly two seconds. This is a receiver-log interval, not a calibrated measurement of physical key-down duration or BLE transport latency.

The leading bytes belong to BLE-MIDI packet framing/timestamp data. Their timestamp semantics have not yet been independently verified with a reference BLE-MIDI parser. The status, note number, and velocity bytes are directly visible in the capture. The evidence supports one correctly paired outgoing Note On/Off event sequence; it does not yet prove overlapping-note handling or all BLE-MIDI framing edge cases.

## Cross-host physical MIDI observations

Separate owner-reported physical tests are documented in:
- `docs/FM1_STOCK_V16_ANDROID_BLE_MIDI_TEST_2026-12-20.md`
- `docs/FM1_IPHONE_MIDI_CONNECT_HOST_TEST_2026-12-20.md`
- `docs/FM1_BIDIRECTIONAL_MIDI_HOST_REQUIREMENTS.md`

Summary:
- On Nubia Android 16, stock V16 physical keys were exposed through an Android BLE-MIDI bridge to Chrome Web MIDI. Physical keys drove WebPlayer note input/audio; the FM-1's own sound remained a separate audio path. Encoders/knobs and preset selection did not change WebPlayer state in that test, but no raw control-event capture was made, so their transmission/mapping remains unresolved.
- On iPhone, the owner reported bidirectional note/audio triggering through the MIDI Connect app's embedded host/browser after independently enabling and routing MIDI IN and MIDI OUT. This does not establish Web MIDI availability in ordinary iOS Safari or Chrome.
- Successful note exchange does not establish stock V16 encoder, button, MASTER, or preset-selector MIDI mappings.

## Audio-path boundaries

- BLE MIDI carries MIDI/control data, not the FM-1 audio signal.
- The FM-1 has a built-in speaker and 3.5 mm headphone output. Its internal audio and WebPlayer/phone audio were observed as independent paths in the Android and iPhone host tests.
- The silver USB-C audio/charging splitter is not a validated stereo line-input or MIDI interface and must not be treated as an FM-1 audio capture path.
- The ZealSound wireless lapel microphone system can acoustically capture the speaker via its microphone transmitter/USB-C receiver; this is microphone capture, not direct line-level audio.

## Moog55/FM1UNE implementation boundary

These are shared physical FM-1 transport observations. FM1UNE may use them for its own BLE-MIDI adapter and acceptance tests. Do not copy Moog55-specific panel/StateSync assignments or instrument-engine behavior into FM1UNE. Keep stock V16 as the default profile; custom RemoteFM1 mappings require explicit profile selection and independent protocol validation.

For the transport layer, preserve source identity, timestamp, MIDI channel, message type, and note ownership. Keep BLE packet parsing separate from the event router and DSP/audio engine.

## Remaining validation

1. Verify BLE-MIDI timestamp/framing semantics with a reference parser.
2. Test overlapping/simultaneous notes, rapid repetitions, disconnect/reconnect, and All Notes Off.
3. Capture raw traffic while moving each encoder, MASTER, function button, and preset selector one at a time; distinguish device non-transmission from host decoder/mapping issues.
4. Test host-to-FM-1 BLE writes independently before claiming general bidirectional panel/control support.
5. Test USB-MIDI separately when a suitable cable and host are available. BLE evidence does not identify USB descriptors, VID/PID, USB endpoints, MCU, bootloader, flash layout, or update/recovery method.
6. Do not attempt firmware flashing until hardware revision, vendor update mechanism, image format, and recovery procedure are established.

## Evidence classification

| Finding | Status |
|---|---|
| BLE advertising, bonding, GATT discovery | Observed |
| Standard BLE MIDI service/characteristic UUIDs | Observed |
| Notifications enabled and changing during key presses | Observed |
| One matching Note On/Off pair, same channel/note | Captured and decoded |
| Receiver-log interval for isolated key event | 2.879 s; not calibrated key-duration/latency |
| BLE-MIDI timestamp/framing semantics | Needs reference-parser verification |
| Android stock-V16 BLE-MIDI key input to Chrome WebPlayer | Owner-tested, working |
| iPhone MIDI Connect IN/OUT note round-trip | Owner-tested, working in that host app |
| Stock-V16 encoder/button/preset mapping | Not captured; unresolved |
| Overlapping-note behavior | Pending |
| General BLE host-to-device panel control | Not established by these tests |
| Negotiated BLE PHY and measured latency | Unknown |
| USB identity and firmware update/recovery path | Unknown |

No firmware flash or recovery test is claimed or authorized by this record.
