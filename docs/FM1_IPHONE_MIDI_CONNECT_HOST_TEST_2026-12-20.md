# FM-1 Stock V16 — iPhone MIDI Connect Host Test (2026-12-20)

## Scope

Owner-reported and screenshot-supported test of the FM1UNE/M55 webplayer hosted inside the iPhone MIDI Connect app/browser environment. This is a shared FM-1 host-platform finding, not a transfer of M55-specific instrument code into FM1UNE.

The physical FM-1 remains on official stock V16. No firmware was flashed or changed.

## Confirmed observations

- MIDI I/O panel showed `devices: 2 IN / 2 OUT`.
- Physical FM-1 piano keys sent notes to the iPhone and the webplayer generated audio.
- Initially the panel showed **`MIDI OUT: UIT`**. With MIDI OUT disabled, the setup behaved as one-way.
- After the owner enabled MIDI OUT and routed it to the FM-1, the owner confirmed bidirectional operation:
  - Physical FM-1 keys triggered both the FM-1's internal sound and the iPhone webplayer sound.
  - Webplayer on-screen keys triggered both the webplayer sound and the FM-1 sound.
- The FM-1 MASTER knob controls the FM-1's internal audio path; the webplayer audio path is independent.
- Physical encoder/knob and preset/program mapping remains unresolved. No raw capture of those control messages was supplied.

## Interpretation and product implications

1. The MIDI Connect iPhone host path supports owner-confirmed bidirectional MIDI/audio triggering when both MIDI IN and MIDI OUT are enabled and correctly routed.
2. A connected MIDI input alone is not a bidirectional connection. IN and OUT must be independently enabled and assigned to the physical FM-1 endpoints.
3. This result applies to MIDI Connect's embedded browser/host environment. It does not prove ordinary iOS Safari or Chrome exposes Web MIDI directly.
4. This does not prove stock V16 emits encoder, button, MASTER, or preset-selector messages. Those still require raw event capture and mapping validation.
5. Manual MIDI Learn should remain an optional fallback, not the default requirement for every control.
6. Do not transfer M55-specific panel/StateSync protocol assignments into FM1UNE without its own protocol audit and profile gating.

## Recommended FM1UNE host behavior

- Represent MIDI IN and MIDI OUT as independent states.
- Show a clear warning when IN is connected but OUT is disabled: the connection is receive-only.
- Display the selected OUT endpoint and verify it is the intended physical FM-1 BLE/USB endpoint.
- Revalidate both directions after reconnect or port changes.
- Test inbound and outbound MIDI independently before claiming bidirectional operation.

## Acceptance status

| Capability | Status |
|---|---|
| Physical stock V16 keys → iPhone MIDI Connect | Owner-tested, working |
| iPhone webplayer audio from physical keys | Owner-tested, working |
| MIDI OUT disabled produced one-way behavior | Owner-observed |
| Enable MIDI OUT → bidirectional MIDI/audio triggering | Owner-tested, working |
| Independent FM-1 and webplayer audio paths | Owner-tested, working |
| Encoder/button/preset MIDI mapping | Not captured; unresolved |
| Full parameter synchronization/panel feedback | Not validated by this test |
| Ordinary iOS Safari/Chrome Web MIDI | Not tested |
| Firmware flash/recovery | Not tested; no flash authorized |
