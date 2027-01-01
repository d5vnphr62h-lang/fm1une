# F1 / F2 UI registry and firmware integration gap audit

Date: 2027-01-01  
Base: `main` at `5234384030888fe8ec7c127a6da5972d382341a0`  
Status: source-backed audit; no hardware map or parameter semantics frozen

## Executive finding

PR #72 adds a useful portable UI state machine, but it does not yet connect that controller to an authoritative FM Tune parameter registry or to a firmware service/runtime. Its test fixture contains a synthetic 20-entry parameter list and 11 page descriptors. Those values are test inputs, not a product registry. Treating them as the final registry would freeze unapproved ranges, defaults, labels and availability.

The current `main` branch contains a portable audio input adapter and firmware runtime. It does not contain the MIDI router, UI controller, native iOS host or a shared machine-readable parameter/state registry. Those capabilities currently exist only in separate Draft PR candidates or as design requirements. This distinction must remain explicit.

## Evidence inspected

- `docs/FUTURE_FEATURE_ROADMAP.md`: shared parameter contract is explicitly proposed, not frozen; it requires stable symbolic IDs, units, ranges, defaults and versioning.
- `docs/architecture/FIRMWARE_FIRST_FEATURE_PARITY_PLAN.md`: F2 requires a single parameter/state registry with stable IDs, range, units, defaults, persistence, ownership, availability, MIDI mapping and UI metadata; F3 requires verified HAL wiring.
- `docs/architecture/F1_FEATURE_ACCESS_AND_CONTROL_DISCOVERABILITY_AUDIT.md`: lists 11 WebPlayer areas (HOME, PITCH, INPUT, ENV, EQ, FX, ECHO/LFO, SCALE, MIDI, ARP, SEQ), requires all features to have explicit availability and a physical access route, and states physical controls remain unverified.
- Current `main` tree: `firmware/portable/fm1_audio_input.*` and `firmware/portable/fm1_firmware_runtime.*` are present. No `fm1_ui_controller.*`, `fm1_midi_router.*`, native host, or parameter-registry source is present.
- Draft PR #72: adds `fm1_ui_controller.*` and tests. The test file defines local `params[]`, `pages[]`, and a `registry` fixture. It tests controller mechanics, not the final product parameter definitions or a real service adapter.
- Draft PR #70: contains a portable MIDI router and pitch-profile candidate, but it is a separate stacked candidate based on the PR #68 integration history. It is not part of `main`.

## Confirmed gaps

### G1 — No authoritative parameter registry

The current-main source does not define a central registry that both firmware and WebPlayer consume. PR #72 accepts a registry descriptor at initialization, but no production registry provider is supplied. Its 20 test parameters use local numeric IDs, generic 0–127 ranges and placeholder defaults. Those are sufficient for state-machine tests only.

**Consequence:** do not wire the controller to DSP using those fixture values. Doing so would turn a test scaffold into an accidental API and could create incorrect units, bounds, defaults or persistence semantics.

### G2 — Page/slot layout is not frozen against feature inventory

The controller test fixture maps 11 pages and four knob slots. The F1 audit identifies a broader feature inventory, including distinct ECHO/LFO and independent MIDI IN/OUT status. The controller's page count and knob bindings are not yet proven to cover every feature, host-only capability or unavailable state.

**Consequence:** page navigation passing does not prove F1 discoverability or parity. A generated/validated page-access matrix is still required.

### G3 — Service adapter and state synchronization are absent

The controller emits abstract actions and waits for correlated service results. Current `main` has no production adapter that:
- validates and applies parameter writes to the firmware runtime;
- returns authoritative values after acceptance/completion;
- exposes a full state snapshot with schema version and revision;
- rejects stale generation/revision updates;
- implements RESYNC and no-echo behavior;
- persists presets safely.

**Consequence:** controller unit tests prove state-machine behavior only. They do not prove that a physical control or WebPlayer control changes DSP state or that UI state reconciles after reconnect.

### G4 — Physical event mapping is deliberately unknown

The F1 audit explicitly says physical encoder/button/key event IDs and display HAL are not verified. The portable controller correctly models semantic events but must not be assigned guessed hardware IDs. All 27 musical keys must remain musical input.

**Consequence:** no physical FM-1 mapping can be claimed from the portable controller test.

### G5 — MIDI integration remains a separate candidate

PR #70 implements portable parsing, ownership and channel-aware cleanup. It is not merged into `main`, and it is stacked on PR #68. The firmware USB/BLE HAL, endpoint identity, transport timing and physical IN/OUT acceptance remain separate work.

**Consequence:** the controller registry work must not assume MIDI endpoint selection is already available in the base runtime.

### G6 — Preset semantics need one authoritative source

The F1 audit documents 12 factory + 4 user slots in the current WebPlayer. PR #72's tests include a slot policy, but no shared serialization/storage implementation exists on current `main`. A controller test that blocks factory-slot saves does not prove round-trip compatibility, power-safe storage or device persistence.

**Consequence:** keep save/load actions behind a service contract until slot layout, schema, persistence and recovery semantics are frozen.

## Required next implementation sequence

1. **F1 freeze:** derive a machine-readable feature inventory from the current WebPlayer and the F1 audit. Every feature must be marked `firmware`, `host-required`, `not-implemented`, or `hardware-unverified`, with evidence and a user access route.
2. **Registry proposal:** define stable semantic IDs and parameter metadata (type, units, min/max, step, default, owner, persistence, availability, safe-update policy, MIDI mapping version, UI grouping/label). Keep this as a reviewable proposal until product semantics are approved.
3. **Parity validation:** add a script/test that checks the registry against WebPlayer control bindings, DSP setter contracts and controller page descriptors. Fail on missing, duplicate or unclassified entries.
4. **Service contract:** specify parameter-set acknowledgement, authoritative snapshot, monotonically increasing revision, connection generation, RESYNC and no-echo semantics before connecting the controller.
5. **Portable adapter:** implement and test the service adapter only after the registry and service contract are reviewable. Do not bind physical IDs.
6. **Hardware mapping:** defer physical controls, TFT rendering, USB/BLE HAL and storage until F0 hardware identity/recovery evidence and vendor interface details are verified.

## Acceptance criteria before claiming F1/F2 UI integration

- One source of truth for all parameter IDs and metadata.
- Every WebPlayer feature has an explicit firmware disposition and a reachable/visible status.
- Every controller page/knob binding resolves to a valid registry entry or an explicitly unavailable action.
- Registry values are validated at compile/test time; no placeholder 0–127 assumptions unless the actual parameter contract specifies them.
- Parameter writes update confirmed UI state only from authoritative service results.
- Snapshots and incremental updates are versioned, generation-safe and revision-safe.
- Reconnect causes explicit resynchronization; stale updates cannot overwrite current state.
- Preset load/save uses the same schema and slot policy across WebPlayer and firmware.
- No guessed physical event IDs; 27 keys remain musical input.
- Native host and MIDI transport status are represented separately from audio status.

## Scope and non-claims

This audit does not change firmware runtime behavior, DSP, MIDI routing, WebPlayer UI, hardware mappings, preset storage or licenses. It does not authorize merge, flash, release or deployment. It does not claim F0 hardware validation, F1 completion, F2 completion, USB/BLE physical validation or GarageBand acceptance.

The purpose is to prevent PR #72's test fixture from becoming an accidental production registry and to make the next implementation step evidence-driven.
