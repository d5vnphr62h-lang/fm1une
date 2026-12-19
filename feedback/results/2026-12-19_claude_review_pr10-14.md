# Claude — review PR #10 t/m #14 (2026-12-19)

"10 t/m 14" = pull requests in fm1une (geen aparte repo's). Bewijs: 🟢 uitgevoerd · 🔵 alleen gelezen · ⬜ niet gedaan.
Niets hieronder is op een iPhone of echte FM-1 getest.

## Overzicht en wat ik uitvoerde
| PR | Inhoud | Mijn controle |
|---|---|---|
| #10 | iOS audio-sessie/route-diagnostiek (1 bestand) | 🔵 alleen diffstat; later opgegaan in #12 → ⬜ geen diepe review |
| #11 | Web MIDI-adapter, RemoteFM1-profiel, master-CC kanaal 15, iOS MIDIWeb-doc | 🟢 `node --check app.js`; adapter-tests 9/10 → **1 faalt** (zie F1); met mijn patch 10/10 |
| #12 | Hardware-diagnostiek (USB/BT-capabilityinfo, input-RMS-test), CI-evidence | 🟢 app.js-syntax; diag-console-ui 1/1, diag-console 4/4, feature-parity 3/3, hardware-diagnostics 6/6 |
| #13 | Gedeelde detector, robot/telefoon-modi, worklet herschreven, 13+3 presetslots | 🟢 via #14 |
| #14 | Stapelt op #13 + YIN-fixes (bereikgrenzen, normalisatie vanaf lag 1, sample-rate-contract) | 🟢 `make clean test` exit 0 (pitch, shifter, dynamics, EQ, de-esser, character, detector, sequence, wasm-ABI, firmware-runtime); ⬜ `wasm-parity` en `f0-detector` JS-tests: hier geen `emcc`, `fm1-dsp.wasm` ontbreekt (ENOENT) — CI bouwt het (🔵 pages.yml) |

## Bevindingen

**F1 — Medium — PR #11 — verouderde test (🟢 gereproduceerd + gefixt)**
`RemoteFM1 profile decodes 27 keys…` stuurt master-CC 7/39 op kanaal 16 (`0xbf`), maar commit `de1e705` beperkt master terecht tot kanaal 15
(zoals `docs/FM1UNE_MIDI_ADAPTER.md` zegt). Test dus `undefined` i.p.v. 0,5000. Fix: `0xbf`→`0xbe` op 2 regels.
Patch: `feedback/patches/pr11-fix-master-cc-test-channel.patch` (🟢 test daarna 10/10). Reden dat CI dit niet ving: onbekend (⬜).

**F2 — High — #14 — iOS-microfoonstart (🔵 code gelezen, hypothese, ⬜ niet op toestel)**
`startAudio()` doet: `await stopAudio()` → `new AudioContext` → `await loadSharedDspModule()` (netwerk-fetch + compile) → `await addModule` →
`await getUserMedia` (permissieprompt) → pas dan `audioContext.resume()`. WebKit kan een context "suspended" laten als `resume()` niet
in de gebruikersactie wordt gestart, en #13 voegt een extra netwerk-await toe. Voorgestelde volgorde (geen patch: ik kan dit niet testen):
in de click-handler, vóór elke await: `ctx = new AudioContext(); ctx.resume(); micPromise = getUserMedia(constraints)`; daarna pas wasm/addModule/await micPromise;
toon "TAP TO ENABLE AUDIO" als `ctx.state !== 'running'` na start. Eigenaar: meet met de diagnostiek uit #12.

**F3 — High — #14 — WASM is harde voorwaarde voor microfoon (🔵)**
Faalt `fm1-dsp.wasm` (404, cache, compile), dan breekt `startAudio` af: geen mic, geen meter. De melding is nu wel duidelijk
("SHARED DSP UNAVAILABLE", 🔵 app.js r.343), maar er is geen terugval. Voorstel: val terug op analyse-only met JS-meter en toon "PITCH DSP OFF".

**F4 — Medium — #11 en #14 — audio stopt bij app-wissel (🟢 grep)**
`visibilitychange`/`pagehide` roepen `stopAudio()` aan. Wisselen naar GarageBand stopt dus de verwerking; strijdig met het DAW-doel.
iOS Safari kan achtergrondaudio sowieso opschorten (🔵 platformkennis, ⬜ niet gemeten): maak dit een bewuste, gemeten keuze.

**F5 — Medium — #14 — meter en zacht lavalier-signaal (🔵)**
TFT-meter is lineair (`rms*620` px, app.js r.140): rms 0,02 ≈ 12 van 208 px, ziet er "dood" uit. Gebruik een dB-schaal. Of `inputGain`
werkelijk versterking geeft in de gedeelde input-stage heb ik niet nagegaan (⬜).

**Positief (🔵/🟢):** #13/#14 koppelen de gedeelde C-shifter via WASM aan de worklet (`pitchShifterProcess`) — live pitchen bestaat dus in
deze PR's, niet op `main`. Native tests slagen. **Hoorbare kwaliteit, latency en iPhone-gedrag: ⬜ niet getest.**

## Aanbevolen merge-volgorde
#11 (na F1-patch) → #12 → #13/#14 (na besluit over F2/F3; één PR is genoeg, #14 bevat #13).
