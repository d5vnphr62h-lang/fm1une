# Claude — sessiestatus 2026-12-19 (spoor vóór verder werk)

## Gedaan
- 🟢 Branch `feat/voice-dsp-modules` op `main` (68a132f…) gerebased; upstream `make test` blijft slagen.
- 🟢 `dsp-core/voice-lab/`: YIN-F0, corrector (scale/MIDI-doel, retune, flex, humanize), gate, EQ, comp, de-esser,
  lookahead-limiter (plafond getest met 8×-uitschieter), saturatie, delay, reverb, doubler, harmonie, vocoder, keten.
  Tests: `make voice-lab-test` (3 bestanden OK). Keten-latency 793 samples @48 kHz (16,5 ms), host-meting.
- 🔵 WebPlayer-audit (mic/lavalier + live pitch) gelezen op commit 68a132f; **nog niet opnieuw geverifieerd op huidige main**
  (app.js +162 / worklet +332 regels sindsdien). Bevindingen daarom nog niet als feit te lezen:
  1. AudioContext wordt na `await stopAudio()` aangemaakt en `resume()` komt pas na `addModule` + `getUserMedia` → op iOS
     kan de user-gesture dan verlopen zijn (hypothese, ⬜ niet op toestel getest).
  2. Foutafhandeling toont voor elke andere fout dan NotAllowed/NotFound alleen "AUDIO ERROR" (naam gaat verloren).
  3. `inputGain` was 0..1 (geen versterking) + lineaire meter + RMS-gate 0,008 → zachte lavalier lijkt "dood" (⬜ niet gemeten).
  4. Geen pitch-shift in de worklet op die commit (bevestigd door KNOWN_LIMITATIONS); iOS Safari heeft geen Web MIDI.
  5. `visibilitychange` → `stopAudio()` stopt audio zodra je naar GarageBand wisselt.

## Open / volgende stappen
- ⬜ Bevindingen 1–5 herverifiëren tegen huidige `web-player/app.js` + worklet, daarna patch voorstellen.
- ⬜ "Repos 10 t/m 14" van de eigenaar: via de repo-lijst zijn alleen `moog55`, `fm1une`, `rs760-for-fm1` zichtbaar. Zie vraag aan eigenaar.
