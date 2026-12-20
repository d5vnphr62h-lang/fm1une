# Android-test: geen geluid uit + FM-1-knoppen doen niets (Claude, 2026-12-20)

Bewijs: 🟢 uitgevoerd · 🔵 alleen code gelezen · ⬜ niet gedaan.
Basis: PR #16 @ 4986f59 (main 796fe60, PR #11 nog niet gemerged). Bewijsregels: `evidence/2026-12-20-no-output-midi/code-evidence.txt`.
Niets hieronder is op een telefoon of FM-1 getest; dat kan alleen de eigenaar.

## Waarneming van de eigenaar
Android = iPhone: invoer wordt gemeten, maar geen uitvoer (geen autotune, geen pitch, geen geluid via telefoon of FM-1), geen bidirectionele MIDI, en fysieke FM-1-knoppen doen niets in de webplayer.

## F7 — Geen geluid uit is (deels) by design 🔵
- Worklet zet de monitor-uitgang op 0 tenzij `monitorEnabled` (`output[i] = audible ? capture : 0`); alleen de opnamebus krijgt altijd het signaal.
- In mic-modus blokkeert `setMonitor` tot "bedrade hoofdtelefoon bevestigd" (`window.confirm`). Weigeren, of een onderdrukte dialoog, laat de monitor uit. Statustekst "MONITOR BLOCKED" is makkelijk te missen.
- Er is geen `setSinkId`/FM-1-uitgangskeuze; uitvoer gaat naar de OS-standaardroute.
- Een meter die beweegt bewijst dus alleen dat invoer + worklet draaien, niet dat er iets hoorbaar wordt gemaakt.
- Niet bekend (⬜): of autotune zelf op toestel werkt; dat hangt ook af van wasm (CI-build, hier niet draaibaar).

## F8 — FM-1-knoppen doen niets 🔵
- `app.js`: `MIDI_CHANNEL = 0` en `onMidiMessage` negeert alles buiten kanaal 1.
- RemoteFM1-firmware stuurt encoders op kanaal 15 (CC16–22) en toetsen op kanaal 16 (noten 53–79). Die vallen allemaal weg.
- Decoder voor het echte protocol (`fm1-midi-adapter.mjs`) bestaat alleen in PR #11: 0 imports in main en PR #16 (🟢 grep). Merge #11 → #16 geeft conflicten in ci.yml, app.js, index.html, style.css (🟢 geprobeerd, afgebroken).
- Een stock-FM-1 stuurt volgens de adapter-doc mogelijk helemaal geen knop/encoder-events. Welke firmware de eigenaar draait is onbekend.

## F9 — MIDI vereist handmatige stappen 🔵
MIDI CONNECT indrukken, toestemming geven, en daarna zelf in- én uitgangspoort kiezen; geen auto-selectie in PR #16/main. iOS Safari heeft geen Web MIDI. Zonder gekozen uitgang is er ook geen tweerichtings-MIDI.

## Patch
`feedback/patches/pr16/0001-…patch` (branch `claude-fixes-pr16`):
- status toont "MONITOR OFF = NO SOUND OUT";
- ruwe MIDI-RX-monitor in `midi-port-hint` (kanaal/type/waarde) zodat zichtbaar wordt óf en op welk kanaal de FM-1 iets stuurt;
- noten op elk kanaal geaccepteerd, CC blijft kanaal 1.
Bewijs: 🟢 `node --check` + 7 JS-testbestanden groen (diag-console, feature-parity, chain-planner, control-map, live-voice-controller, meter-fallback, pitch-profile-controls). ⬜ De nieuwe MIDI/monitor-logica heeft geen eigen test en is niet op toestel geprobeerd.

## Aanbevolen (niet gedaan)
1. PR #11-adapter bewust integreren in PR #16/main (4 conflictbestanden).
2. Patch pr14/0004 (dB-meter) op PR #16 toepassen.
3. Eigenaar test PR #16 + deze patch: MONITOR aan + bevestigen, MIDI CONNECT + poorten kiezen, en noteert wat de RX-monitor toont bij knopdraaien.

## Vragen aan de eigenaar
- Welke FM-1-firmware: stock of RemoteFM1?
- MONITOR ingedrukt en dialoog bevestigd? MIDI CONNECT + poorten gekozen?

## Update 2026-12-20 (na akkoord eigenaar): RemoteFM1-profiel in PR #16
Volledige merge PR #11 → #16 is niet gedaan: PR #16 heeft eigen poortkeuze en native-bridge (8 conflicten in app.js), dus een merge zou beide MIDI-lagen door elkaar gooien (🟢 geprobeerd, afgebroken).
In plaats daarvan: branch `claude/pr16-remotefm1-profile` (PR #16 + patch 0001 + patch 0002), patchbestand `feedback/patches/pr16/0002-…`.
- `fm1-midi-adapter.mjs` (+ test, met master-CC-kanaalfix) uit PR #11 overgenomen; alleen `decodeFm1Message` wordt gebruikt.
- Nieuwe keuzelijst PROFILE in het PORTS-paneel: STOCK (ch1, standaard) of REMOTE FM1.
- Bij REMOTE FM1: toetsen ch16 → noten, knoppen ch15 (OCT±, PLAY, REC, SAVE, pagina's), encoders ch15 CC16–22 → k1–k4 / presets / select / algorithm, master CC7/39 → outputLevel.
- CI: node --check + adapter-test toegevoegd.
Bewijs: 🟢 `node --check` + 8 JS-testbestanden groen (adapter 10/10). ⬜ Dispatch-logica in app.js heeft geen eigen test; ⬜ niet op Android/iPhone/FM-1 geprobeerd; ⬜ wasm-tests niet draaibaar (geen emcc).
Test voor de eigenaar: PORTS → kies FM-1 in/uit → PROFILE = REMOTE FM1 (alleen bij RemoteFM1-firmware) → draai een knop; de RX-regel toont wat binnenkomt.
