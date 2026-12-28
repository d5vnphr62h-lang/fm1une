# FM1UNE CPU0 input producer and event-queue platform audit — 2026-12-28

Status: SOURCE-INSPECTED PLATFORM AUDIT / DESIGN INPUT. Not hardware validation, not a concurrency certification, and not implementation authorization.

## 1. Scope and exact source baseline

This audit narrows the CPU0 control-handoff proposal to the actual input and MIDI primitives visible in the pinned FM-1 platform/BSP source.

- FM1UNE docs branch parent: `374c42fc98a4e3fdfeda1a3b72b7c08f50907adf`
- fm1-base: `tidelands/fm1-base@ef33f45cd9ed0b999e897378cb549922cf6f0176`
- felucca-bsp: `hugelton/felucca-bsp@5e54988edf17cb2c189de1c1abbfcbbc92541824`

Exact source identities:
- fm1-base `include/plat.h`: `ecb572674df5611e60394f05931ffe12bc7fe7db`
- fm1-base `device/main_fm1.c`: `aa44ab6ab649cc2edbff05ac2e4c784928f9916b`
- fm1-base `device/plat_fm1.c`: `8a1da27fd740ee305690dcb4e716d6e792760be0`
- fm1-base `lib/touch.h`: `5ef3532bbb4ed9a67b836532047d04475c42b76a`
- fm1-base `lib/touch.c`: `964333a9b633c076d8902f4bd894f2a48f3d4c19`
- fm1-base `lib/sense.c`: `311d19e8239eaba9a6f8e70eacccf90a1f7e644c`
- fm1-base `device/unity.c`: `8498bfc4e2e579e646e2c3396b5751df9db1de03`\n- fm1-base `device/radio.c`: `7c883a7588bb2921da8241cbbc73c0ca11b21781`\n- felucca-bsp `boards/fm1/fm1_input.h`: `8e85f39e7cb52d1fe9d9b74d4daee7ae412fbf8d`\n- felucca-bsp `chip/usb.c`: `25ddc18761f143848af31d7531d394b024d7e31c`

These are source facts for the pinned revision. They do not prove that the current FM1UNE candidate enables every feature flag or that the user's physical unit runs this exact platform build.

## 2. Input execution contexts

The platform's normal app control loop runs on CPU0 outside the audio callback:
- `app_frame()` is called at most about 60 frames/s.
- `app_input_only()` is called on intervening main-loop passes.
- The main loop is not a fixed-rate RTOS task; other platform work can affect when it is serviced.

The platform timer ISR is a different execution context:
- TIMER5 runs at 10 kHz.
- `APP_TICK_FAST` invokes `app_tick_fast()` from TIMER5 at 10 kHz.
- `APP_TICK` invokes `app_tick()` from TIMER5 at its configured divider (the source comment describes the normal app tick as 1 kHz).
- These timer callbacks can run nested in the audio render. They are not main-loop callbacks and must not mutate the live DSP runtime or execute unbounded control processing.

The normal audio path remains:
`ALNK0 IRQ -> fm1_alnk0_irq() -> render_block() -> app_render()`.

Design consequence:
- physical input polling and ordinary MIDI decoding belong in the main-loop control dispatcher;
- app_tick/app_tick_fast may only perform separately specified, bounded timing work;
- neither timer callback should become a second owner of `Fm1FirmwareRuntime`;
- any event publication from a timer callback needs its own proven ISR-safe contract and is not covered by the ordinary main-loop snapshot proposal.

## 3. Physical keys: event and state paths differ

The platform defines exactly 27 keys in `plat.h`: 16 white and 11 black.

### 3.1 Twenty analog-sensed keys

With `APP_TOUCH`, the touch layer can expose individual `TOUCH_PRESS` and `TOUCH_RELEASE` events through `touch_take()`. The header explicitly identifies `touch_take()` as a main-loop event API. `touch_poll()` is the alternative state API: it drains those events into an internal held-key bitmap and velocity table.

The underlying sensor scan runs in the input interrupt. `sense_sample()` records key edges and `sense_take()` reads them from the main loop. The event queue has:
- `SN_NEV = 16` slots;
- producer `sn_push()` drops a new event whenever `sn_ev_w - sn_ev_r` is already 16;
- the inspected `sn_push()` contains no overflow counter, sticky overflow flag, or resynchronization marker.

This is a material source-level limitation: the platform's 20-key event queue is bounded and its full condition silently drops a press or release. A dropped release can leave an application-level note held unless the application independently reconciles held state or performs a safe source reset. No guarantee that the current FM1UNE probe detects this condition exists.

The documented event mode also permits a key bounce to appear as a retriggered press without an intervening release. A consumer must define how that retrigger affects note ownership; it must not assume a perfectly alternating edge stream.

### 3.2 Seven top-row digital keys and the internal press-edge latch

The top seven keys have no analog converter. They are exposed through `plat_keys()` as a held-state bitmask. The pinned BSP's `boards/fm1/fm1_input.h` also maintains an internal `fm1_in.notes_pressed` bitmask and provides the IRQ-safe helper `fm1_input_note_edges()`, which returns and clears press-edge bits.

