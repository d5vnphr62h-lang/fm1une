# Patches uit de review van PR #10–#14 (Claude, 2026-12-19)

Bewijs: 🟢 uitgevoerd · 🔵 gelezen · ⬜ niet gedaan. Geen enkele patch is op een iPhone of FM-1 getest.
Bevindingen staan in `feedback/results/2026-12-19_claude_review_pr10-14.md`.

| Patch | Bevinding | Bewijs |
|---|---|---|
| `pr11-fix-master-cc-test-channel.patch` (toepassen op PR #11 `git apply`) | F1 verouderde test master-CC kanaal | 🟢 test 9/10 → 10/10 |
| `pr14/0001-…` start `resume()` + `getUserMedia` binnen de gebruikersactie | F2 iOS-microfoon | 🟢 syntax + parity-tests; ⬜ toestel |
| `pr14/0002-…` meter-only terugval + `processorerror`-handler + test | F3/F6 WASM mag de mic niet blokkeren | 🟢 2 nieuwe tests (mock-worklet), CI-stap toegevoegd; ⬜ toestel |
| `pr14/0003-…` audio niet stoppen bij `visibilitychange` | F4 GarageBand-wissel | 🟢 syntax + tests; ⬜ toestel, ⬜ privacy-afweging (mic blijft open) |
| `pr14/0004-…` dBFS-meter | F5 zacht lavalier lijkt dood | 🟢 syntax + tests; ⬜ visueel nagekeken |

Toepassen op PR #14 (bevat #13): `git checkout pr14-branch && git am feedback/patches/pr14/*.patch` — 🟢 geverifieerd op schone checkout:
`git am` slaagt; `node --test` feature-parity + diag-console + meter-fallback groen. Niet draaibaar hier (geen `emcc`): `wasm-parity`, `f0-detector`.
Let op: patch 0001 en 0002 raken dezelfde functie `startAudio`; pas ze in volgorde toe.
Ook als branch: `claude/fixes-on-pr14-2026-12-19`.

## Update 2026-12-19 23:08 (zie `feedback/results/2026-12-19_claude_recheck.md`)
PR #16 bevat inhoudelijk patch 0001–0003 (eigen herimplementatie); patch 0004 (dB-meter) ontbreekt daar en past apart op PR #16 (🟢). De PR #11-patch past nog op de huidige PR #11-kop (🟢).

## Update 2026-12-20 (zie `feedback/results/2026-12-20_claude_no-output-and-midi.md`)
| Patch | Bevinding | Bewijs |
|---|---|---|
| `pr16/0001-…` MONITOR-uit-status, MIDI-RX-monitor, noten op elk kanaal (toepassen op PR #16) | F7 geen geluid uit, F8/F9 knoppen/MIDI | 🟢 syntax + 7 testbestanden; ⬜ toestel, ⬜ eigen test voor nieuwe logica |
| `pr16/0002-…` opt-in RemoteFM1-profiel (adapter uit PR #11 + dispatch + CI) — bouwt voort op 0001; ook als branch `claude/pr16-remotefm1-profile` | F8 knoppen/toetsen | 🟢 syntax + 8 testbestanden; ⬜ toestel, ⬜ eigen test dispatch |
| `pr20/0001-…`, `pr20/0002-…` MONITOR-uit-status + RX-monitor; dBFS-meter, gestapeld op PR #20 — branch `claude/pr20-monitor-status-rx-meter` | F5/F7 | 🟢 syntax, make test, 9 JS-bestanden; ⬜ toestel |
Opmerking 2026-12-20 17:xx: `pr16/0002` (RemoteFM1) is vervangen door PR #17–#20; niet gebruiken.
| `pr20/0003-…` OUTPUT-keuze via setSinkId — branch `claude/pr20-output-device` (bevat 0001–0002) | uitgangskeuze FM-1 | 🟢 syntax, make test, 10 JS-bestanden; ⬜ toestel |
