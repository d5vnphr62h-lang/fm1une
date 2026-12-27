# FM1UNE PR #24 / PR #25 / YIN lineage — source integration preparation matrix

**Date:** 27 December 2026  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Status:** Documentation-only integration preparation; not an implementation plan approval  
**Docs branch:** `architecture/interspecs-runtime-ownership-2026-12-27`  
**Verified docs branch HEAD before this document:** `9db6f2d2c9ef0da944c22380429ced7cb4a8fbdd`

## 1. Scope and source identity

This matrix compares the current firmware-first architecture baseline with the audio-input/YIN feature line and later YIN research candidate.

| Source line | Exact HEAD | Role | Current disposition |
|---|---|---|---|
| PR #24, `architecture/firmware-first-feature-parity-2026-12-20` | `414ece226c52731a5f8bc5f74d12f60cdc111af2` | Firmware-first architecture and current portable runtime baseline | Preserve as integration base |
| PR #25, feature branch | `ba87602de2fe06dc4ab9ff8ef6550ba18f294b54` | Multi-source audio input and initial native YIN | Select individual files only after review |
| PR #51 | `46e006ef471ea56dad2251ad722cc595c92d09c2` | Independent lag-bounded YIN experiment and host benchmark | Reference/experiment; do not wholesale import |
| PR #53 | `ff525c6adfafd56c8ab597c0fd4fd57d3ec0a3d7` | JavaScript YIN reference and parity vectors | Candidate reference/test material; inactive helper |
| PR #54 | `314686c12b51a46fef72e20b38cf05e47268963f` | Stacked C/JS integration candidate | Select algorithm/test ideas only; not target-ready |

The PR #24 and PR #25 heads are diverged: compare reports PR #25 as 119 commits ahead and 55 behind PR #24. PR #54 is also diverged from PR #24 (207 ahead / 55 behind). These are not safe fast-forward or direct cherry-pick relationships. No rebase, merge, cherry-pick, branch update or PR retargeting is authorized by this audit.

## 2. File-level integration matrix

