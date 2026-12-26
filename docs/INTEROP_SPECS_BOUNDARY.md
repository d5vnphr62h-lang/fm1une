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

**PR #13 software status (26 Dec 2026):** exact HEAD `1b9caac8e11e0ae92bcc13aae79ee121ac358b63`; measurement-tool tests run [51871861566](https://github.com/d5vnphr62h-lang/fm1-interop-specs/actions/runs/51871861566) and Pages deployment run [51871857012](https://github.com/d5vnphr62h-lang/fm1-interop-specs/actions/runs/51871857012) both succeeded. Published page: https://d5vnphr62h-lang.github.io/fm1-interop-specs/. PR #13 remains open/Draft and unmerged. No physical USB/BLE or FM-1 validation has been performed.

**Android peer build milestone (26 Dec 2026):** interop PR #14 has a CI-built Android debug APK from exact HEAD `f5d770e3bff474a159881298e3e3278e58b7ad58`. PR CI run [51874703149](https://github.com/d5vnphr62h-lang/fm1-interop-specs/actions/runs/51874703149) and push run 51874698358 succeeded, including Android tests, debug APK assembly and artifact upload. Artifact `fm1-ble-midi-peer-debug-apk` (846,092 bytes; SHA-256 `562d18bebb08753e6206cc83df11cb457f5cc2090ee5bf961ee3f57a8fada64e`) expires 2027-01-09. PR #14 remains open/Draft and unmerged. This is a build artifact, not proof of installation, Android BLE operation or end-to-end MIDI delivery.

**FM Tune project impact:** the APK provides a concrete Android BLE-MIDI peer candidate for a future transport-level interoperability test. It could help test the Android-peripheral ↔ iOS-central BLE-MIDI path and keep transport behavior separate from FM Tune's pitch detector/DSP acceptance. It does not validate FM Tune's detector, audio ingress, MIDI normalization PR #43, low-frequency coverage, iOS real-time performance, firmware behavior or the existing acceptance matrix. No FM Tune integration or hardware test has been performed as part of this milestone.

Phase A software tests and a Pages deployment describe tooling readiness only. Any actual measurements must retain the tested host/link/peer context; they do not establish FM-1 firmware limits or FM Tune product acceptance.

## Adoption gate

No FM Tune implementation, protocol mapping, firmware, deployment, license, or dependency is changed by this note. Any future adoption must identify the exact spec commit/version, state whether it reuses framing only or message semantics too, add FM Tune-specific tests, and pass the existing owner/review/hardware gates. No merge or hardware validation is implied.

## Combined Android peer integration validation — 26 Dec 2026

A separate, non-destructive integration branch was created in `fm1-interop-specs` to validate the Android peer files on top of the exact PR #13 sender head without rewriting either PR branch:

- Branch: [`integration/pr13-plus-android-peer-2026-12-26`](https://github.com/d5vnphr62h-lang/fm1-interop-specs/tree/integration/pr13-plus-android-peer-2026-12-26)
- Base: PR #13 exact HEAD `1b9caac8e11e0ae92bcc13aae79ee121ac358b63`.
- Integration commit: `3c527acef74e69492fa8a67c430d674fb02a568b` (one commit ahead, zero behind the PR #13 base).
- Change set: 28 Android peer files added; existing PR #13 files were preserved.
- Exact-commit Android workflow [51875668229](https://github.com/d5vnphr62h-lang/fm1-interop-specs/actions/runs/51875668229): **SUCCESS**. The workflow completed Android SDK setup, Gradle setup, the combined `:app:testDebugUnitTest :app:assembleDebug` step, and APK upload.
- Artifact `fm1-ble-midi-peer-debug-apk`, ID `17883042640`, 846,094 bytes; SHA-256 `a05db0056cee5da895c95a858b0840c1d3991d64757d8e003440a036ca35f94c`; expires 2027-01-09.

This is combined software/JVM and APK-build evidence for the integration commit only. It does not establish physical BLE interoperability, negotiated MTU/connection behavior, FM-1 hardware behavior or FM Tune product acceptance. PR #13 and PR #14 remain open/Draft/unmerged; neither source branch was rewritten or merged. The integration branch is a separate validation branch, not an adoption or dependency decision for FM Tune.
