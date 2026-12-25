# MIDI control protocol (proposal v0)

This is the FM1UNE project-level mapping. It is not the stock M-VAVE FM-1 V16 mapping and does not claim compatibility with every DAW. Keep it versioned and configurable.

## Transport and channel
- USB-MIDI 1.0 is the preferred wired control path where supported.
- BLE-MIDI is optional; pairing, reconnect, packet timing and throughput require device testing.
- MIDI carries control and musical metadata, not microphone audio.
- The current browser prototype uses MIDI channel 1 only (status nibble 0). Channel selection is not implemented.
- iOS Safari and iOS Chrome must not be assumed to expose Web MIDI. The WebPlayer now defines a WKWebView/CoreMIDI bridge contract, but a native iOS host must still implement and validate it. See [iOS CoreMIDI bridge contract](IOS_COREMIDI_BRIDGE_CONTRACT.md).

## Current FM1UNE project CC map

The values below describe the current WebPlayer source at the inspected PR #28 snapshot. They are provisional FM1UNE assignments, not stock-firmware assignments.

| CC | Parameter | Range | Current WebPlayer behavior |
|---:|---|---:|---|
| 20 | Key/root | 0–11 | Inbound and outbound |
| 21 | Scale preset | 0–2 | Inbound and outbound; Major, Minor, Chromatic |
| 22 | Retune | 0–127 | Inbound and outbound |
| 23 | Flex | 0–127 | Inbound and outbound |
| 24 | Humanize | 0–127 | Inbound and outbound |
| 25 | Vibrato depth | 0–127 | Inbound and outbound |
| 26 | Unassigned | — | No implementation |
| 27 | Input gain | 0–127 | Inbound and outbound |
| 28 | Output level | 0–127 | Inbound and outbound |
| 29 | Bypass | 0–1 | Inbound and outbound |
| 30 | EQ high-pass | 0–127 | Inbound and outbound |
| 31 | EQ low-mid | 0–127 | Inbound and outbound |
| 32 | EQ presence | 0–127 | Inbound and outbound |
| 33 | EQ air | 0–127 | Inbound and outbound |
| 34 | Sequence BPM | 0–127 | Inbound and outbound |
| 35 | Sequence swing | 0–127 | Inbound and outbound |
| 36 | Sequence length | 0–127 | Inbound and outbound |
| 37 | Sequence loop | 0–127 | Inbound and outbound |

**Collision correction:** CC30 is already assigned to FM1UNE EQ high-pass, not preset selection. CC26 is currently unassigned. CC7 is not part of this FM1UNE project map.

The 27-key on-screen keyboard sends Note On on pointer-down and matching Note Off on pointer-up/cancel. All 27 keys remain musical note inputs; do not repurpose keys as mode buttons or context controls.

## Router and ownership contract

- Input note ownership is keyed by source-port identity, channel and note. A Note Off from one physical input cannot release another input's same note.
- Duplicate Note On from the same source does not create duplicate logical ownership.
- Disconnect synthesizes Note Off for all notes held by that source. Focus loss and page hiding release all source-owned notes without disconnecting the ports.
- CC120–127 are excluded from learning and continuous-control mapping. CC120 and CC123 release held notes for the originating source.
- Outbound echo suppression is exact-byte and limited to a paired input/output `groupId` within 120 ms. The router does not suppress matching messages from unrelated devices.
- The native iOS bridge and Web MIDI feed the same normalized router.

## Current implementation boundaries

- Web MIDI is used when `navigator.requestMIDIAccess` is available.
- On a WKWebView host that injects `window.webkit.messageHandlers.fm1Midi`, the WebPlayer uses the version-1 native bridge contract. This is a JavaScript adapter only; the native CoreMIDI host remains to be implemented and device-tested.
- The preferred input is the first port whose name identifies FM-1/M-VAVE, otherwise the first available input. A user-selectable port chooser is not yet implemented.
- The first available output is selected automatically.
- Incoming supported CCs update UI/DSP state without calling the outbound CC sender, avoiding the simple receive-to-send echo path.
- The router adds source-aware note ownership, disconnect cleanup and paired-port exact-byte echo suppression.
- No cross-platform state snapshot/resync handshake, configurable channel, SysEx support or full DAW arbitration policy is claimed.
- The iOS CoreMIDI bridge contract is software-testable, but there is no native Xcode target in this repository snapshot. Do not mark iOS MIDI hardware support as complete until a native host is built and tested.

## Origin-aware synchronization design

Future bidirectional routing should attach metadata to every normalized event:
- origin: UI, FM1_HARDWARE, DAW, MIDI_INPUT, or INTERNAL;
- sourcePortId: stable input/output identity where exposed;
- channel, messageType, parameterId, value, and monotonic receive timestamp;
- ownershipKey: source port + channel + note for musical note events;
- pairedGroupId: only when native/browser endpoint metadata establishes a real input/output pair.

The routing layer must not infer device pairing from similar names or suppress arbitrary equal messages across unrelated ports.
