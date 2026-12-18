# Known limitations of prototype 0.1

- The browser page is a **control-surface and microphone-level prototype**. It does not yet detect fundamental frequency or produce pitch-corrected audio.
- Web MIDI is available only in supported browser/OS combinations and generally requires a secure context (HTTPS or localhost). iOS browser support must be verified on the target iPhone/iPad and OS release.
- The first MIDI output is selected automatically; production code needs explicit port selection, reconnect handling, channel configuration, and device identity matching.
- MIDI CC values are an initial proposal. DAW learn/automation behavior and GarageBand compatibility are unverified.
- BLE-MIDI is not implemented in this browser prototype. Web Bluetooth MIDI is not a portable iOS solution.
- The microphone meter requests microphone permission and does not route microphone audio to speakers. It is not a monitoring path.
- The 27-key view is a logical FM-1 control visualization, not a verified physical note-to-button map.
