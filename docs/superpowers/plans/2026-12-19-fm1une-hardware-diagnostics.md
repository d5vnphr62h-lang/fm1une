# FM1UNE Hardware Diagnostics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read-only, time-bounded diagnostic for browser transport capabilities and incoming MIDI traffic from the physical FM-1.

**Architecture:** Reuse the webplayer's existing Web MIDI session and input callback. The diagnostics console receives a read-only port snapshot and observes messages after the normal app handler; it never opens a competing MIDI session or sends MIDI data.

**Tech Stack:** Browser JavaScript ES modules, Web MIDI API, WebUSB/Web Bluetooth capability detection, Node.js built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-19-fm1une-hardware-diagnostics-design.md`

## Global Constraints

- Preserve the existing FM1UNE architecture and iOS Safari audio-only fallback.
- Do not infer Web MIDI from USB-C cable presence.
- Do not request USB or Bluetooth pairing permissions.
- Do not send MIDI messages during diagnostics.
- Keep stock FM-1 firmware mappings distinct from app-defined CC mappings.
- Do not change firmware, presets, licenses, or hardware state.
- Keep PR #9 unmerged; stack this work on its branch.

## Review Focus

- Web MIDI unavailable (iOS Safari): clear unsupported result and no exception.
- Web MIDI permission denied: precise permission result; no false connected state.
- API present but no ports: report zero ports distinctly from unsupported API.
- MIDI messages on non-channel-1 inputs: observe all channels diagnostically while leaving the app's existing channel filter intact.
- Monitor stop/unmount while active: no lingering timer or event observation.

---

### Task 1: Diagnostic transport helpers and tests

**Files:**
- Modify: `web-player/fm1-diag-console.js`
- Test: `web-player/tests/diag-console.test.mjs`

**Interfaces:**
- Export pure helper `inspectHardwareCapabilities({ secureContext, midi, usb, bluetooth })`.
- Export pure helper `summarizeMidiMessage(data)`.
- The helpers return serializable diagnostic records and do not access browser globals.

- [ ] Write tests for unavailable/present APIs and Note On/Off/CC/other status classification.
- [ ] Run the test and confirm it fails because helpers are absent.
- [ ] Implement the minimal pure helpers.
- [ ] Run the focused test and confirm it passes.

### Task 2: Reuse the app's existing MIDI session

**Files:**
- Modify: `web-player/app.js`
- Modify: `web-player/fm1-diag-console.js`
- Test: `web-player/tests/diag-console.test.mjs`

**Interfaces:**
- Add a read-only `getMidiSnapshot()` closure to the diagnostic controller with `supported`, `state`, `inputs`, and `outputs`.
- Pass the existing `connectMidi` function into the diagnostic controller.
- In the existing `onMidiMessage(event)`, notify `window.fm1DiagConsole?.observeMidiMessage(event)` without altering normal event handling.

- [ ] Add failing tests for empty and populated port snapshots and safe no-API behavior.
- [ ] Verify RED.
- [ ] Add controller callbacks and capability/MIDI port buttons.
- [ ] Verify GREEN.

### Task 3: Bounded incoming MIDI monitor

**Files:**
- Modify: `web-player/fm1-diag-console.js`
- Test: `web-player/tests/diag-console.test.mjs`

**Interfaces:**
- `startMidiMonitor(durationMs = 10000)`
- `stopMidiMonitor(reason = 'manual')`
- `observeMidiMessage(event)`
- Maximum sample size: 12 events; counters remain complete for the active window.
- Monitor must be opt-in and must never call `send()`.

- [ ] Add tests for event counts, sample bound, timeout and manual stop.
- [ ] Verify RED.
- [ ] Implement the monitor with one owned timeout and cleanup.
- [ ] Verify GREEN.

### Task 4: Audio endpoint inventory and selected-input capture

**Files:**
- Modify: `web-player/fm1-diag-console.js`
- Modify: `web-player/app.js`
- Test: `web-player/tests/hardware-diagnostics.test.mjs`

**Interfaces:**
- Export pure helper `summarizeAudioDevices(devices)` returning only human-readable input/output labels.
- Export pure helper `buildAudioInputConstraints(deviceId)`; a selected ID must be passed as `{ deviceId: { exact: id } }`.
- Add `checkAudioDevices()` with no permission request.
- `testMic()` uses the selected app input; it must not silently fall back to the system microphone when a specific input is selected.

- [ ] Add failing tests for audio input/output enumeration and exact selected-device constraints.
- [ ] Verify RED.
- [ ] Implement inventory and selected-input capture.
- [ ] Verify GREEN.

### Task 5: UI, CI and documentation

**Files:**
- Modify: `web-player/fm1-diag-console.js`
- Modify: `.github/workflows/ci.yml`
- Modify: `.github/workflows/pages.yml`
- Modify: `docs/IOS_DIAGNOSTICS.md`
- Test: `web-player/tests/diag-console.test.mjs`

- [ ] Add buttons for API report, Connect MIDI, Listen 10s and Stop.
- [ ] Add the new test command to CI and Pages workflows.
- [ ] Document that iOS Safari has no Web MIDI and that API presence is not proof of device connectivity.
- [ ] Run the full relevant web/DSP test suite, syntax checks and workflow checks.
- [ ] Open a draft PR stacked on PR #9; do not merge.
