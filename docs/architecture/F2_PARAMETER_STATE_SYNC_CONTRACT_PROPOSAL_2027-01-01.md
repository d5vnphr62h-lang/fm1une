# F2 parameter and state synchronization contract — proposal

Date: 2027-01-01  
Status: design proposal; not frozen and not implemented  
Depends on: F1 inventory proposal in PR #74

## 1. Purpose

Define the minimum state protocol required before the WebPlayer, portable firmware runtime, physical UI and native host can safely share parameter values. This contract is transport-independent. USB-MIDI, BLE-MIDI, native CoreMIDI, WebPlayer messages and physical controls are adapters; none owns parameter truth.

This proposal does not define final parameter IDs, physical control IDs, storage format, wire encoding or target HAL.

## 2. Invariants

1. A UI value is a request until the service acknowledges the accepted value.
2. Only the authoritative service advances the state revision.
3. Every accepted mutation increments revision exactly once.
4. Every connection/session has a fresh generation/token.
5. Updates from older generations or older/equal revisions are rejected.
6. A full snapshot establishes a complete baseline before incremental updates.
7. Reconnect requires explicit RESYNC; old revision/endpoint identity cannot be reused.
8. Origin metadata prevents echo to the source of a state mutation.
9. MIDI transport, audio input/output and UI state are separate domains.
10. A rendered control does not prove a supported capability.

## 3. Logical message envelope

This is a logical model, not a selected wire format.

```text
ProtocolMessage {
  protocol_version
  schema_version
  session_generation
  message_id
  message_type
  origin
  base_revision?
  revision?
  request_id?
  payload
}
```

| Field | Requirement |
|---|---|
| protocol_version | Envelope and handshake version |
| schema_version | Parameter registry version/hash |
| session_generation | Fresh token/counter for each session |
| message_id | Unique within a session; duplicate detection |
| message_type | HELLO, SNAPSHOT, SET, ACK, NACK, EVENT, RESYNC, STATUS or ERROR |
| origin | Source identity and direction |
| base_revision | State revision against which a write was prepared |
| revision | Authoritative revision of snapshot/update |
| request_id | Correlates SET/RESYNC with result |
| payload | Type-specific data validated against registry |

A compact binary implementation is acceptable only if it preserves these semantics.

## 4. Session establishment

1. Adapter establishes transport and allocates a fresh session generation/token.
2. Adapter sends HELLO with supported protocol and schema identifiers.
3. Service negotiates compatible versions.
4. Adapter requests RESYNC.
5. Service returns a complete SNAPSHOT with all required values, availability flags and revision.
6. Adapter applies snapshot atomically and acknowledges the revision.
7. Incremental updates are accepted only after snapshot baseline is established.

Incompatible schemas must produce a visible incompatible/unavailable state. Never guess mappings or partially apply unknown fields.

## 5. Parameter SET and acknowledgement

Logical request:

```text
SET { parameter_id, requested_value, base_revision, request_id, origin }
```

Success:

```text
ACK { request_id, parameter_id, accepted_value, revision, session_generation, origin }
```

Rejection:

```text
NACK { request_id, parameter_id?, reason, authoritative_value?, revision, session_generation }
```

Rules:
- Validate ID, type, range, availability, ownership and update policy against the negotiated registry.
- Clamp only when registry metadata explicitly permits it; otherwise reject.
- Return the accepted normalized value. UI must not assume requested value was accepted unchanged.
- Duplicate request IDs are idempotent within a session.
- A stale base_revision returns conflict NACK with current authoritative value/revision when compare-and-set is enabled.
- High-rate coalescing is allowed only for registry entries marked coalescible.
- Unsupported/unavailable parameters return explicit NACK/status, never a silent no-op.
- Confirmed UI state changes only after authoritative ACK/snapshot.

## 6. Revisions and ordering

- Revisions are monotonically increasing logical counters within a session.
- Snapshot at revision R replaces the complete local baseline.
- Incremental update R+1 is applied only when R is known.
- Gaps, duplicates and out-of-order updates are discarded or trigger bounded RESYNC.
- Wraparound behavior must be defined in the selected wire implementation.
- Reconnect creates a new generation. Old-generation ACK, MIDI event, parameter update or snapshot must never mutate the new session.

## 7. RESYNC

RESYNC is required after reconnect, revision gap, queue overflow/parser panic, snapshot timeout, schema/endpoint identity change, or explicit service request.

Response contains current generation, protocol/schema versions, complete snapshot, snapshot revision, capability/availability flags, and separate MIDI IN/OUT and audio input/output status where supported.

Apply snapshot atomically, release transient state owned by the prior session, then resume incremental updates. Failed RESYNC leaves the adapter visibly unsynchronized and blocks state-mutating UI actions until recovery.

## 8. Origin and no-echo

Origin must identify at least physical UI, WebPlayer UI, native iOS host, USB MIDI endpoint, BLE MIDI endpoint, internal sequencer/automation and service/runtime.

An update received from origin X may update all subscribed views, but must not be serialized back to X as a new control mutation. Forwarding to other destinations follows explicit routing policy and preserves original event identity/origin.

Deduplicating only by value is insufficient: two sources may intentionally set the same value, and repeated identical values can be meaningful.

## 9. Snapshot domains

Partition snapshot into:
- parameter values and availability;
- active preset identity and dirty/unsaved state;
- algorithm/effect availability;
- PLAY/STOP and REC transport state;
- MIDI input and output endpoint state, separately;
- audio input, monitor, bypass and output route state, separately;
- diagnostics and error flags;
- session generation and revision.

Final registry decides which values are parameters, derived telemetry or host status. Volatile telemetry is not automatically persistent state.

## 10. Bounded-resource and failure behavior

- Firmware queues/buffers have explicit fixed limits.
- Overflow creates a visible diagnostic and deterministic recovery; never silently drop Note Off or state-control messages.
- Unknown parameter, invalid type/range, stale generation/revision, duplicate request and unsupported capability have distinct error reasons.
- Timeouts never show an unacknowledged value as confirmed.
- Disconnect releases session-owned held notes and transient actions.
- Failed RESYNC blocks state mutation until synchronized.

## 11. Safety

Validate lengths, IDs, enum values, ranges and version fields before reading payloads. Endpoint names are not stable identities. This protocol cannot trigger firmware update, storage erase or other destructive operations. Monitoring remains OFF unless explicitly enabled and supported. The 27-key musical input remains separate from UI navigation.

## 12. Implementation sequence

1. Review F1 dispositions and F2 parameter candidates from PR #74.
2. Agree registry schema and parameter ownership.
3. Select wire representation and version/hash behavior.
4. Implement portable host-native state service with deterministic tests.
5. Test snapshot, revision, generation, duplicate, stale and RESYNC behavior.
6. Test no-echo and multi-source routing.
7. Connect portable UI controller to this service.
8. Add native host and hardware transport adapters only after interfaces are verified.

## 13. Required tests

HELLO compatible/incompatible; snapshot atomicity; SET accepted/normalized/rejected/unavailable/duplicate; stale revision conflict; revision gap/duplicate/out-of-order/wrap boundary; old-generation ACK rejection; RESYNC after reconnect/overflow/missed revision; origin/no-echo across multiple adapters; source-scoped held-note release; queue saturation with visible diagnostic; monitoring OFF in initial snapshot; malformed/unknown parameters fail closed.

## 14. Non-claims

This is not an implemented protocol, does not freeze parameter semantics, does not select a wire format, does not identify physical event IDs, and does not prove USB/BLE, iOS, GarageBand or FM-1 hardware behavior. No firmware flash, merge, release or deployment is authorized by this document.
