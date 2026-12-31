# Cross-project engineering constraints from Moog55 — FM Tune transfer

Date: 2026-12-20  
Source project: `d5vnphr62h-lang/moog55` (Moog55 / M55 Pocket)  
Destination project: `d5vnphr62h-lang/fm1une` (FM Tune / FM1UNE)

## Purpose and transfer rule

This document transfers **reusable hardware, transport, event-routing, real-time and validation constraints** discovered while developing/auditing Moog55. It does not transfer Moog55 instrument behavior, DSP modules, preset-bank decisions, CC assignments or firmware implementation into FM Tune.

The projects remain separate. Findings are copied only where they describe the same physical FM-1, common USB/BLE MIDI behavior, or general firmware engineering requirements. Every destination implementation must have its own protocol contract and tests.

## New owner-reported host test — 2026-12-20

The owner reports a working bidirectional setup with the physical FM-1 and the phone host:

- FM-1 physical keys send MIDI over Bluetooth to the host application; the phone produces the host/WebPlayer sound.
- The WebPlayer/host can also send note events back to the FM-1, where the FM-1's own sound engine responds.
- The FM-1 can also reproduce audio from the WebPlayer through the tested audio route. The FM-1's internal sound and the host/WebPlayer audio are distinct signal paths.
- The owner reduces the FM-1 MASTER to suppress its own internal sound when the desired output is the host/WebPlayer sound.

This is owner-reported functional evidence for the tested app/routing combination. It is not a raw MIDI capture, a measured latency test, proof of every button/encoder mapping, or proof of the same behavior in ordinary iOS Safari/Chrome or GarageBand.

**Audio and MIDI must remain separate in the architecture:** BLE-MIDI transports MIDI/control data, not the audio waveform. Any audio path to/from the phone must be documented and tested independently. Do not treat the FM-1 MASTER as a global gain for the phone/WebPlayer audio path.

## Transferable findings from Moog55 PR #106

Source: Moog55 PR #106, branch `feature/m55-midi-cc-input-2026-12-19`. The PR remains a draft and unmerged. Its host tests and build results are not physical FM-1 evidence.

### 1. Preserve source ownership end-to-end

MIDI events must retain at least:

- transport/source identity (USB, BLE-host, BLE-device, local, etc.);
- MIDI channel;
- message type and data;
- timestamp / arrival ordering;
- connection generation where available.

A Note Off or CC123 from one source must release only notes owned by that source (and channel where the protocol specifies channel scope). Interleaved USB/BLE events must not clear another source's held note.

**FM Tune action:** make source ownership a first-class field in the normalized event and held-note tables. Add cross-source Note Off and CC123 tests before enabling multiple transports concurrently.

### 2. Disconnect detection is not the same as physical detach

Moog55 PR #106 uses a 100 ms debounce for BLE link-state falling edges. A reconnect during the debounce cancels cleanup. Sustained BLE-host loss releases the corresponding BLE-host source IDs; sustained BLE-device loss releases its separate source IDs.

USB cleanup in that implementation is based on a new-link generation observed by the main loop. It releases USB-owned notes on a later reconnect/generation change; it does **not** prove immediate release at the instant of physical unplug. TRS detach cleanup is not established.

**FM Tune action:** represent disconnect state and cleanup policy explicitly per transport. Do not promise immediate USB-detach recovery until the actual platform layer exposes and tests it. Ensure reconnect cannot resurrect stale note ownership. Keep a watchdog/panic recovery path, but do not use it to conceal missing platform detach events.

### 3. Reserve real-time capacity for Note Off

Moog55 PR #106 reserves 16 entries in a 128-entry DSP event ring for Note Off. Non-critical Note On/CV/bend traffic cannot consume that reserve; a critical-region exhaustion path invokes the existing audio panic fallback.

This is a useful design pattern, not a measured FM-1 timing guarantee. Moog55 host C regression tests do not establish target CPU headroom, stack high-water, audio underrun behavior or worst-case interrupt timing.

**FM Tune action:** size queues from the actual FM Tune event rates and DSP workload. Give Note Off, All Notes Off and panic/recovery traffic priority over noncritical control updates. Add deterministic saturation tests and target-side measurements before claiming real-time safety.

### 4. Separate panel traffic from parameter input; never assume MIDI-thru

Moog55 PR #106 uses a project-specific custom mapping: incoming panel traffic is filtered on channel 15; mapped parameter CC40–54 is accepted only on channel 16; unknown or unrelated-channel CCs are ignored; incoming notes/CCs are not MIDI-thru'd by that firmware path.

These channel and CC assignments are **M55-specific**. They are not a stock V16 contract and must not be copied into FM Tune.

**FM Tune action:** keep FM Tune's own versioned/configurable mapping. The published FM Tune browser protocol v0 currently documents channel 1 and CC20–30. Before adding any new range, audit every active browser, firmware and RemoteFM1 mapping for collisions. In particular, do not transplant M55 channel-15 encoder or channel-16 parameter assignments. Ensure inbound state updates do not echo back to the originating output.

### 5. Bounded patch/state handoff

Moog55 coalesces parameter CC changes in the main loop and hands a patch snapshot through a bounded SPSC queue, rather than doing heavy patch work in the audio callback. This is a general real-time pattern.

**FM Tune action:** keep BLE parsing, event normalization, routing, UI/host state and DSP execution as separate stages. Do not allocate, persist flash, or perform unbounded patch work in the audio callback. Coalesce high-rate parameter changes where safe, but never coalesce away Note Off or ordered musical events.

