# Known limitations of prototype 0.1

- The browser page is a **control-surface and microphone-level prototype**. It does not yet detect fundamental frequency or produce pitch-corrected audio.
- Web MIDI is available only in supported browser/OS combinations and generally requires a secure context (HTTPS or localhost). iOS browser support must be verified on the target iPhone/iPad and OS release.
- The first MIDI output is selected automatically and all available inputs are listened to. Basic port-state refresh and handler cleanup are implemented, but explicit port selection, device identity matching, and multi-device arbitration are not.
- The browser prototype sends and accepts CC messages on MIDI channel 1 only. Channel selection is not implemented. Repeated identical inbound values are deduplicated per CC; robust origin-aware echo suppression is not implemented.
- MIDI CC values are an initial project proposal. The implemented subset and unimplemented proposals are listed in MIDI_PROTOCOL.md. DAW learn/automation behavior and GarageBand compatibility are unverified.
- BLE-MIDI is not implemented in this browser prototype. Web Bluetooth MIDI is not a portable iOS solution.
- The microphone meter requests microphone permission and does not route microphone audio to speakers. It is not a monitoring path. Start/stop resource cleanup is implemented, but target-device lifecycle testing remains necessary.
- The 27-key view is a logical FM-1 control visualization, not a verified physical note-to-button map.