Important scope qualification:
- `fm1_input_note_edges()` is a `static` BSP helper, not a public function declared in `plat.h`.
- fm1-base's pinned `device/unity.c` includes `fm1_input.h` before the application source is included in the unity translation unit. This makes the helper visible to the app source in that specific amalgamated build, but it is an internal, source-coupled dependency rather than a stable public app API.
- the latch records press bits only, not an ordered stream of press and release records;
- it is a bitmask, so repeated presses of the same key between reads coalesce into one bit;
- release state still has to be derived from the current `plat_keys()` held-state bitmap and the application's prior held-state model.

This internal latch can potentially preserve evidence of a short press that begins and ends between main-loop reads: a press bit may be set while the current held-state bit has already returned to zero. A future adapter could then synthesize a bounded short Note On/Off pair. This is not yet a verified application contract and cannot preserve multiple same-key retriggers between reads.

The 27-key interface therefore has three distinct input mechanisms:
- 20 analog keys: ordered edge events via `touch_take()`, backed by a 16-entry queue that silently drops when full;
- all 27 note keys: internal press-edge bitmask via `fm1_input_note_edges()`, but this is not a public `plat.h` API and coalesces repeated same-key presses;
- all 27 note keys: current held-state bitmap via `plat_keys()`.

The top-row velocity probe remains a separate velocity measurement, not an ordered edge queue.

### 3.3 Consequence for FM1UNE

Do not use `touch_poll()` as the sole musical input path if exact edge/velocity ownership is required: it consumes the 20 analog-key events internally and exposes only the resulting state to the app.

Candidate paths requiring explicit design review:
- consume `touch_take()` directly for the 20 analog keys, retaining velocity and press/release order;
- evaluate whether the internal `fm1_input_note_edges()` helper can be accepted as a pinned, source-coupled dependency or whether fm1-base should expose a supported public wrapper;
- reconcile the press-edge bitmask with `plat_keys()` to detect a single press that ended between reads;
- define how repeated same-key presses coalesced by the bitmask are handled;
- define overflow recovery for the 20-key event queue.

Before implementation, determine:
- whether using the static BSP helper from app source is permitted by the exact build/link layout and project governance;
- whether a supported public API can expose note press edges and release state without taking ownership away from the platform;
- whether the 20-key sensor queue can be instrumented or safely recovered after overflow;
- how a dropped edge is detected or reconciled;
- the maximum main-loop service gap and worst-case number of queued events during that gap.

No change to the platform's sensor queue or public API is authorized by this audit.

## 4. Buttons and encoders

The pinned `plat.h` / `plat_fm1.c` contracts show:
- `plat_buttons()` returns current held-state bits;
- `plat_keys()` returns current held-state bits;
- `plat_enc(role)` returns detents accumulated since its last call and consumes/clears the remote detent accumulator for that role.

Consequences:
- buttons are state snapshots, not ordered press/release event records;
- a short button press between polls may be missed unless another platform latch is proven;
- each encoder role must have one logical reader. Calling `plat_enc(role)` from both UI code and a second adapter would split/consume the detents unpredictably;
- collect each role's delta once in the main-loop input adapter, then distribute the normalized result internally;
- preserve relative detents as accumulated deltas with saturation; do not treat them as absolute latest-value state.

The platform's encoder result is already a signed detent delta, with positive values clockwise. This is a source contract, not a completed FM1UNE mapping of physical encoders to feature parameters.

## 5. MIDI ingress topology and consumer context

### 5.1 Public API

`plat_midi_in(pkt, port)` is a pull API: the app calls it to consume one queued event. It returns:
- packet;
- port: USB, BLE or TRS;
- `plat_midi_in_from()`: route identity for the last message (USB, BLE host/device or zero for TRS);
- `plat_midi_in_t24()`: timestamp in the platform's clock, with semantics dependent on enabled stamp features.

The API does not invoke an application receive callback. The application must poll it from a chosen context. For FM1UNE, the main-loop dispatcher is the preferred initial consumer; polling it from app_render or timer callbacks would create additional ownership and timing complexity.

### 5.2 USB and TRS producers

The pinned BSP defines a 64-packet shared input ring (`MQ=64`) for USB-MIDI and TRS. USB and TRS share the ring:
- USB endpoint traffic is serviced by TIMER5/USB polling;
- the TRS parser writes to the same ring from the timer/poll path;
- USB endpoint backpressure reserves room for a maximum 16-event packet plus 8 slots for TRS;
- TRS cannot be backpressured in the same way.

When the ring is full, `midi_enqueue()` sets `midi_in_overflow` and rejects the packet. In the inspected `chip/usb.c` translation unit, the flag is declared static, set on full, and checked by `midi_enqueue()`; no clear/read path was found in that source file. Treat this as a source-level recovery question requiring confirmation against the exact built platform, not as a tested runtime behaviour. Do not assume the FM1UNE application receives a clean overflow event or can reset this internal latch through the public API.

The USB endpoint's packet-level backpressure protects normal USB bursts from filling the ring in the documented device path, but it does not eliminate the shared-ring/TRS overflow case or prove that the application drains quickly enough.

