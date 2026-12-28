# FM1UNE — WebPlayer-to-firmware transfer audit proposal

**Date:** 2026-12-28  
**Status:** DESIGN PROPOSAL / audit plan only. No implementation, parity approval, target certification or hardware validation.  
**Scope:** FM Tune / FM1UNE only.

## 1. Finding and interpretation

FM1UNE's WebPlayer is a valuable source of feature discovery, DSP experimentation, reference behavior, host diagnostics and regression fixtures. It is not a one-to-one firmware blueprint.

The firmware-first direction established on 2026-12-27 makes the real FM-1 firmware the primary product and behavioral authority. The WebPlayer must emulate validated firmware contracts; it must not independently define product behavior or force browser-specific architecture into firmware.

This qualifies earlier wording in FIRMWARE_FIRST_FEATURE_PARITY_PLAN.md that calls the WebPlayer a “functional reference implementation”. Read that as a feature/history and behavioral reference, not as the authoritative implementation architecture or a code-port target. The parity invariant remains useful: every user-visible feature needs an explicit firmware disposition. It does not require identical code or identical layouts.

## 2. Transfer categories

Every WebPlayer module and feature should be classified separately:

1. **Portable behavior/algorithm:** mathematically defined DSP or state logic that can be independently built and tested in portable C.
2. **Portable source, target review required:** C code that still has assumptions about floating-point behavior, libm, integer width, allocation, alignment, memory size or compiler helpers.
3. **Firmware adapter required:** browser audio, MIDI, input, timing, storage, lifecycle or UI code that needs a native FM-1 implementation.
4. **Host-only capability:** browser file selection, WebAudio visualization, browser diagnostics, mobile/desktop convenience and functions that depend on browser permissions or APIs.
5. **Unresolved/hardware-dependent:** physical audio ingress, exact hardware control events, transport behavior, target timing and memory fit without sufficient evidence.

Do not classify a module as portable solely because it is JavaScript-independent or written in C. Do not classify it as firmware-ready solely because a host/WASM test passes.

## 3. FM1UNE-specific transfer checks

### DSP and numerical behavior
- Compare C and WebPlayer behavior using shared deterministic fixtures and explicit tolerances.
- Verify float/Float32 semantics, rounding, saturation, denormal handling, integer widths and generated compiler helpers on the exact target toolchain.
- Review double, libm and expensive helper dependencies; target compile/link must prove the selected implementation is viable.
- Keep pitch detection, correction, dynamics, EQ, pitch shifting and metering as separately measured blocks. Do not infer the feasibility of the complete chain from isolated host tests.
- Record algorithmic latency, buffering, lookahead and state-reset semantics, not just output similarity.

### Audio execution and ingress
- Replace WebAudio graph/callback assumptions with the actual FM-1 audio route and app callback contract.
- Verify physical audio input separately from USB computer playback. A browser microphone stream or USB playback route is not proof of an onboard analog input path.
- Measure worst-case work against the actual DMA/audio block deadline; host throughput and average load are insufficient.
- Keep file operations, UI work, logging, transport parsing and unbounded control draining outside the real-time callback.

### Runtime ownership and concurrency
- Use the FM1UNE-specific ownership and input/event audits as starting evidence, not as universal FM-1 guarantees.
- Establish one explicit owner for the mutable Fm1FirmwareRuntime and each DSP workspace.
- Separate coalescible latest-value parameter snapshots from ordered Note On/Off, panic, transport and lifecycle events.
- Prove producer/consumer counts, queue capacity, overflow visibility, ordering and recovery for every physical/MIDI source.
- Do not infer that browser workers, JS message queues or postMessage semantics can be copied into firmware.

### Physical interface and host integration
- Map every physical button, encoder and all 27 keys to a defined semantic action or parameter and test it on the device.
- The 240×240 display may use pages and focus navigation, but every firmware-supported function needs a discoverable access path.
- Treat Web MIDI availability, native iOS/CoreMIDI bridging, BLE and USB as distinct host/transport lanes.
- Preserve source identity, session generation, note ownership, echo prevention and reconnect/RESYNC semantics across adapters.

## 4. Required per-feature audit record

For each WebPlayer feature, add a row with: feature/behavior; WebPlayer implementation and browser-only dependencies; firmware disposition (portable, adapted, host-only, deferred, unsupported or unresolved); shared contract; firmware implementation; CPU/WCET, RAM, stack, DMA, buffers and latency; physical screen/button/encoder/key path; tests; exact commit/evidence class; open risks.

No feature should be marked “firmware complete” based only on WebPlayer behavior or host CI.

## 5. Known FM1UNE evidence boundaries

Existing audits identify target-specific constraints that must remain part of the transfer review: pinned fm1-base/Felucca revisions; app_render() execution context; CPU0 ownership and callback deadline; platform input/MIDI queue loss semantics; RAM/linker placement; CPU1 mailbox limitations; and unresolved physical audio-input questions.

These facts apply to the inspected FM1UNE candidate and pinned platform/BSP only. Recheck them when source, BSP, toolchain, feature flags or target configuration changes.

## 6. Acceptance sequence proposal

1. Freeze the current WebPlayer feature/behavior inventory at an exact commit.
2. Extract behavior contracts and deterministic fixtures without importing browser implementation assumptions.
3. Complete the feature-by-feature portability/disposition matrix.
4. Build and test portable C logic on the host.
5. Run exact FM-1 target compile/link and inspect ELF, map, helper calls and memory.
6. Measure complete audio-chain WCET, memory and latency on target.
7. Test all physical controls, audio paths and MIDI transports on actual hardware.
8. Update the WebPlayer to emulate accepted firmware behavior and run differential tests.

## 7. Explicit non-claims

This proposal does not claim that all WebPlayer code must be discarded, that all features can fit in firmware, that the existing portable C core is flash-ready, or that hardware acceptance has occurred. It does not authorize code, PR, branch, merge, firmware or license changes.
