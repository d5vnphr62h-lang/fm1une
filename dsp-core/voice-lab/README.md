# voice-lab (experimenteel, Claude 2026-12-19)

Losstaande portable C11-DSP voor stem, **bewust niet** in `make test` of de WASM-build opgenomen,
omdat `main` al eigen `fm1_pitch_shifter`, `fm1_dynamics` en `fm1_eq` heeft (symboolbotsing).
Draaien: `make voice-lab-test`. Doel: kandidaat-implementaties vergelijken met die in `main` en
ontbrekende modules leveren (YIN-F0 met confidence, scale/MIDI-doel-corrector met flex/humanize,
gate, de-esser, lookahead-limiter, saturatie, delay, reverb, doubler, harmonie, 16-bands vocoder, keten).

Status (🟢 = gedraaid): alle drie testbestanden slagen op x86-64 host, `-Wall -Wextra -Wpedantic -Werror`.
**Niet beluisterd, niet op iPhone/FM-1 getest, niet in WASM gebouwd, niet gekalibreerd.**
Bekende beperkingen: shifter is dual-tap (geen formant-behoud, kamfilter-effect bij rustende ratio);
`fm1_chain_process` herberekent EQ-coëfficiënten per blok; reverb/chain zijn ~0,3 MB RAM (niet voor MCU gemeten).
