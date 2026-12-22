# FM1UNE physical multi-device MIDI validation plan

**Scope:** FM Tune / FM1UNE only. This plan validates the browser MIDI input lifecycle and source-aware note ownership from PR #30. It does not validate or redefine stock FM-1 V16 mappings.

**Current software baseline**
- PR: https://github.com/d5vnphr62h-lang/fm1une/pull/30
- Branch: `feat/midi-source-note-ownership-2026-12-22`
- Head under test: `bf9774751b317edad6f359a9ba73071fc90f7a41`
- CI push run #648: https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51028436541
- CI pull-request run #649: https://github.com/d5vnphr62h-lang/fm1une/actions/runs/51028449251
- Both runs passed. These are software CI results, not physical-device results.

## 1. Test boundary and setup

Run on a host/browser that actually exposes Web MIDI and can enumerate both transports simultaneously. Android Chromium is a candidate for USB-C + BLE testing, subject to browser permission and OS MIDI-stack support. Do not assume iOS Safari or iOS Chrome exposes Web MIDI; use an explicitly verified native/companion bridge if that is the test path.

Required devices:
- FM-1 connected by USB-C as one MIDI input, if the firmware/USB mode exposes it as a MIDI port.
- A separate BLE-MIDI controller connected at the same time.
- Optional second USB MIDI controller to distinguish transport from device identity.
- A MIDI monitor/logger capable of recording timestamp, source port ID/name, channel, message type, note, velocity, and disconnect/reconnect events.

Record before testing:
- FM1UNE commit SHA and deployed test artifact identity.
- Phone/tablet model, OS build, browser name/version.
- USB adapter/hub and power arrangement.
- BLE device model and firmware.
- Exact MIDI input and output port names/IDs as enumerated.
- Whether the FM-1 itself generates local audio independently of WebPlayer monitoring.

Do not flash firmware for this test. Do not change stock firmware mappings. Keep the 27 FM-1 physical keys as musical Note On/Off inputs.

## 2. Required scenarios

| ID | Scenario | Procedure | Expected result |
|---|---|---|---|
| M01 | Dual-port enumeration | Connect USB MIDI and BLE MIDI; refresh MIDI access and enumerate inputs repeatedly. | Both connected inputs appear once; neither is silently replaced by the other. |
| M02 | Same note held by both | USB sends Note On ch 1, note 60; BLE sends Note On ch 1, note 60. | Two independent ownership records exist. |
| M03 | One source sends Note Off | With both holds active, send Note Off for note 60 from USB only. | USB ownership releases; BLE ownership remains active. |
| M04 | Disconnect one source | Hold note 62 on both sources, then disconnect USB only. | USB-owned note releases; BLE-owned note remains held. No Note Off is sent back to the disconnected source. |
| M05 | Disconnect BLE | Repeat M04 with BLE disconnected first. | Only BLE-owned notes release; USB ownership remains. |
| M06 | Reconnect same device | Reconnect the removed device and inspect port enumeration and event delivery. | A fresh port object is attached; stale handlers are not retained; new Note On/Off works. |
| M07 | Reconnect with changed port identity | If the OS/browser exposes a changed port ID after reconnect, repeat M02–M04. | Old ownership is cleaned up; new events are attributed to the newly enumerated source; no stuck notes. |
| M08 | Velocity-zero Note On | Send Note On with velocity 0 from one source while the other source holds the same note. | It behaves as Note Off only for the sending source. |
| M09 | Channel isolation | Send the same note on a non-selected MIDI channel. | It is ignored under the current channel-1-only implementation. |
| M10 | Rapid overlap and disconnect | Repeat same-note holds/releases while one source disconnects and reconnects. | No stuck notes, cross-source release, duplicate handler delivery, or stale source ownership. |
| M11 | Enumeration fallback | Exercise the actual browser/WebView port map and record which enumeration shape is exposed. | Inputs are enumerated through supported forEach/next()/property fallback without throwing. |
| M12 | Output-port behavior | With multiple outputs present, observe the selected output and send a controlled UI-originated test event. | Current behavior selects the first available output. Record that limitation; do not treat it as user-selectable routing. |

For every scenario, repeat at least 10 times. Run the full sequence once after a cold page load and once after backgrounding/foregrounding the browser.

## 3. Safety and routing checks

- Confirm inbound MIDI Note On/Off is not echoed back to the source input.
- Confirm an input disconnect does not trigger a Note Off to that disconnected input.
- Confirm no other source loses a held note when one source disconnects.
- Confirm the 27 on-screen keys still emit their own matching Note On/Off events.
- Keep audio monitoring disabled during initial MIDI-only tests. Enable it only for a separately identified audio-routing check.
- If the FM-1 produces local sound and WebPlayer sound simultaneously, log this as an audio-routing/firmware observation; do not classify it as a MIDI note-ownership failure without tracing the audio paths.

## 4. Evidence to capture

For each run, save:
1. A timestamped port enumeration snapshot before and after each connect/disconnect.
2. Raw MIDI event log with source port identity.
3. FM1UNE diagnostic output and browser console warnings/errors.
4. A short screen recording showing the device connection state and the tested note sequence.
5. Result per scenario: PASS, FAIL, BLOCKED, or NOT RUN.
6. For failures: exact reproduction steps, expected vs actual behavior, and whether the failure repeats.

Do not include personal identifiers or unrelated device data in uploaded logs.

## 5. Acceptance criteria

Physical multi-device validation passes only when:
- Both USB and BLE inputs remain simultaneously enumerable for the full test session.
- Same-note holds are independently owned by source.
- Note Off and disconnect cleanup affect only the owning source.
- Reconnect restores input handling without stale listeners or stuck notes.
- No inbound event is spuriously echoed to the source.
- No regression is observed in the 27-key musical input contract.

A blocked Web MIDI API, missing OS transport support, or inability to expose two devices simultaneously is **BLOCKED**, not PASS. Record the exact platform limitation and continue on a supported host rather than weakening the acceptance criteria.

## 6. Separate follow-up: output-port selection

PR #30 does not implement a user-facing MIDI output selector; the current code automatically chooses the first available output. Treat explicit output selection, output reconnect policy, and destination-aware echo suppression as a separate follow-up. Do not silently expand PR #30's scope during physical testing.

## 7. Governance

- PR #30 remains Draft and unmerged.
- No firmware flash, deployment, stock firmware mapping changes, or license changes.
- Keep this plan and all results inside FM Tune / FM1UNE. Do not copy changes into Moog55 or Roland S-760.
