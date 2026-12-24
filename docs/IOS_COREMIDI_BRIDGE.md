# iOS CoreMIDI bridge — implementation contract

Status: version-1 JavaScript adapter is implemented in the WebPlayer. An initial Swift/WKWebView/CoreMIDI host scaffold is now present under `ios/NativeHost/`; macOS build and physical-device validation are pending.

## Why a bridge is required

FM1UNE currently calls `navigator.requestMIDIAccess()`. Safari on iOS does not implement Web MIDI, and installing Chrome or another ordinary browser on iPhone does not add the missing WebKit API. Audio capture, AudioWorklet and the FM1UNE DSP can still run in a supported iOS browser; MIDI hardware enumeration and message I/O are the separate missing capability.

The webplayer must feature-detect the API. It must not infer support from the browser brand, and it must not pretend that a missing API is a permission denial.

## Recommended architecture

Ship an optional, dedicated iOS host app containing a WKWebView and a small Swift adapter backed by CoreMIDI. The first scaffold and its macOS CI definition are tracked separately under `ios/NativeHost/`. Keep the webplayer and DSP as web assets. The host app supplies a narrowly scoped bridge; the webplayer consumes a transport adapter with the same normalized port/message semantics as its Web MIDI path.

Do not globally monkey-patch `navigator.requestMIDIAccess` in the first implementation. A project-owned `window.fm1MidiBridge` contract is easier to version, audit and test, and avoids pretending that a partial bridge implements the entire Web MIDI standard.

### JavaScript-facing bridge surface

The host injects a versioned object only for the trusted FM1UNE origin:

- `version`: integer protocol version, initially 1.
- `requestAccess({sysex:false})`: resolves with input/output port descriptors and rejects with stable error codes.
- `send(portId, bytes)`: sends one validated MIDI message to a selected output.
- `setMessageHandler(callback)`: registers incoming MIDI delivery.
- `setStateChangeHandler(callback)`: reports endpoint add/remove/state changes.
- `close()`: unregisters callbacks and closes the logical session.

Each port descriptor contains `id`, `name`, `manufacturer` when available, `type` (input/output), and `state`. `id` is an opaque live-session routing identifier and may change after a host restart or endpoint re-enumeration. An optional `profileId` is a stable, opaque hardware identity for persisted Auto Learn profiles; derive it from CoreMIDI identity metadata without exposing raw endpoint identifiers. If a trustworthy stable identity is unavailable, omit `profileId` and let the webplayer use its legacy name fallback. A profile identity is not a firmware-version claim: firmware-specific mapping still requires verified observed MIDI traces. Each incoming message contains `portId`, raw MIDI bytes, and a monotonic receive timestamp. The web adapter resolves `portId` to a live port object and dispatches the same normalized event shape used by the current MIDI router.

The first version supports MIDI 1.0 channel voice messages only. SysEx is disabled. Validate message length/status and port identity on both sides; do not accept arbitrary JavaScript or URL commands from page content.

## Native implementation responsibilities

1. Enumerate CoreMIDI sources and destinations; expose stable session-scoped IDs and human-readable names.
2. Receive source packets and forward bytes plus timestamps to the WKWebView without doing DSP work on the main thread.
3. Send validated MIDI bytes through the selected CoreMIDI destination.
4. Surface permission, unavailable-device, disconnect and reconnect states distinctly.
5. On source disconnect or host backgrounding, release notes owned by that source and clear stale learn sessions.
6. On reconnect, re-enumerate ports and require explicit resynchronization; never silently reuse a stale endpoint ID.
7. Keep audio session configuration separate from MIDI transport. The host must preserve the tested microphone/AudioWorklet route and avoid unexpected speaker/receiver routing changes.

USB-C class-compliant USB-MIDI devices and Bluetooth MIDI endpoints should be enumerated through CoreMIDI when iOS recognizes them. This is a hardware acceptance item, not an assumption: test the actual FM-1 over USB-C and BLE on the target iPhone/iOS version.

## Security and lifecycle

- Load only the pinned FM1UNE application origin or a bundled, integrity-checked app build while the bridge is enabled.
- Disable bridge injection for arbitrary external navigation.
- No SysEx, firmware update, flashing or device configuration in v1.
- Do not expose raw CoreMIDI endpoint identifiers outside the host session.
- Handle app background/foreground, WKWebView reload, permission denial and cable/BLE disconnect.
- Never perform CoreMIDI enumeration, logging or JavaScript evaluation from the audio render callback.

## Acceptance tests

### JavaScript tests
- Native bridge available: selected native transport is used and Web MIDI is not also opened (no duplicate events).
- Bridge absent + Web MIDI available: standard Web MIDI path remains unchanged.
- Bridge absent + iPhone/iPad user agent: UI explains that a native MIDI bridge is required.
- Bridge absent + desktop/Android environment: generic Web MIDI unavailable message is shown.
- Permission denied, disconnected source and disconnected destination produce distinct states.
- Incoming Note On/Off retain source-port ownership even when two inputs send the same note; disconnect releases only notes owned by that live port.
- Persistent Auto Learn profile identity is separate from the live session port ID; reconnecting endpoints do not silently inherit another endpoint's held-note state.
- JavaScript validates complete MIDI 1.0 channel-voice message lengths/status/data bytes and rejects SysEx/system messages in v1.
- Incoming CC is applied without echoing the same message back to its source.
- 27 on-screen keys continue to emit only Note On/Off; no key is repurposed for MIDI Learn.

### Physical acceptance
- iPhone Safari and Chrome: microphone audio and DSP remain operational without MIDI; UI reports bridge requirement.
- Native host + FM-1 USB-C: enumerate, Note On/Off, four-encoder Auto Learn, parameter feedback and disconnect cleanup.
- Native host + FM-1 BLE MIDI: same tests plus reconnect and timing checks.
- GarageBand routing is tested separately. MIDI control transport does not carry microphone audio.

## Explicit non-goals

- No claim that EU alternative browser-engine entitlements make ordinary iOS Chrome Web MIDI-capable.
- No dependency on a third-party browser extension or undocumented browser injection.
- No change to the FM-1's stock firmware or its MIDI map.
- No change to the 27-key musical-input contract.

## Platform references

- Apple Core MIDI framework: https://developer.apple.com/documentation/coremidi
- Apple MIDI Services and endpoint model: https://developer.apple.com/documentation/coremidi/midi-services
- Apple WKWebView: https://developer.apple.com/documentation/webkit/wkwebview
- Apple WKScriptMessageHandler: https://developer.apple.com/documentation/webkit/wkscriptmessagehandler
- Apple WKUserContentController: https://developer.apple.com/documentation/webkit/wkusercontentcontroller

These APIs support the proposed host/bridge architecture; their availability does not itself verify FM-1 USB-C or BLE compatibility. That still requires testing on the target iPhone and iOS build.
