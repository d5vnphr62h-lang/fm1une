# FM1UNE iOS CoreMIDI bridge and router contract v1

Status: implementation candidate. A Swift/WKWebView/CoreMIDI host scaffold exists on separate Draft PR #38; it is not in `main` or this PR branch. This PR now includes an adapter for the scaffold's actual injected-object API. No physical iPhone or FM-1 hardware validation is claimed.

## 1. Why a native bridge is required

Web MIDI is not a dependable capability on iOS Safari or iOS Chrome. Both browsers use the iOS WebKit engine, and changing the browser brand does not add CoreMIDI access to a web page. The WebPlayer therefore uses this priority:

1. Native WKWebView CoreMIDI bridge, when the host injects `window.webkit.messageHandlers.fm1Midi`.
2. Standard Web MIDI (`navigator.requestMIDIAccess({sysex:false})`) where supported.
3. Explicit unavailable/permission/timeout status. The app must not claim MIDI is connected merely because the WebKit bridge object exists.

The adapter in `web-player/midi-bridge.js` normalizes native access and Web MIDI to the same MIDIInput/MIDIOutput-shaped surface used by the app. It does not itself grant CoreMIDI access: the iOS host must implement the message handler and CoreMIDI lifecycle.

## 2. Native host scaffold API (PR #38)

The native host scaffold in Draft PR #38 does **not** implement the raw `postMessage` envelope described in the legacy section below. It injects a version-1 object backed by `WKScriptMessageHandlerWithReply`:

- `window.fm1MidiBridge.version === 1`
- `requestAccess({sysex:false})` returns a Promise resolving to `{inputs, outputs}`.
- `send(portId, bytes)` returns a Promise that resolves after native `MIDISendEventList` succeeds or rejects with a native error.
- `setMessageHandler(callback)` registers incoming MIDI events shaped as `{portId, data, receivedTime}`.
- `setStateChangeHandler(callback)` registers endpoint changes shaped as `{action:"connected"|"disconnected", port:{id,name,manufacturer,type,state}}`.
- `close()` closes the native CoreMIDI session and unregisters callbacks.

The WebPlayer adapter detects this injected object before considering the legacy raw-message transport. It converts the host descriptors to input/output port maps, forwards input events, propagates asynchronous send failures, and updates port state on hot-plug events. The adapter only forwards three-byte channel-voice messages to the current app router; the Swift validator also understands valid two-byte Program Change and Channel Pressure messages, but those are not currently consumed by the FM1UNE app.

The native host currently supplies session-scoped opaque endpoint IDs and does not supply `groupId`. The WebPlayer must therefore use its single-output fallback when exactly one output exists. With multiple outputs and no verified pair identity, output selection remains deliberately unset; no `profileId` is repurposed as a pair ID.

The separate native host scaffold's CI passed on its recorded head `79d8b37a7b7027cc76ba58dc18b68bc2226bac4e` (Swift core tests and iOS Simulator build). That evidence is branch-specific and does not establish that the scaffold is integrated with the current WebPlayer until this adapter and host are validated together.
## 2. WKWebView message contract

Version is fixed at `1`. SysEx is disabled in this profile. Messages are JSON objects and all MIDI data values must be integers 0–255. The current FM1UNE control profile handles channel-voice messages only; do not forward audio or claim SysEx support.

### JavaScript to native

Access request:

```json
{"version":1,"type":"requestAccess","requestId":1,"sysex":false}
```

Output:

```json
{"version":1,"type":"send","portId":"coremidi-output-id","data":[176,22,80]}
```

Close:

```json
{"version":1,"type":"close"}
```

### Native to JavaScript

Access granted:

```json
{"version":1,"type":"accessGranted","requestId":1,"inputs":[{"id":"in-1","name":"FM-1 Input","manufacturer":"M-VAVE","groupId":"fm1-pair","state":"connected"}],"outputs":[{"id":"out-1","name":"FM-1 Output","manufacturer":"M-VAVE","groupId":"fm1-pair","state":"connected"}]}
```

Access denied:

```json
{"version":1,"type":"accessDenied","requestId":1,"reason":"denied"}
```

Incoming MIDI:

```json
{"version":1,"type":"midi","portId":"in-1","data":[144,60,100],"timeStamp":1234.5}
```

Port list change:

```json
{"version":1,"type":"portsChanged","inputs":[{"id":"in-1","name":"FM-1 Input","groupId":"fm1-pair","state":"disconnected"}],"outputs":[]}
```

Port IDs must be unique within the input or output collection and stable across app sessions where the CoreMIDI endpoint exposes a persistent unique ID. Use the CoreMIDI endpoint unique ID for native IDs; never generate a fresh random ID on each enumeration. `groupId` identifies the paired input/output endpoint when the host can establish that relationship. The router uses it only for exact-byte echo suppression; do not invent a shared group ID for unrelated endpoints.

## 3. Native host responsibilities

The iOS application hosting the page must:

