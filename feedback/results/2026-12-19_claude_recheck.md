# Claude — herhaalde controle na pauze (2026-12-19, ~23:08 CET)

Alles hieronder is opnieuw gemeten op verse remote-refs (niet op lokale kopieën). Herhaalbaar met
`feedback/tools/recheck.sh <map> <ref>…`. Ruwe logs: `feedback/results/evidence/2026-12-19-recheck/`.
Bewijs: 🟢 uitgevoerd · 🔵 gelezen · ⬜ niet gedaan. Niets is op iPhone of FM-1 getest.

## Stand van zaken
- 🟢 `main` = `796fe60`; PR #1–#16 bestaan. PR #10–#16 zijn **niet** als merge in `main` terug te vinden (🟢 `merge-base --is-ancestor`),
  maar `main` bevat de gedeelde-WASM-loader al (🟢 grep), dus de iOS-startproblemen uit mijn review gelden ook voor `main`.
- 🟢 Resultaten per ref (`summary.tsv`): `make test` exit 0 op **alle** refs; `app.js` syntax ok op alle refs.
  JS-tests: alle groen behalve **PR #11: 1 falend bestand** (F1, nog niet opgelost). 2 testbestanden per ref (`wasm-parity`, `f0-detector`) = SKIP,
  want hier is geen `emcc` en dus geen `fm1-dsp.wasm` (⬜ draaien in CI).
| ref | sha | syntax | make test | JS pass | JS fail | JS skip(wasm) |
|---|---|---|---|---|---|---|
| origin/main | 796fe60 | ok | 0 | 2 | 0 | 2 |
| PR #10 | 844f2b3 | ok | 0 | 2 | 0 | 2 |
| PR #11 | 3384fb3 | ok | 0 | 2 | **1** | 2 |
| PR #12 | b03edfd | ok | 0 | 4 | 0 | 2 |
| PR #13 | 35d0914 | ok | 0 | 2 | 0 | 2 |
| PR #14 | b597d0e | ok | 0 | 2 | 0 | 2 |
| PR #15 | 49f34aa | ok | 0 | 5 | 0 | 2 |
| PR #16 | 4986f59 | ok | 0 | 7 | 0 | 2 |
| claude/fixes-on-pr14-2026-12-19 | 8379f80 | ok | 0 | 3 | 0 | 2 |

## Bevindingen opnieuw getoetst (🟢 grep, `patch-and-findings-status.txt`)
| # | Bevinding | `main` | PR #14 | PR #16 |
|---|---|---|---|---|
| F2 | resume()/getUserMedia pas na netwerk-awaits | **aanwezig** | **aanwezig** | **opgelost** (vroege `resume()` + `getUserMedia` vóór `await`, `stopAudio()` niet meer ge-await) |
| F3/F6 | WASM blokkeert mic; geen `processorerror` | **aanwezig** | **aanwezig** | **opgelost** (`fm1-meter-fallback.js` + test + handler) |
| F4 | `visibilitychange` stopt audio | **aanwezig** | **aanwezig** | **opgelost** (alleen `pagehide` stopt; bij terugkeer `resume()`) |
| F5 | lineaire meter (`rms*620`) | **aanwezig** | **aanwezig** | **nog aanwezig** |
| F1 | verouderde master-CC-test | n.v.t. (adapter zit niet in main) | n.v.t. | n.v.t.; **PR #11 faalt nog** |

🔵 PR #16 bevat mijn commits niet als commits (🟢 niet-ancestor), maar wel de inhoud (zelfde bestandsnamen/testen, herschreven `startAudio`, plus
extra `navigator.audioSession.type='play-and-record'`). Dat is een eigen implementatie; ik heb die gelezen, niet op toestel beproefd.

## Patchstatus (🟢 `git apply --check` / `git am --3way`, `patch-and-findings-status.txt`, `single-patch-checks.txt`)
- `pr14/0001–0004` passen schoon op PR #13, PR #14 en `main`. Op PR #16 conflicteert de reeks (inhoud al aanwezig) — **maar `0004` (dB-meter) past apart op PR #16**.
- `pr11-fix-master-cc-test-channel.patch` past op de huidige PR #11-kop; daarna 10/10 tests groen (🟢).

## Aanbeveling
1. PR #16 mergen (bevat de iOS-startfixes F2/F3/F4) — na een toesteltest door de eigenaar (⬜).
2. `feedback/patches/pr14/0004-…` apart op PR #16 toepassen (F5).
3. `pr11-fix-master-cc-test-channel.patch` toepassen op PR #11 voordat die gemerged wordt.
4. CI moet `wasm-parity` en `f0-detector` draaien; lokaal kon ik dat niet (⬜).
