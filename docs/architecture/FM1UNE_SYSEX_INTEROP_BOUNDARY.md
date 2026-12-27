# FM1UNE SysEx and Interspecs interoperability boundary

Date: 2026-12-27  
Status: Review proposal only. No product SysEx protocol is adopted.

## 1. Current boundary

FM Tune's MIDI 1.0 layer normalizes complete messages and preserves SysEx as opaque data. Transport adapters reconstruct the MIDI byte stream. An optional application-level SysEx consumer may interpret a complete SysEx message only after transport decoding and MIDI validation.

The following responsibilities must remain distinct:

- USB-MIDI Event Packet decoding;
- BLE-MIDI GATT/timestamp decoding;
- MIDI 1.0 stream parsing and message normalization;
- SysEx envelope validation;
- protocol-specific message parsing;
- application validation and state commit.

Do not parse a protocol frame directly from raw USB or BLE packet bytes.

## 2. Interspecs v0.3 is reference material, not a dependency

The Interspecs repository's v0.3 draft describes an experimental frame using manufacturer ID 0x7D, version/type/message/sequence/total fields, a payload up to 16 bytes, and an XOR checksum. Its status is proposal/not hardware-validated.

FM Tune must not:
- copy 0x7D into a product protocol as though it were an assigned product manufacturer ID;
- treat Interspecs v0.3 constants, frame layout, cache rules, payload size, retry policy or timeout as adopted FM Tune requirements;
- assume XOR checksum provides CRC-level error detection;
- infer physical USB/BLE or FM-1 compatibility from the Interspecs Android peer APK build;
- silently combine the Interspecs generic frame with the Roland S-760 v1 frame. Their shared placeholder ID does not make their layouts interchangeable.

Any adoption requires an explicit product protocol decision, identifier/legal review, compatibility and versioning policy, threat/error analysis, memory budget, test vectors, and owner approval.

## 3. SysEx parsing invariants

A future consumer must:
1. receive a complete SysEx message from the MIDI layer;
2. validate envelope, length, status bytes and all protocol fields before interpreting payload;
3. reject unsupported versions/types and invalid sequence/fragment combinations deterministically;
4. avoid mutating active application state while parsing or reassembling;
5. expose a fully validated command object to the runtime command boundary;
6. request an ACK only after the application confirms successful commit, if an approved protocol defines ACKs.

Malformed, incomplete, timed-out, conflicting or disconnected transfers must not partially mutate live state. Unknown NACK/error reasons must not trigger blind retransmission unless a future approved protocol explicitly defines that behavior.

## 4. Bounded reassembly and lifecycle

If a future protocol requires fragmentation, it must specify:
- maximum frame and assembled-message lengths;
- fixed buffer ownership and maximum simultaneous transfers;
- fragment ordering and duplicate/conflict rules;
- finite timeout selected from measured transport profiles;
- retry limits and terminal error behavior;
- disconnect/reset behavior;
- completion-cache semantics and idempotence expectations.

Do not import Interspecs' draft values as measured FM Tune limits. Reassembly and application commit must run outside the hard audio/DSP callback.

## 5. Runtime handoff

The SysEx consumer must publish validated commands, not directly mutate Fm1FirmwareRuntime. The current portable runtime is a caller-owned mutable aggregate without synchronization or a command queue. The safe handoff is specified in FM1UNE_RUNTIME_COMMAND_OWNERSHIP.md.

## 6. Evidence classification

- **SOURCE-INSPECTED:** PR #43 normalizes complete MIDI 1.0 messages and keeps SysEx opaque; it does not implement USB/BLE framing or protocol-specific SysEx parsing.
- **SOURCE-INSPECTED:** Interspecs v0.3 is an experimental proposal and its 0x7D identifier is a placeholder.
- **UNVERIFIED:** FM Tune product SysEx protocol, product manufacturer identity, physical BLE interoperability, native FM-1 transport integration and hardware application commit.
- **NOT AUTHORIZED:** adoption of Interspecs framing, product protocol implementation, firmware flash or merge.

## 7. Required acceptance evidence

A future approved implementation needs canonical valid/invalid vectors; parser fuzz/property tests; exact-boundary and overflow tests; timeout/disconnect/reconnect tests; duplicate/conflict/retry tests; state-unchanged-on-rejection tests; ACK-after-commit tests; and transport-specific physical validation. All software evidence must identify the exact tested commit.