| File / area | Provenance and role | Dependencies / interaction with PR #24 | Target and acceptance risk | Disposition |
|---|---|---|---|---|
| `dsp-core/include/fm1_pitch_detect.h` | PR #25 HEAD; blob `10470d1c7cacddf009da8b94623853edecba3a36` | New detector API; caller-owned difference/CMND scratch and estimate struct. No matching detector API in PR #24 baseline. | API shape is plausible for allocation-free DSP, but caller scratch size, ownership and task context must be defined in target runtime contract. | **Candidate import**, subject to API review and owner acceptance. |
| `dsp-core/src/fm1_pitch_detect.c` | PR #25 HEAD; blob `17d25aac13637988e44134c918ef631a8c35337c` | New YIN implementation. Later PR #51/#54 replace/extend algorithm paths, not a clean isolated dependency. | Uses `double`; target link failure on `__extendsfdf2`. RMS gate 0.008 and 3.5-cycle guard conflict with retained acceptance direction. | **Do not import unchanged**. Keep as host reference/oracle; float32 candidate requires separate experiment after acceptance clarification. |
| `dsp-core/tests/test_fm1_pitch_detect.c` | PR #25 HEAD; blob previously recorded as `657b515750d6fff925cc7dcc4f4598185196865c` | Native detector tests; can be mined for validation patterns. PR #54 expands tests and changes assumptions. | Does not prove direct 65 Hz / 2048 samples / 48 kHz / 2.75 cycles; RMS tests center on 0.008, not all approved fixture points. | **Reference only**; retain useful cases, rebuild expected values from approved contract. |
| `firmware/portable/fm1_audio_input.h` | PR #25 HEAD; blob `b853931ef2873a81948632320ad73237e785affe` | Introduces source/state/format/snapshot model and mutable `Fm1AudioInput`; PR #24 runtime does not include this type. | Header explicitly marks control-plane struct non-thread-safe. Snapshot is plain copy, not atomic publication. Source enum includes FM1 USB host but source validation excludes it. | **Candidate import after contract review**; resolve supported-source semantics and owner/publication model first. |
| `firmware/portable/fm1_audio_input.c` | PR #25 HEAD; blob `262d1539d277624c9abbf3becbcb7dfe3d1cf705` | Implements init/configure/start/stop/snapshot and counters; requires standard memory functions. | No synchronization or lock-free publication. Control-plane ownership and callback consumption must be separated; overflow/discontinuity policy needs target adapter mapping. | **Candidate import after ownership design**; no direct ISR/UI shared mutation. |
| `firmware/portable/fm1_firmware_runtime.h` | PR #24 baseline; blob `384cf622d31af10157c482d89d8d4995e20773a6` | Defines caller-owned runtime aggregate; includes sequence, pitch, pitch shifter, dynamics and EQ. PR #25 modifies this header to add feature linkage. | Runtime is one mutable aggregate. New detector/audio fields must not enlarge callback stack or introduce multiple unsynchronised owners. | **Preserve PR #24 as base**; review any PR #25 additions field-by-field. |
| `firmware/portable/fm1_firmware_runtime.c` | PR #24 baseline; blob `7b047b943a68ea749d368d789261d64b692b6670` | Existing lifecycle and processing adapter. PR #25 adds runtime integration points. | `fm1_fw_runtime_init()` clears runtime; do not call as a partial reconfiguration. Need exact task/ISR call graph and lifecycle separation before adding detector processing. | **Preserve baseline**; import only narrowly reviewed additions once ownership is explicit. |
| `firmware/tests/test_fm1_audio_input.c` | PR #25 new test | Tests audio input state transitions and snapshot behavior. | Host unit tests do not prove concurrency safety or ISR publication correctness. | **Candidate test source**, augment with ownership, stale generation and overflow cases. |
| `firmware/tests/test_fm1_firmware_runtime.c` | PR #25 modifies existing test | Adds runtime expectations for new integration. | May encode PR #25's feature coupling rather than PR #24 runtime contract. | **Selective reference**; reconcile against PR #24 test baseline. |
| `web-player/worklet/fm1-media-processor.js` | PR #54 HEAD; blob `bea250ff3fcafedff7de97210c93851e7e79e5da` | Worklet-side active detector and decimator paths. This file is a large accumulated branch change, not a minimal PR #25 feature file. | JS implementation uses separate path/window contracts; 4096→2048 decimated fixture is not direct 2048/48k acceptance. Worklet parity does not prove MCU arithmetic, WCET or RAM. | **Reference only** until C/JS algorithm contract and target constraints are reconciled. |
| `web-player/app.js` | PR #54 HEAD; blob `7026e44e1d6ebf0ea24f198b013c0b4c598b0c2d` | UI/controller changes accompanying detector integration. Not required to establish firmware detector API. | Coupling UI changes into target bring-up obscures source provenance and acceptance. | **Defer**; review separately under WebPlayer parity scope. |
| PR #51 benchmark workflows and fixtures | PR #51 lineage | Reusable host benchmark, sanitizer and fixture infrastructure. | Host timing includes host runtime/marshalling and is not target MCU timing. Workflow/source SHA must be pinned for each candidate. | **Reference/test infrastructure**; selectively adapt only after candidate source is fixed. |
| PR #53 JS reference helper and parity vectors | PR #53 lineage | Independent numerical reference; helper is not called by active `estimatePitch()`. | Host parity only; Float32 buffers do not guarantee internal C float-only arithmetic. | **Reference oracle / test vectors**, not active firmware source. |
| PR #54 decimator, lag-bounded and parity additions | PR #54 lineage | Useful experimental variants and broader fixtures. | C still contains `double`; 3.5-cycle guard remains; decimator fixed 4096 input contract. No target-safe proof. | **Research reference**; no direct integration until float32 and acceptance gates pass. |

## 3. Cross-file dependency and conflict map

