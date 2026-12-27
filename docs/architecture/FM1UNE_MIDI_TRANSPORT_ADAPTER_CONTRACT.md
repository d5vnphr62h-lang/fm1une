# FM1UNE MIDI transport adapter contract

Date: 2026-12-27  
Status: Review proposal only. No transport implementation or product protocol adoption is authorized.

## 1. Purpose and boundary

Define how USB-MIDI and BLE-MIDI transports deliver complete MIDI 1.0 messages to the transport-neutral FM Tune MIDI layer. This contract does not define a new wire protocol and does not adopt Interspecs v0.3.

Required layers:

1. **Physical/link adapter** — receives USB-MIDI Event Packets or BLE-MIDI GATT notifications.
2. **Transport decoder** — validates transport framing and reconstructs an ordered MIDI byte stream, including running status and SysEx/realtime interleaving as required by MIDI 1.0.
3. **MIDI message normalizer** — emits validated complete MIDI 1.0 messages/events using the transport-neutral contract.
4. **Optional SysEx consumer** — receives opaque, complete SysEx payloads only after transport and MIDI layers have reconstructed them.
5. **Application/runtime command path** — validates and commits state changes through the ownership boundary defined separately.

A USB-MIDI Event Packet is not a BLE-MIDI packet. Do not share packet decoders or pass raw transport packet bytes directly to the message normalizer.

## 2. Adapter output contract

An adapter output event must identify:
- source/connection identity, stable for the connection lifetime;
- transport kind (USB_MIDI or BLE_MIDI);
- complete normalized MIDI message bytes or an explicitly typed realtime event;
- receive ordering information sufficient to preserve per-connection order;
- optional transport timestamp/arrival metadata, clearly distinguished from musical event time;
- validation/error status where no MIDI event is emitted.

The adapter must not silently mask invalid high-bit data, invent missing bytes, or reinterpret unknown SysEx payloads. Invalid framing and malformed MIDI are rejected and counted.

## 3. MIDI stream handling

- Preserve MIDI channel and system-message semantics.
- Handle MIDI realtime bytes independently; realtime messages may interleave with other MIDI stream content, including SysEx, without being appended to the SysEx payload.
- Handle SysEx start/end and abort conditions according to MIDI 1.0 stream rules. A transport disconnect invalidates incomplete message/SysEx state.
- Running status belongs to the MIDI byte-stream decoder, not to USB/BLE packet framing.
- Bound all per-connection parser and reassembly storage. No unbounded allocation.
- Do not infer a maximum SysEx size from Interspecs. Set an FM Tune limit only after a product-level requirement and memory budget are approved.

## 4. Connection lifecycle

On connect, allocate or claim a bounded decoder context and reset all partial-message state. On disconnect:
- release notes owned by that source using existing note-ownership semantics;
- discard incomplete SysEx and partial MIDI messages;
- invalidate transport timestamps/sequence context;
- prevent stale bytes from a prior connection from entering a new connection.

Reconnect is a new transport session. Do not resume a partial transaction.

## 5. Error handling and observability

At minimum, distinguish and count:
- malformed transport packet;
- invalid MIDI status/data byte;
- truncated/incomplete message;
- SysEx overflow or abort;
- queue full/backpressure;
- disconnect with pending data;
- duplicate/stale/out-of-order transport data where detectable.

Counters must be bounded and observable without logging from a hard audio callback. Define recovery behavior for each class before implementation.

## 6. Platform evidence boundary

Existing MIDI normalization work (PR #43, head ff75bbfea285c3e1642fdb417085e4269e390f7b) is a useful transport-neutral message boundary, but it consumes complete Web MIDI messages and is not a USB/BLE byte-stream decoder. It does not prove native USB-MIDI or BLE-MIDI transport support.

Android peer integration evidence in Interspecs is software/JVM/APK-build evidence only; it does not prove physical BLE interoperability or FM-1 hardware behavior. iOS Safari Web MIDI limitations and Bluefy BLE observations must remain platform-specific evidence, not generalized support claims.

## 7. Acceptance gates (not yet passed)

- Separate USB-MIDI and BLE-MIDI framing fixtures, including malformed/truncated packets.
- Stream tests for running status, interleaved realtime, SysEx completion/abort, and disconnect reset.
- Per-source note ownership and disconnect-release tests.
- Bounded-buffer and overflow tests with deterministic counters/recovery.
- Android Chrome USB and BLE tests; iOS Bluefy BLE tests; iOS Safari behavior documented separately.
- Exact candidate SHA and CI run recorded. Physical transport tests recorded separately from host CI.

No adapter implementation, protocol adoption, merge, or firmware flash is authorized by this document.
