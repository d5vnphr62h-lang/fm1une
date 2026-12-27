# FM1UNE — Baseline and evidence register
**Review date:** 2026-12-27  
**Status:** Source/CI inventory; not an implementation or hardware authorization  
**Repository:** d5vnphr62h-lang/fm1une  
**Companion execution roadmap:** FM1UNE_FIRMWARE_FIRST_EXECUTION_ROADMAP_2026-12-27.md

## 1. Baseline identity

### Active architecture candidate

- PR: #24 — “Define firmware-first development and WebPlayer feature parity”
- PR state at review: OPEN, not merged; base is main.
- Branch: architecture/firmware-first-feature-parity-2026-12-20
- Latest observed PR head / branch HEAD: 27dd964ed5cc4afd0aa187b93b1c06c2e12ebbec
- Latest commit: “ci(bringup): fix tone profile staging newline”
- Main branch is not changed by this review.

The earlier source audit baseline de77bcc68ee777260e1408829d4042ff8a0327fa is not the current branch HEAD. Comparing de77… to 27dd… shows 43 commits ahead and 10 added files, all in the isolated bring-up workflow, CI probe app/configuration and architecture documentation. No portable DSP or WebPlayer production source files appear in that comparison. This is a useful scope observation, not proof that all runtime behaviour is unchanged across every intermediate commit.

### Documentation branch

This register is stored on the documentation branch:
docs/fm1une-firmware-conversion-roadmap-2026-12-27

It is intentionally separate from PR #24's architecture branch. It does not update main, merge PR #24 or modify implementation code.

## 2. Feature inventory

Evidence basis: current branch source/docs inspected, including firmware/README.md, docs/FEATURE_PARITY.md, Makefile, the firmware-first parity plan and the 27 December source audits.

| Feature / subsystem | Current disposition | Evidence status | Remaining work |
|---|---|---|---|
| Scale/key MIDI quantization | Portable C; WASM and firmware adapter call the shared core | SOURCE-READ; prior host/WASM parity claims documented | Re-run same-commit tests and bind to exact CI run |
| Absolute target-note pitch slew / retune | Portable C shared with WebPlayer WASM | SOURCE-READ; prior parity documented | Re-run and pin test evidence |
| Voicing confidence hysteresis / octave-jump guard | Portable C shared | SOURCE-READ; prior parity documented | Re-run fixtures and verify target numerical behaviour |
| Sequence timing, advance, tie/rest resolution | Portable C shared | SOURCE-READ; prior parity documented | Re-run host/WASM tests |
| YIN F0 estimator / candidate selection | JavaScript AudioWorklet only | SOURCE-READ; NOT AT PARITY | Port to portable C; agreed fixtures and C/WASM parity |
| Dual-head time-domain pitch shifter | Portable C shared; fixed 4096-float (16 KiB) state | SOURCE-READ; prior parity documented | Target memory/WCET/audio-quality proof |
| Input gain, 70 Hz HPF, gate/expander, compressor | Portable C shared | SOURCE-READ; prior parity documented | Target profiling and same-commit tests |
| Four-band EQ | Portable C shared | SOURCE-READ; prior parity documented | Target profiling and same-commit tests |
| Output gain / peak ceiling | WebPlayer-only legacy implementation | SOURCE-READ; NOT AT PARITY | Define firmware disposition and resource-safe implementation |
| Robot / telephone / feedback effects | WebPlayer-only legacy implementation | SOURCE-READ; NOT AT PARITY | Decide per-device disposition; profile only after base chain |
| Audio ingress, monitor, recording | Browser adapter exists; native FM-1 path not integrated | SOURCE-READ; TARGET-PENDING | Native USB Audio route, semantics, latency and failure tests |
| 27-key visual/physical controls | Browser surface exists; physical mapping not proven | SOURCE-READ; HARDWARE-PENDING | Verify actual key, encoder and button event map |
| Display | WebPlayer UI exists; isolated probe draws a diagnostic display | SOURCE-READ; probe target build only | Native product UI and physical display validation |
| Presets | WebPlayer model exists; target persistence not established | UNVERIFIED for native target | Internal storage schema, atomicity, integrity and recovery tests |
| Native PI32v2 FM Tune application | No integrated product target established by the reviewed scaffold | UNVERIFIED | Platform bring-up gate, then DSP/runtime integration |

The portable C runtime is a host-buildable scaffold, not a flashable FM-1 application. The F0 estimator remains browser-only. The target probe described below deliberately does not link dsp-core or Fm1FirmwareRuntime.

## 3. Runtime, memory and realtime findings

### Source-inspected findings

- The portable runtime is a mutable aggregate containing DSP and sequence state. The reviewed implementation does not itself establish a concurrent task/ISR ownership protocol.
- Treat the runtime as single-owner until a native task schedule and explicit command/snapshot exchange are implemented and verified.
- The pitch shifter has a fixed 4096-float state buffer: 16 KiB. It is not available as generic scratch memory while the shifter is live.
- Dynamics compressor processing includes log/power operations in the per-sample path.
- Active pitch shifting includes dual-head interpolation and trigonometric work.
- Four cascaded biquad sections run in the EQ path.
- The WebPlayer worklet recalculates EQ/dynamics coefficients at block frequency even when parameters are unchanged.
- Browser YIN currently executes synchronously in AudioWorklet processing. This is not an acceptable MCU audio-interrupt scheduling template.
- A 48 kHz / 128-frame interval (2.667 ms) is only a planning example; it is not a verified FM-1 DMA quantum.

### Target facts not yet established for the FM Tune product

