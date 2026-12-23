# Roland S-760 audit — cross-project applicability check for FM Tune

Date: 2026-12-23
Repository: d5vnphr62h-lang/fm1une
Status: documentation-only review; no production code, firmware, mappings, presets, or licenses changed.

## Executive conclusion

The Roland audit is a source of engineering questions and acceptance criteria, not an FM Tune specification. PI32v2/Dinghy implementation details, PCM/sample-buffer decisions, linker assumptions, and audio-block sizes must not be copied without checking the exact FM Tune target SDK and source.

Transferable principles:
- bounded, deterministic work in real-time audio paths;
- no heap allocation, filesystem access, flash writes, blocking waits, or unbounded locks in audio callbacks/ISRs;
- explicit MIDI note/source ownership and source-scoped cleanup;
- reconnect/session generations, state snapshots, revision checks, and RESYNC;
- separation of host tests, target builds, and physical-device validation;
- evidence tied to exact commits, toolchains, and hardware.

## Claim-by-claim assessment

| Roland audit topic | FM Tune assessment | Evidence required |
|---|---|---|
| Bounded real-time processing and preallocated workspaces | Transferable principle; assess portable C firmware and browser AudioWorklet separately. | Source review plus stress/overrun tests on each runtime. |
| No allocation or blocking work in audio callback/ISR | Transferable principle, but browser and FM-1 firmware have different execution contracts. | Audit each callback/task independently for allocation, I/O, locks, and waits. |
| PI32v2 restrictions, including 64-bit division helpers | Not established as a universal FM Tune rule. Roland's probe validates its own selected path only. | Build exact FM Tune firmware source with pinned target toolchain; inspect linker map and unresolved symbols. |
| Floating-point prohibition | Not transferable as a blanket rule. Browser/WASM DSP uses floating point; firmware constraints must come from the selected SDK/compiler. | Inspect SDK ABI and benchmark target implementation. |
| 128/256-frame audio blocks | Do not copy. AudioWorklet quantum, M-VAVE SDK blocks, and alternate firmware bases are distinct contracts. | Record and test the actual target callback/block contract. |
| MIDI note ownership by source/port | Strongly transferable and central to FM Tune's multi-source MIDI design. | Test overlapping same-pitch notes, source isolation, disconnect cleanup, and correct Note Off ownership. |
| Session generation, stale-state rejection, RESYNC | Strongly transferable and already required by the firmware-first plan. | End-to-end tests across portable core, WebPlayer adapter, and native host. |
| Flash safety and recovery | Transferable governance rule for future physical firmware work. | Verified backup, recovery path, device revision, and separate owner authorization before writes. |
| PCM/sample streaming and bounded sample cache | Primarily Roland S-760-specific; not a current FM Tune DSP requirement. | Adopt only if FM Tune introduces sample-library streaming. |

## FM Tune evidence and current limitations

The firmware-first plan already specifies:
- one feature/parameter model shared by firmware, WebPlayer, native iOS host, and DAW adapters;
- normalized events carrying source/session identity, timestamp, channel, note ownership, and echo metadata;
- central routing, source-scoped panic, reconnect generations, snapshots, revision checks, and RESYNC;
- all 27 physical FM-1 keys remain musical Note On/Off input;
- separate acceptance lanes for BLE-MIDI, USB-MIDI, iOS CoreMIDI, and DAW integration.

The portable firmware area contains audio-input and firmware-runtime C sources, headers, and host tests. Their existence and host tests do not establish a complete PI32v2 target build or physical FM-1 behavior.

### iOS host boundary

- PR #36 and PR #37 have documented green host CI runs #720 and #751.
- PR #38 is a Draft native WKWebView/CoreMIDI host scaffold.
- Native CI run #30, commit 7eeaa5f99a2a78d1d70db31cc3b882e5286bd97c, failed because Swift 5.10.1 was paired with an Xcode 26.6 SDK built using Swift 6.3.2. The log reports an unsupported SDK/compiler pairing. This is a toolchain setup failure; it neither proves nor disproves Swift source correctness.
- No completed physical iPhone + FM-1 end-to-end validation is established by this evidence set.

## Follow-up gates