- Register a `WKScriptMessageHandler` named `fm1Midi` before loading the WebPlayer.
- Restrict messages to the expected WebPlayer origin and validate version, type, request ID, port ID and byte ranges.
- Request/observe CoreMIDI endpoints and deliver permission/access results.
- Create a CoreMIDI input port and output port; connect/disconnect sources as endpoints change.
- Deliver incoming channel-voice MIDI to JavaScript using `window.fm1MidiBridge.receive(message)` on the WKWebView main thread.
- Translate outbound `send` messages into `MIDISend` calls using the selected output endpoint.
- Report disconnect/reconnect changes through `portsChanged`.
- Never evaluate arbitrary strings received from the page. Serialize a validated message to JSON and invoke the fixed receiver function with that data.
- Tear down CoreMIDI ports and the script handler when the view is destroyed.

### 3.1 Required native-side message validation

The origin restriction is a security boundary, not a convenience check. The host must enforce it before processing any message:

- Accept messages only from the main frame (`WKScriptMessage.frameInfo.isMainFrame`) and from the exact configured WebPlayer origin, including scheme, host and port. Reject opaque, file, unexpected or redirected origins unless explicitly configured as trusted.
- Install the handler only in the intended WebPlayer content world and remove it when that trusted page is no longer active. Do not treat possession of the handler name as authentication.
- Require a dictionary/object body, `version == 1`, and an exact allow-listed `type`. Reject unknown fields/types where practical; never coerce arbitrary objects or strings into commands.
- For `requestAccess`, require a positive integer request ID within the host's supported range and `sysex == false`. Return the same request ID exactly once.
- For `send`, require a non-empty string `portId` that identifies a currently connected output owned by this host. Require exactly three integer bytes: status 0x80–0xEF and both data bytes 0–127. Reject running status, system-common, system-realtime, SysEx, malformed lengths and unknown output IDs.
- For `close`, accept no payload beyond the version/type envelope and make cleanup idempotent.
- Apply bounded message sizes and reasonable send-rate limits. Do not allow the page to create arbitrary CoreMIDI endpoints or select an endpoint outside the enumerated output set.

Native-to-JavaScript input delivery must likewise be limited to a known connected input and exactly three valid channel-voice bytes. The JavaScript adapter currently tolerates one- or two-byte payloads at its transport boundary, but the router drops them; the native host must not rely on that downstream rejection as its validation layer.

The host must invoke only the fixed `fm1MidiBridge.receive` receiver with a safely serialized, validated message. Do not interpolate message content into JavaScript source. Validate the receiver's existence and execute on the WKWebView main thread; report delivery failures rather than silently treating them as successful MIDI transmission.

A minimal Swift host must own `MIDIClientRef`, `MIDIPortRef`, endpoint references and connection state. The JavaScript adapter is not a replacement for this host. The repository currently has no Xcode project or signed iOS wrapper, so native compilation, entitlements and device permission behavior remain open.

## 4. Router contract

`web-player/midi-router.js` normalizes MIDI from either transport and enforces:

- Note ownership key: source port + channel + note.
- A Note Off from one input cannot release a note held by another input.
- Duplicate Note On from the same source does not acquire a second logical note.
- Input disconnect synthesizes Note Off for every note owned by that input.
- Focus loss / page hiding can release all source-owned notes without pretending the ports disconnected.
- CC120–127 are channel-mode messages, never learned or mapped as ordinary continuous controls. CC120/123 additionally release notes owned by that source.
- Only valid channel-voice messages with 7-bit data bytes enter the app event path.
- Outbound echo suppression is limited to exact byte matches from an input whose `groupId` matches the output's `groupId`, within 120 ms. Unpaired endpoints are not guessed or globally suppressed.
- The WebPlayer selects the unique output whose `groupId` matches an available input. A lone output is accepted as an unambiguous fallback. When multiple outputs exist without a unique paired endpoint, the app leaves output unset rather than sending controls to an arbitrary device.
- A failed output write removes its pending echo token and propagates the error.

This is source-aware routing, not a full DAW arbitration protocol. It does not yet implement a global priority policy, state snapshot/resync handshake, clock/transport routing or SysEx.

## 5. Acceptance plan

### Host/software tests
- Native bridge access grant/denial and timeout.
- Native input event delivery and output byte forwarding.
- Port disconnect/reconnect notification.
- Source-isolated note ownership and disconnect Note Off cleanup.
- CC120–127 rejection and All Notes Off handling.
- Exact paired-port echo suppression and failed-send recovery.
- Host-side negative tests for wrong origin, non-main-frame messages, unknown message types, invalid request IDs, malformed byte arrays, unknown/disconnected output IDs, and oversized/rate-limited messages.
- MIDI Auto Learn is not present in the current `main` WebPlayer `app.js`; this bridge/router integration does not add or claim to preserve Auto Learn. If Auto Learn is reintroduced, add dedicated regression tests for learned CC mappings and source/channel filtering before claiming parity.

### Physical iOS / FM-1 tests
- Build and run the actual WKWebView/CoreMIDI host on a physical iPhone.
- Verify permission prompt and USB-C MIDI interface discovery.
- Confirm the FM-1 input and output appear with stable IDs and a shared pair ID only if justified by CoreMIDI endpoint topology.
- Verify Note On/Off, CC receive, CC transmit, disconnect/reconnect and no duplicate echo.
- Test screen lock/background/foreground and WebView recreation.
- Record iOS version, phone model, FM-1 firmware version, interface/cable and test logs.

No physical test is marked complete by passing Node/GitHub Actions tests.