- Actual target WCET and deadline margin for the FM Tune DSP chain.
- Actual available RAM after platform, stack and DMA reservations for the integrated product.
- Actual runtime clock/sample-rate configuration for the user's device.
- Physical USB Audio input/output behaviour, end-to-end latency and underrun behaviour with FM Tune DSP.
- Physical control/display behaviour of a product build.

Do not convert arithmetic estimates or source operation counts into hardware measurements.

## 4. Target bring-up evidence

### Successful isolated probe run

- Workflow: “FM-1 isolated target bring-up”
- Run ID: 52179445716
- Run number: 43
- Tested FM1UNE commit: 3d0d288df4862d4eed4e061b1247fa1e69d65cef
- Result: SUCCESS
- Job: “PI32v2 probe build and retained evidence”
- Artifact: fm1-target-bringup-evidence-52179445716
- Artifact digest: sha256:d029c65bbc5f077be548fb8c848e20fa64b48377e17b1c58a93682ff4a93e76e
- Artifact retention shown by GitHub: until 2027-01-26.

The successful run built the original isolated silence probe using the pinned fm1-base checkout and its BSP submodule, with the pinned JieLi/AC79 toolchain setup. It produced an ELF and diagnostic reports, passed the target helper-symbol check for __divdi3/__udivdi3 and validated the required size fields. The build log reports:
- image: 82,572 bytes;
- RAM code .ram_text: 3,716 of 32,768 bytes;
- .data + .bss: 27,716 of 98,304 bytes;
- pool: 69,124 of 344,064 bytes.

These are figures for the isolated probe profile only. They are not the FM Tune DSP/runtime memory budget and must not be used to claim that the full product fits.

The probe includes a minimal display/input monitor and a stereo render callback. It is explicitly not a product firmware candidate. The workflow excludes the .fwsc package, raw app image and update loader from the uploaded evidence and has no flash/install/release step.

### Probe limitations

The successful run proves target compile/link for that isolated probe at commit 3d0d288… only. It does not prove:
- physical boot or recovery;
- physical display/key/encoder operation;
- actual audio output or measured 440 Hz tone;
- USB Audio streaming, latency or full-duplex behaviour;
- FM Tune DSP integration, F0 tracking or pitch correction;
- target WCET for the FM Tune chain;
- physical RAM high-water or thermal stability;
- a flashable or installable product image.

### New two-profile workflow is not yet proven

After run 52179445716, PR #24 added a second, separate deterministic tone-probe profile in addition to the silence profile:
- 059c154f5f398e55e6a331c8123153c07f5cae56 — introduced separate silence/tone staging;
- 27dd964ed5cc4afd0aa187b93b1c06c2e12ebbec — corrected the staging newline escape.

The run for the intermediate commit was cancelled. No successful workflow run was found for latest HEAD 27dd964… at the time of this review. Therefore the two-profile workflow is SOURCE-READ but UNVERIFIED by CI. The earlier successful single-profile run must not be presented as proof of the new two-profile workflow.

## 5. CI evidence at the previous exact candidate

At commit 3d0d288df4862d4eed4e061b1247fa1e69d65cef, the following PR checks completed successfully:

| Workflow | Run ID | Result | Scope |
|---|---:|---|---|
| FM-1 isolated target bring-up | 52179449154 | SUCCESS | One isolated PI32v2 probe profile |
| FM1U WebPlayer checks | 52179449132 | SUCCESS | web-and-dsp-tests job |
| FM1U WebPlayer CI | 52179449169 | SUCCESS | webplayer job |
| CodeQL security and static analysis | 52179449217 | SUCCESS | JavaScript/TypeScript and C/C++ analysis |

These results are tied to 3d0d288… and are not same-commit proof for latest HEAD 27dd964…. The two intervening commits modify the bring-up workflow, not the portable DSP implementation, but test evidence still needs to be rerun on the latest HEAD before it can be labelled current-baseline CI proof.

## 6. Baseline gates

| Gate | Current state | Reason |
|---|---|---|
| A1 — exact branch/HEAD pinned | COMPLETE for this review | PR #24 branch HEAD 27dd964… |
| A2 — feature inventory | PARTIAL | Major feature dispositions captured; detailed parameter-by-parameter registry remains |
| A3 — runtime ownership | PARTIAL | Single-owner architecture identified; native task/queue implementation and proof absent |
| A4 — evidence register | PARTIAL | Existing evidence consolidated here; more exact test/fixture links and same-HEAD runs required |
| B0 — isolated target compile/link | PROVEN for older single-profile probe only | Run 52179445716 on 3d0d288… |
| B1 — new silence + tone profiles | PENDING | Latest workflow HEAD has no successful CI run yet |
| B2 — physical audio route | HARDWARE-PENDING | No physical FM-1 run recorded |
| C0 — portable YIN/F0 | NOT IMPLEMENTED | Current estimator is browser JavaScript |
| D0 — integrated FM Tune target | NOT IMPLEMENTED | Probe intentionally excludes product DSP/runtime |

## 7. Immediate next actions

1. Re-run the latest PR #24 checks on exact HEAD 27dd964… and capture run IDs. Do not rely on the older 3d0d288… checks as current-head proof.
2. Confirm both isolated silence and tone profiles compile and that their retained evidence/manifests identify the same source, fm1-base, BSP and toolchain pins.
3. Keep the target probe isolated. Do not import FM Tune DSP into the probe merely to make the probe look more product-like.
4. Complete A2/A4 with a parameter-level feature registry and exact fixture/test inventory.
5. Start C only after baseline fixtures and expected outcomes are pinned, with YIN/F0 portable C as the principal missing DSP capability.

## 8. Governance

This register is documentation and source/CI evidence only. It does not authorize implementation changes, branch creation/switching, PR merge, main changes, firmware flashing, deployment, release, stock firmware modification or license changes. No physical hardware test is claimed.