1. Keep Roland PI32v2 workarounds isolated; do not port mechanically.
2. Run an FM Tune-specific target compile/link with the exact pinned SDK/toolchain before claiming PI32v2 compatibility.
3. Audit portable firmware audio paths for allocation, blocking, unbounded loops, and ISR/task ownership.
4. Keep WebAudio/WASM numerical parity separate from target timing and hardware audio tests.
5. Continue MIDI ownership/RESYNC tests across source/session boundaries.
6. Treat native iOS CoreMIDI build and physical IN/OUT tests as separate gates.
7. Never repurpose the 27 musical keys for menus or shortcuts.

## Sources

- Roland portability audit: https://github.com/d5vnphr62h-lang/rs760-for-fm1/blob/work/s760-fm1-platform-p0-p1-patch/docs/fm1-pi32v2-portability-audit.md
- Roland architecture audit: https://github.com/d5vnphr62h-lang/rs760-for-fm1/blob/work/s760-fm1-platform-p0-p1-patch/docs/architecture-consistency-audit-2026-12-21.md
- FM Tune firmware-first plan: https://github.com/d5vnphr62h-lang/fm1une/blob/main/docs/architecture/FIRMWARE_FIRST_FEATURE_PARITY_PLAN.md
- FM Tune iOS bridge contract: https://github.com/d5vnphr62h-lang/fm1une/blob/main/docs/IOS_COREMIDI_BRIDGE.md
- FM Tune PRs: https://github.com/d5vnphr62h-lang/fm1une/pull/36 ; https://github.com/d5vnphr62h-lang/fm1une/pull/37 ; https://github.com/d5vnphr62h-lang/fm1une/pull/38

## Governance

Documentation only. No PR merged, firmware built/flashed, license changed, or production code modified.


## New hardware evidence: STRANGER SYNTH USB-audio capability (2026-12-23)

A separate FM-1 firmware project, STRANGER SYNTH, publishes the following hardware feature declarations in its `firmware.json`:
- `usb-audio-in`
- `usb-audio-out`

This is useful evidence that at least one third-party FM-1 firmware advertises bidirectional USB-audio support. It is not proof that FM Tune's current firmware base, target adapter, or WebPlayer transport already implements the same path.

A user also reported that iPhone WhatsApp voice-message playback was heard through the FM-1 while STRANGER SYNTH was installed and the phone was connected to the FM-1. The connection transport was not established: USB-C versus Bluetooth was not confirmed. Treat this as an observed routing symptom, not yet as proof of USB Audio Class, Bluetooth A2DP, or BLE-MIDI behavior.

### Implications for FM Tune

- Keep USB audio, Bluetooth Classic/A2DP audio, BLE-MIDI, and USB-MIDI as distinct transports and capabilities. Do not infer one from another.
- Add an explicit capability/transport probe to the future device test matrix: identify whether iOS routes media audio to FM-1 over USB audio or Bluetooth audio, and separately test BLE-MIDI pairing and MIDI data.
- If USB audio input is available to the FM-1 host/runtime, it may provide a route for iPhone-originated audio into FM Tune's processing path. This remains a hypothesis until the exact firmware/USB role, audio format, sample rate, channel count, buffering, and physical path are measured.
- Do not assume STRANGER SYNTH's advertised USB-audio feature is inherited by Felucca, FM Tune, or another firmware image.
- Keep the 27 physical FM-1 keys as musical Note On/Off input; this audio capability does not change the key contract.

### Required verification

1. Record the exact installed firmware name/version and hardware revision.
2. Repeat the iPhone media-audio observation with USB-C connected and Bluetooth disabled; record whether FM-1 receives audio.
3. Repeat with USB physically disconnected and Bluetooth enabled; determine whether the FM-1 appears as a Bluetooth audio sink and whether media audio routes to it.
4. Test BLE-MIDI separately in a Bluetooth-MIDI-capable app; do not use the iOS general Bluetooth device list as the sole BLE-MIDI test.
5. For USB audio, capture the negotiated USB audio interface/format and verify actual samples enter the intended FM Tune input path.
6. Keep microphone input, monitor state, and output routing as separate checks. A recognized microphone input does not establish audible output.

Source: STRANGER SYNTH firmware manifest and project documentation:
- https://github.com/swtdr34mz-afk/STRANGER_SYNTH/blob/main/firmware.json
- https://github.com/swtdr34mz-afk/STRANGER_SYNTH
