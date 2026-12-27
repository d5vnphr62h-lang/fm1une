# FM1UNE MIDI and SysEx interoperability acceptance matrix

Date: 2026-12-27  
Status: Review/test-planning document. No implementation or protocol adoption is authorized.

## 1. Evidence rules

Every result must include repository, branch, exact candidate commit SHA, workflow/run ID, test command/profile, platform/toolchain, and artifact digest where relevant.

Use these labels:
- **CI-PROVEN** — CI passed on the exact candidate SHA.
- **SOURCE-INSPECTED** — behavior confirmed by source review only.
- **MATHEMATICALLY UNDERBOUNDED** — arithmetic or protocol reasoning, not runtime measurement.
- **UNVERIFIED** — no adequate evidence.
- **HARDWARE-PENDING** — requires physical device/transport/target evidence.

Host CI does not prove physical BLE/USB behavior, FM-1 hardware behavior, timing, audio quality or target memory fit.

## 2. Acceptance matrix

| ID | Area | Required test/evidence | Pass condition | Current status |
|---|---|---|---|---|
| T01 | USB-MIDI framing | Valid and malformed USB-MIDI Event Packet fixtures | Correct CIN/status/data validation; malformed packets rejected and counted | UNVERIFIED |
| T02 | BLE-MIDI framing | Valid/malformed GATT notification fixtures and timestamp cases | Correct BLE framing/timestamp reconstruction; malformed data rejected | UNVERIFIED |
| T03 | Stream reconstruction | Running status, fragmented messages and packet boundaries | Same ordered MIDI events as canonical stream | UNVERIFIED |
| T04 | Realtime interleave | F8–FF interleaved with channel messages and SysEx | Realtime emitted independently; SysEx payload unchanged | UNVERIFIED |
| T05 | SysEx lifecycle | Complete, aborted, truncated and disconnect cases | Only complete valid SysEx reaches consumer; partial state discarded | UNVERIFIED |
| T06 | Bounds | Maximum length, one-byte overflow, queue full and reassembly exhaustion | No overwrite/unbounded allocation; deterministic error/counter | UNVERIFIED |
| T07 | Source ownership | Two sources issue overlapping notes; one disconnects | Only notes owned by disconnected source are released | SOURCE-INSPECTED for PR #43 design; new transport path UNVERIFIED |
| T08 | SysEx validation | Invalid version/type/length/checksum/sequence vectors | Rejected before application state mutation | UNVERIFIED |
| T09 | Commit semantics | Valid command, rejected command, duplicate and conflict | State changes only after full validation; ACK only after commit if defined | UNVERIFIED |
| T10 | Runtime concurrency | Control and MIDI producers under audio load | No data races, torn configuration or unbounded audio blocking | UNVERIFIED / HARDWARE-PENDING |
| T11 | Queue overflow | Sustained producer load and delayed consumer | Explicit overflow; critical events handled per approved policy | UNVERIFIED |
| T12 | Disconnect/reconnect | Disconnect during partial MIDI/SysEx transfer | Partial data discarded; reconnect starts clean session | UNVERIFIED |
| T13 | Android USB | Physical FM-1/USB adapter through supported Android browser path | Repeatable bidirectional MIDI, no stale bytes or note leaks | HARDWARE-PENDING |
| T14 | Android BLE | Physical BLE-MIDI device and Android Chrome/approved browser | Repeatable bidirectional MIDI; measured loss/latency behavior | HARDWARE-PENDING |
| T15 | iOS BLE | Physical BLE-MIDI device using Bluefy | Repeatable supported MIDI behavior with platform limitations documented | HARDWARE-PENDING |
| T16 | iOS Safari | Web MIDI capability boundary | Unsupported behavior clearly reported; no false support claim | SOURCE-INSPECTED platform constraint; retest as needed |
| T17 | FM-1 target | Native firmware adapter, display/controls and audio path | Exact hardware/firmware candidate passes separately approved tests | HARDWARE-PENDING |

## 3. Existing evidence that must not be overclaimed

- PR #43 head ff75bbfea285c3e1642fdb417085e4269e390f7b provides a transport-neutral complete-message normalization boundary and host tests. It does not implement USB-MIDI Event Packet or BLE-MIDI GATT decoding.
- Its reported WebPlayer CI run 51480371812 is tied to that PR head, not automatically to the firmware-first branch or this review branch.
- Interspecs Android peer CI/APK evidence is software/build evidence, not physical BLE interoperability or FM-1 validation.
- No current evidence in this matrix establishes an adopted FM Tune SysEx protocol.

## 4. Gate ordering

1. Approve contracts and protocol scope.
2. Implement transport decoders independently with canonical fixtures.
3. Implement stream reconstruction and source-scoped note lifecycle.
4. Approve or reject a product SysEx protocol separately.
5. Implement bounded SysEx validation/reassembly only if approved.
6. Implement runtime command ownership only after target topology and producer count are known.
7. Run host CI on exact candidate SHA.
8. Run Android USB/BLE and iOS Bluefy tests on physical devices.
9. Run FM-1 target integration/hardware tests separately.
10. Review all evidence and authorize any merge/flash as separate decisions.

## 5. Non-goals and governance

This matrix does not authorize:
- adopting Interspecs v0.3 framing or its placeholder manufacturer ID;
- transplanting or merging PR #43;
- changing product MIDI mappings or firmware runtime code;
- creating or merging a PR;
- flashing FM-1 hardware;
- changing licenses.

Any future change requires explicit owner approval and an exact candidate/evidence update.