### 5.3 BLE producer, queue and source identity

The pinned `device/radio.c` source explicitly states that Bluetooth MIDI handling in this layer runs in the main loop. Stack receive functions `ble_midi_receive()` / `ble_midi_receive_at()` are called from `ble_poll`; they enqueue into a separate 64-packet (`BQ=64`) BLE input ring. The public `plat_midi_in()` call later drains that ring.

The normal note/CC path accepts a packet only while `bi_w - bi_r < BQ`. When the ring is full, the receive function simply does not enqueue the packet. No explicit overflow flag or dropped-packet counter was found in the inspected receive functions. The BLE transport clock/start/continue/stop path has a separate 32-entry due-time queue; its full condition also does not enqueue the new transport event. Do not treat either ring as lossless under arbitrary main-loop stalls.

The API reports `PORT_BLE`; `plat_midi_in_from()` distinguishes the computer/host link from a connected BLE device link where supported. Preserve both port and link identity for note ownership. Do not key note ownership only by `PORT_BLE` if BLE central mode permits both links.

Unlike the USB/TRS producer paths, the BLE receive-to-ring function is called from the radio stack's `ble_poll` in the main-loop execution context in this pinned source. It is not evidence that an application callback runs in a radio ISR. The radio stack itself uses interrupts internally, but the application-facing MIDI enqueue functions shown here run from the poll.

### 5.4 Disconnect and resynchronization

The USB-host API documents one-shot loss notification so the app can release notes owned by that USB-host device. This is a useful precedent, but it is conditional on USB-host mode and is not proof of a universal USB-device/BLE disconnect event API.

FM1UNE must define source-specific disconnect handling and note release for each enabled transport. A connection generation should invalidate stale commands after reconnect. The exact generation source for USB device, USB host and BLE must be confirmed independently.

## 6. Outbound MIDI is not an inbound command queue

The platform documents:
- `plat_midi_send()` for queued outbound messages;
- `plat_midi_rt()` for immediate real-time USB-MIDI events from `app_tick_fast()`, with an 8-packet waiting ring and an explicit drop return when full.

The real-time outbound path is not a generic input event queue. Do not use `plat_midi_rt()` as a way to move inbound commands into the DSP owner or as a substitute for note ownership and release tracking.

Outbound queue saturation also requires the app to retain responsibility for unsent Note Off events; the BSP's own comments explicitly call this out. Any FM1UNE MIDI output adapter must track notes it owes and reserve capacity/retry policy for releases.

## 7. Revised candidate ownership topology

Based on the inspected source, the preferred logical topology is:

1. **Hardware scan / transport internals** produce platform-owned key and MIDI events in their own bounded rings.
2. **CPU0 main-loop input dispatcher** is the sole consumer of `touch_take()`, `plat_midi_in()`, button states and encoder detents. It assigns source identity/generation and normalizes events.
3. **CPU0 main-loop control model** validates values, accumulates relative encoder motion, updates the latest-value parameter snapshot and stages ordered commands.
4. **Short publication step** hands immutable parameter state and bounded ordered commands to the audio callback using a separately proven CPU0 publication mechanism.
5. **app_render()** copies the parameter snapshot and consumes a fixed, measured command budget at the block boundary. It alone mutates the runtime and detector workspace.
6. **Telemetry publication** returns a compact immutable view to the main loop; UI never reads live DSP state.

This model still has an unresolved hardware event loss issue:
- the 20-key analog queue silently drops when its 16 entries are full;
- the seven top-row keys expose state rather than a proven edge queue;
- button input is held-state polling;
- MIDI ring overflow/recovery requires platform-level confirmation.

Do not claim lossless 27-key operation until these conditions have a measured and tested resolution.

## 8. Required next evidence

Before an implementation design is authorized:
1. Inspect the exact platform build's `APP_TOUCH`, `APP_KEY_SENSE`, `FM1B_MIDI_STAMP`, USB-MIDI, TRS, BLE and BLE-central feature flags.
2. Trace the seven digital top-row keys from hardware scan to `plat_keys()`; establish whether short transitions are latched anywhere.
3. Determine whether the sensor event queue's 16-entry overflow can be observed or recovered without modifying protected platform code.
4. Confirm the MIDI input ring overflow latch's reset/recovery behaviour with the platform maintainer or exact build-level source/test; do not infer a public app recovery path.
5. Inspect BLE input queue depth, producer context, overflow and disconnect generation.
6. Establish main-loop worst-case service gaps under storage, USB, BLE, display and companion/mirror features.
7. Test press/release pairs, repeated/bouncing presses, multi-key chords, simultaneous MIDI/physical notes, disconnect while held, and saturation.
8. Only after ingress correctness is bounded, select the FM1UNE app-level command capacity and per-block drain budget.

## 9. Change control

This is documentation-only source inspection. It does not authorize edits to fm1-base, felucca-bsp, FM1UNE product source, target feature flags, queue implementations, MIDI mapping, PRs, firmware packages, installation or flashing.

No product source, product tests, existing CI workflow, PR, branch topology, license, release artifact or stock firmware was changed. No target build, install, flash or physical hardware test was performed.