1. **Detector API and scratch ownership:** the detector requires caller-provided difference and CMND arrays. The integration candidate must identify one long-lived workspace owner, exact capacity, alignment, lifetime and non-overlap with other callback workspaces. Do not allocate these arrays on a small audio callback stack.
2. **Audio input model versus audio transport:** `Fm1AudioInput` models source/session state; it does not itself implement USB Audio ingress, DMA, packet parsing, ring buffering or ISR-safe publication. A platform adapter and bounded sample-block transport are still required.
3. **Runtime ownership:** PR #24's runtime is a single mutable aggregate. A future target call graph must assign exclusive ownership or explicit message/queue boundaries for control-plane changes versus real-time processing. A plain snapshot copy is not a concurrency protocol.
4. **Detector and WebPlayer parity:** PR #53 is a reference helper, not active worklet integration. PR #54's worklet path is a distinct implementation. A candidate needs a single written numerical contract and exact vectors shared by native C, JS reference and active worklet.
5. **Target math policy:** the PI32v2 target policy excludes `double` and `libm`. The current PR #25 and PR #54 C detector implementations still contain double arithmetic. The sequence timing path on PR #24 also contains double and is an independent blocker.
6. **Acceptance mismatch:** PR #25 uses RMS 0.008 and 3.5 cycles. PR #54 uses RMS 0.0025 and 3.5 cycles. The retained direction is N=2048, 65–1000 Hz, 2.75 cycles, with 0.0020 / 0.0025 / 0.0030 RMS fixtures. Expected classifications for those RMS fixtures remain owner-defined and open.

## 4. Recommended staged disposition

### Stage 1 — preserve and formalize the baseline
- Keep PR #24's firmware-first architecture as the base.
- Treat PR #25 audio input as a separable feature set, not as a replacement architecture baseline.
- Keep the PR #25 detector and PR #51/#53/#54 YIN work as separate algorithm lineage/reference material.

### Stage 2 — resolve interfaces before importing
- Define the audio block transport, sample ownership, source generation, queue capacity, overflow/discontinuity semantics and reset behavior.
- Define the detector workspace owner and memory budget.
- Define the exact target call graph, including ISR/task boundaries and control-plane serialization.
- Define the detector API's accepted window sizes and sample-rate contract.

### Stage 3 — owner acceptance and numerical experiment
- Owner must state expected voiced/unvoiced results for RMS 0.0020, 0.0025 and 0.0030.
- Confirm whether 65 Hz at 48 kHz with a direct N=2048 window must be voiced.
- Confirm 2.75-cycle rounding/boundary semantics.
- Only then build a separate float32 candidate, preserving double implementation as a host oracle. Compare intermediate values and final classifications.

### Stage 4 — candidate integration and T0
- Create a new isolated integration candidate only after Stages 1–3; this document does not create or authorize that branch.
- Import the audio-input API and implementation selectively, then integrate the detector only after float32 target policy and acceptance are satisfied.
- Pin exact source SHAs in the T0 workflow.
- Compile/link only; inspect undefined symbols, disassembly, RAM/stack sections and generated helper calls. No install or flash.

## 5. Evidence and limits

- **SOURCE-INSPECTED:** listed files and blobs at the exact refs above.
- **COMPARE-API:** PR #24 versus PR #25 and PR #54 are divergent; the file list is not a merge plan.
- **TARGET-LINK-FAILED:** PR #25-only T0 run `52182689711` reported unresolved `__extendsfdf2` in YIN.
- **HOST-CI:** PR #51/#53/#54 reported host tests, parity, benchmarks and sanitizers apply only to their stated exact heads and fixture sets.
- **NOT PROVEN:** target WCET, target RAM headroom, real audio ingress, active WebPlayer/firmware parity, physical FM-1 operation and target float32 parity.

## 6. Change-control statement

This matrix is documentation only. No product implementation or test source was changed. No PR was merged, rebased, cherry-picked, retargeted or updated. No firmware package was installed or flashed. No deployment, licence or stock firmware change was performed.
