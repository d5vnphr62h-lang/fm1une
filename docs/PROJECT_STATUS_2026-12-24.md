# FM Tune / FM1UNE — project status and handover

**Snapshot date:** 24 December 2026  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Status:** Documentation snapshot only. No presets, DSP code, or firmware changed.

## Project identity

FM1UNE is the original voice input, pitch-correction and vocal-production project. Keep its scope separate from Moog Modeler 55 and Roland S-760. The portable C11 DSP core is the shared source of truth for portable audio behaviour; WebPlayer and future firmware adapters consume it through their respective adapters.

The webplayer target remains an FM-1-oriented landscape interface with 27 musical keys. Firmware is not considered flashable until the vendor SDK/ABI, audio HAL, memory map and recovery path are verified.

## Current technical baseline

- Shared C11 core includes pitch quantization, pitch slew, voiced-confidence hysteresis/octave-jump guard, dual-head pitch shifting, input dynamics and four-band EQ.
- WebPlayer uses a WASM build of the shared C core for the corresponding processing stages.
- Some WebPlayer stages remain JavaScript-only and are not yet firmware-equivalent.
- Native firmware adapter scaffold exists; no vendor FM-1 SDK/audio HAL is present in this repository snapshot. Do not claim flashable firmware.
- Successful user-reported iPhone/Chrome test: lavalier microphone connected to iPhone by USB, FM1UNE webplayer in Chrome, processed audio audible through the iPhone speaker. This is a user-reported test, not a repeatable CI or full device matrix result.

## Detector / acceptance baseline

The owner-approved acceptance matrix (21 December 2026) requires:
1. JS/C numerical parity using Float32Array-compatible browser worklet arrays.
2. 65–1000 Hz low-frequency coverage.
3. RMS/voicing fixtures at 0.0020, 0.0025 and 0.0030.
4. Separate input, monitor and output/record-bus meter semantics.
5. Real-time performance on physical iPhone Safari at 48 kHz and 128-sample quantum.
6. Explicit firmware RAM workspace ownership.
7. Bench-gate, WebPlayer CI and CodeQL on the same candidate commit.
8. Hardware validation kept separate from host CI.

For the 65 Hz detector range, Option B (N=2048, min_cycles=2.75) was selected as a provisional research candidate. It is not a blanket acceptance or merge approval. The 4096-sample alternative doubles two Float32 scratch arrays to 32 KiB and has latency implications.

## Current relevant open PRs

Snapshot from GitHub on 24 December 2026:

| PR | Scope | Head / status |
|---|---|---|
| #52 | Project status / handover documentation | Draft, open |
| #51 | Independent lag-bounded YIN benchmark path | Draft, open |
| #50 | Full-overlap lag-bounded YIN benchmark path | Draft, open |
| #49 | Benchmark anti-aliased decimated YIN vs stride-1 | Draft, open |
| #48 | Anti-aliased decimated YIN path for 65 Hz | Draft, open |
| #28 | Browser / portable C YIN parity | Draft, open |
| #26 | Quiet vocal pitch tracking and output meters | Draft, open |
| #14 | YIN detector range boundaries | Draft, open; GitHub reports not mergeable |

PR #51 head: `0e34f41b3cb9c4a7f16ef0ef363bd33a8ceb671f`.  
PR #50 head: `26bdf5b67bf13a34c426b33f5a5ded17e4638e64`.  
PR #49 head: `7abaafc82c329f7d65bf19c0956c3ece99976055`.  
PR #48 head: `98b2c4072a855f4784253c13f89bbe491ce1867c`.  
PR #28 head: `c7d64003a6f655e8d4c4da1bb720577be0f37f2e`.  
PR #26 head: `6078029f24f17fbb85301ba445229c2992705938`.

The four YIN-related PRs #48–#51 form a research/benchmark chain. Do not select a winning detector from PR titles alone; compare correctness, alias rejection, runtime and memory on the same fixtures and candidate hardware. Existing audit status for PR #28/#26/#14 remains HOLD until the acceptance gates are evidenced.

## MIDI and project boundaries

- MIDI routing must retain source ownership, echo prevention, resynchronisation and explicit input/output selection.
- Automatic FM-1 identification / MIDI learning is an explicit requirement, but must not interfere with the 27 musical keys or silently override manual port selection.
- Keep the FM1UNE transport-neutral MIDI contract and native iOS CoreMIDI work separate from the Roland S-760 project.
- Do not import Moog presets or patch data into FM Tune.

## Owner constraints / change control

- No merges without explicit owner approval.
- No firmware flashing or license changes without permission.
- Do not modify Moog55 presets or treat Moog work as FM Tune work.
- Do not claim firmware readiness from host tests.
- Keep acceptance-matrix evidence and physical device evidence separate.

## Next work

1. Compare PR #48–#51 using a single reproducible benchmark protocol and the same input fixtures.
2. Check exact-head CI and acceptance-matrix evidence for PR #28 and #26; retain HOLD where evidence is missing.
3. Resolve PR #14's mergeability and detector API mismatch before further integration.
4. Preserve separate metrics for post-dynamics input RMS, monitor RMS and output/record bus RMS.
5. Continue iOS real-time validation and MIDI auto-learning tests without changing the preset bank.

**This file is a dated snapshot, not a merge or firmware approval.**
