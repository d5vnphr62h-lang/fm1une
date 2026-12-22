# FM1UNE native iOS host (Draft)

This folder contains the first native-host scaffold for the existing FM1UNE WebPlayer and its version-1 \`window.fm1MidiBridge\` contract.

## Architecture

- \`FM1UNEHost/\`: iOS app shell, WKWebView, restricted JavaScript message bridge and CoreMIDI transport.
- \`Shared/\`: platform-independent MIDI 1.0 channel-voice validator.
- \`Tests/\`: Swift Package tests for the shared validator.
- \`project.yml\`: XcodeGen project definition.

The app currently loads the pinned GitHub Pages origin:

\`https://d5vnphr62h-lang.github.io/fm1une/\`

The native bridge is injected only into the main frame at that HTTPS origin. Native message handling independently checks the main-frame origin. Other navigation is blocked. The microphone capture delegate prompts iOS for microphone permission and denies other media capture types.

## Build on macOS

Requirements: Xcode with an iOS SDK and Simulator runtime, Swift 5.9+, and XcodeGen.

\`\`\`sh
cd ios/NativeHost
swift test
xcodegen generate --spec project.yml
xcodebuild -project FM1UNEHost.xcodeproj \\
  -scheme FM1UNEHost \\
  -destination 'generic/platform=iOS Simulator' \\
  CODE_SIGNING_ALLOWED=NO build
\`\`\`

No signing profile is included. This scaffold is not yet a signed/installable IPA.

## MIDI transport behavior

- CoreMIDI enumerates input sources and output destinations.
- Each connected endpoint receives a random session-scoped routing ID.
- A separate opaque SHA-256-derived \`profileId\` is exposed for Auto Learn persistence. It is not a firmware-version identifier.
- The CoreMIDI connection reference identifies the source for every incoming packet. Two input endpoints therefore remain isolated even when they send the same pitch.
- Only validated MIDI 1.0 channel-voice messages are forwarded or sent. SysEx and system messages are rejected.
- MIDI callbacks do no DSP work; events are marshalled to the main queue before reaching WKWebView.
- Audio capture and DSP remain in the WebPlayer. This host does not configure AVAudioSession or perform audio processing.

## Important implementation boundary

This is an initial source scaffold, not a hardware-verified application. The CoreMIDI callback and packet APIs must pass the macOS Xcode build before any device testing. The physical FM-1 USB-C and BLE MIDI routes, disconnect/reconnect behavior, GarageBand routing and microphone coexistence remain unverified.

No firmware update, flashing, merge or deployment is part of this work.