### 6. Reconnect synchronization is a separate protocol feature

Moog55's audit explicitly records that FullState, generation IDs, stale-state rejection, RESYNC/reconnect reconciliation and partial 14-bit MASTER-pair invalidation were **not implemented** by PR #106. A template field or design note is not implementation evidence.

**FM Tune action:** its current browser MIDI protocol is not robust multi-device origin tracking; repeated identical CC values are deduplicated per controller, while rapid multi-source arbitration is not implemented. Define a protocol-level state revision/generation and explicit RESYNC only when both sides implement and test it. Treat partial paired values (for example 14-bit CC MSB/LSB) as source/session-scoped and discard incomplete pairs on disconnect or generation change.

## Stock V16 and host limitations to retain

The separate FM Tune hardware notes already establish that:

- Stock V16 BLE MIDI exposes the standard BLE-MIDI service and I/O characteristic; one physical Note On/Off pair was captured with nRF Connect.
- The owner has tested FM-1 key input through an Android BLE-MIDI bridge into Chrome/WebPlayer.
- The owner has also tested bidirectional note/audio triggering in the iPhone MIDI Connect host after enabling and routing MIDI OUT as well as MIDI IN.
- Encoder, function-button, MASTER and preset/program raw MIDI traffic has not been captured sufficiently to define a stock V16 mapping.
- BLE-MIDI does not carry audio. FM-1 internal audio, phone/WebPlayer audio and any microphone/audio-interface path must be tested separately.
- Ordinary iOS Safari/Chrome does not expose Web MIDI in the tested environment. MIDI Connect's embedded host/browser behavior must not be generalized to ordinary Safari/Chrome.
- USB descriptors, endpoints, VID/PID, MCU, bootloader, flash layout and safe firmware recovery remain unverified.

The new owner report above should be reconciled into the existing FM-1 host-test notes during their next documentation revision. Do not downgrade the evidence: the tested MIDI Connect route is bidirectional for note triggering, while ordinary browser Web MIDI remains unavailable/unproven.

## Non-transferable Moog55 findings

The following are deliberately excluded from FM Tune:

1. **Preset-bank decision:** Moog55 PR #105/#106 uses 16 persistent patches (12 factory + four user) plus a separate RAM-only INIT position. FM Tune keeps its own preset contract: 16 slots maximum, slots 1–13 protected and slots 14–16 available for expansion. Do not import M55's 17 selectable UI positions or four-user-patch layout.
2. **M55 instrument engine and DSP:** Moog 921/904A/911/902/984 modules, ladder-filter behavior, oscillator defaults, voice allocation, patch cables and M55-specific DSP acceptance remain in the Moog55 repository.
3. **M55 CC40–54/channel-15/channel-16 assignments:** these are not FM Tune protocol assignments.
4. **M55 target package/build identity and recovery assumptions:** a successful M55 target build or static package audit does not establish that the user's individual FM-1 can safely accept that package or that FM Tune has a compatible firmware target.
5. **Harbor/Felucca performance figures:** these describe a particular emulator session and are not measurements of FM Tune or physical FM-1 real-time performance.

## FM Tune implementation and verification backlog

Priority order:

1. **Event model:** explicit source, channel, timestamp, connection generation, note ownership and route/echo metadata.
2. **MIDI router:** no implicit MIDI-thru; source-aware Note Off/CC123; duplicate/echo policy; independent IN and OUT endpoint state.
3. **Transport adapters:** BLE-MIDI packet framing and timestamps verified against the MIDI Association specification; USB-MIDI remains a separate hardware validation item.
4. **Disconnect/reconnect:** BLE debounce and stale-note cleanup; explicit USB detach/reconnect limitations; source-scoped partial-pair invalidation.
5. **Real-time queue:** bounded queues with protected Note Off/panic capacity; control coalescing; no allocation/flash writes in audio callback.
6. **State synchronization:** versioned full-state snapshot, generation/revision, stale-state rejection and RESYNC; test loss/reorder/reconnect.
7. **Audio separation:** distinct MIDI-control and audio signal paths, independent gain/monitor/bypass ownership and no accidental feedback loop.
8. **Host acceptance:** test Android BLE bridge, iPhone MIDI Connect host, ordinary iOS Safari/Chrome capability, and GarageBand separately. A pass in one host does not imply a pass in another.

## Evidence and source references

- Moog55 PR #106 — source ownership, CC123 scope, BLE disconnect debounce, USB reconnect generation, Note Off queue reserve, M55-only CC input and host/target build boundaries.
- Moog55 PR #108 — documentation-only record of an earlier one-way stock-V16 observation; it explicitly warns not to infer that stock V16 lacks MIDI output and calls for isolated raw MIDI monitoring. This older observation must be read alongside the later owner-confirmed bidirectional MIDI Connect test.
- FM Tune PR #21 — shared BLE hardware observations and isolated Note On/Off capture.
- FM Tune PR #22 — iOS WebView MIDI port enumeration and explicit browser Web MIDI capability reporting; native CoreMIDI/WKWebView host remains separate work.
- FM Tune `docs/MIDI_PROTOCOL.md` — current browser protocol proposal v0; not a stock V16 or GarageBand contract.
- BLE-MIDI specification: https://midi.org/midi-over-bluetooth-low-energy-ble-midi
- Apple CoreMIDI Bluetooth MIDI documentation: https://developer.apple.com/documentation/coremidi/midi-bluetooth

## Status

Documentation-only transfer. No FM Tune source code, DSP, firmware, license, default branch or hardware state is changed by this note. Draft PR only; no merge or flash authorization.
