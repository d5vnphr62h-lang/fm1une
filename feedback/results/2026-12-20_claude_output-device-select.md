# Uitgangskeuze naar de FM-1 (Claude, 2026-12-20 17:30) — gestart
Opdracht eigenaar: "Uitgangskeuze naar de FM1". Gelezen als: audio-uitgang (setSinkId) kiesbaar in de webplayer.
Let op (docs PR #21): BLE-MIDI draagt geen audio; de USB-C-splitter is niet gevalideerd als audio-pad. De FM-1 verschijnt alleen als uitgang als hij zelf als USB-/Bluetooth-audioapparaat door het toestel wordt gezien (⬜ onbekend).
Status: 🟢 klaar, zie hieronder.

## Resultaat
Branch `claude/pr20-output-device` (ba0577c, gestapeld op `claude/pr20-monitor-status-rx-meter` = PR #20 + status/RX/dB-meter). Patch: `feedback/patches/pr20/0003-…`.
- Nieuwe OUTPUT-keuzelijst vervangt de vaste "OS ROUTE"-tekst; `AudioContext.setSinkId`, FM-1-labels bovenaan, standaard = systeem.
- Valt terug op systeemuitgang als de browser het niet kan (iOS Safari: lijst uitgeschakeld, "OS ROUTE") of als het gekozen apparaat verdwijnt of geweigerd wordt; status en DIAG (`OUTPUT_SINK`) melden dat.
- Nieuwe pure module `output-device-select.mjs` + test (3/3); CI-stappen toegevoegd.
Bewijs: 🟢 syntax, `make test` 0, 10 JS-testbestanden 0 fail (wasm-tests ⬜ SKIP). ⬜ Niet op toestel geprobeerd. ⬜ Dispatch in app.js (select, devicechange) heeft geen eigen test.
Beperking (🔵 docs PR #21): BLE-MIDI draagt geen audio. De FM-1 staat alleen in de lijst als Android/Chrome hem als audio-uitgang ziet (USB-audio of Bluetooth-audio). Dat is voor deze FM-1 niet bevestigd; de USB-C-splitter is niet gevalideerd als audiopad. Apparaatnamen zijn pas zichtbaar nadat microfoontoestemming is gegeven.
