# Cross-project validation pointer - 2026-12-23

Full note: https://github.com/d5vnphr62h-lang/rs760-for-fm1/blob/notes/validation-2026-12-23/docs/validation-2026-12-23.md

Relevant here:
- Stock V16 CC map (FX CC70-93, CC7 master, CC11, CC121) and 8 parts / 20 voices / 64 steps are only referenced from the M-VAVE release notes in this repo, not read from the device.
- Not found in any repo (unconfirmed): V15 CC1 = filter type on FX channel; ratchets 1-4; V16 overwriting factory presets / empty banks after rollback.
- Encoder, button, MASTER and preset MIDI from stock V16 are still not captured. A raw MIDI capture is needed.
- The 20 stock voices do not apply to our engines (Moog55: 8, S-760 PCM core: 4).
- A single shared parameter table across Moog55, S-760 and FM1UNE conflicts with the profile-gated, separate mappings these repos require; share transport rules only.
