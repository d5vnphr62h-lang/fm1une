# FM-1 interop specification boundary — FM Tune / FM1UNE

**Status: informational cross-reference only — no adoption or implementation.**  
**Reviewed:** 2026-12-26

## Canonical external proposal

The separate [fm1-interop-specs repository](https://github.com/d5vnphr62h-lang/fm1-interop-specs) owns the generic, transport-independent FM-1 SysEx framing proposal and its reusable fixtures.

- Current proposal: [SPEC.md, v0.3](https://github.com/d5vnphr62h-lang/fm1-interop-specs/blob/bab2aa2cd9e2d96e60b7646f365846cc4baa2e08/SPEC.md)
- Status: proposal only; not implemented or hardware-validated.
- Historical v0.2 is incompatible with v0.3 and is retained separately in that repository.
- The generic v0.3 currently uses the experimental/non-commercial placeholder manufacturer ID 0x7D. This is not a production identity or a legal project-ID decision.

## Relationship to FM Tune MIDI

FM Tune's own [MIDI control protocol](MIDI_PROTOCOL.md) and the Draft [transport-neutral MIDI 1.0 normalization work (PR #43)](https://github.com/d5vnphr62h-lang/fm1une/pull/43) remain authoritative for FM Tune's MIDI control semantics.

The boundary is:

1. FM Tune normalizes complete MIDI 1.0 messages and preserves SysEx as an opaque payload.
2. USB-MIDI Event Packet and BLE-MIDI GATT framing, if added, must be decoded by separate transport adapters.
3. Only a separately approved SysEx consumer would parse a generic interop frame after the MIDI byte stream has been reconstructed.

PR #43 explicitly does not interpret SysEx, implement USB/BLE packet codecs, or adopt the generic v0.3 frame. The generic proposal is adjacent to the normalizer, not a replacement for it.

Do not copy the placeholder 0x7D into an FM Tune product protocol, infer that a SysEx handshake exists, or add a dependency on fm1-interop-specs without a separate project decision.

## Measurement profiles — not FM Tune acceptance evidence

The generic proposal defines three host/link profiles for future empirical measurement:

| Profile | Host | Link |
|---|---|---|
| P1 | Android Chrome | USB-MIDI |
| P2 | Android Chrome | BLE-MIDI |
| P3 | iOS Bluefy | BLE-MIDI |

The Phase A sender and Android BLE-MIDI peer are in Draft PRs [#13](https://github.com/d5vnphr62h-lang/fm1-interop-specs/pull/13) and [#14](https://github.com/d5vnphr62h-lang/fm1-interop-specs/pull/14).

**PR #13 software status (26 Dec 2026):** exact HEAD `1b9caac8e11e0ae92bcc13aae79ee121ac358b63`; measurement-tool tests run [51871861566](https://github.com/d5vnphr62h-lang/fm1-interop-specs/actions/runs/51871861566) and Pages deployment run [51871857012](https://github.com/d5vnphr62h-lang/fm1-interop-specs/actions/runs/51871857012) both succeeded. Published page: https://d5vnphr62h-lang.github.io/fm1-interop-specs/. PR #13 remains open/Draft and unmerged. No physical USB/BLE or FM-1 validation has been performed. PR #14 is a separate Android BLE-MIDI peer workstream; CI is not physical-device evidence.

Phase A software tests and a Pages deployment describe tooling readiness only. Any actual measurements must retain the tested host/link/peer context; they do not establish FM-1 firmware limits or FM Tune product acceptance.

## Adoption gate

No FM Tune implementation, protocol mapping, firmware, deployment, license, or dependency is changed by this note. Any future adoption must identify the exact spec commit/version, state whether it reuses framing only or message semantics too, add FM Tune-specific tests, and pass the existing owner/review/hardware gates. No merge or hardware validation is implied.