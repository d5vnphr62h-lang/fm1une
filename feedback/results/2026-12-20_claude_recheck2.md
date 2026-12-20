# Recheck 2 (Claude, 2026-12-20 17:25 Madrid) — gestart
Opdracht eigenaar: laatste repo's nalopen en bijdragen; direct in de repo noteren (limiet).
Status: ⬜ gestart, nog niets gecontroleerd. Wordt hieronder aangevuld.

## Resultaat (🟢 uitgevoerd met feedback/tools/recheck.sh; bewijs: evidence/2026-12-20-recheck2/summary.tsv)
PR #16 (nu 922ae87), #17–#22: app.js-syntax ok, `make test` exit 0, 0 falende JS-testbestanden op alle zeven. 2 wasm-testbestanden per ref SKIP (geen emcc) ⬜.
Nieuw sinds vorige check: #17 (RemoteFM1 in PR16 geïntegreerd), #18 master-state, #19 PLAY/STOP, #20 bypass-pair, #21 BLE-docs (stock V16!), #22 iOS-WebView MIDI-poorten.

## Inhoudelijk (🔵 gelezen tenzij anders)
1. **Stock V16 (docs PR #21):** de FM-1 van de eigenaar draait officiële stock V16. Toetsen komen aan (BLE-MIDI, ch1, noten), maar knoppen/encoders/preset/MASTER zijn *niet* vastgelegd; of stock die überhaupt stuurt is onbekend. Mijn eerdere stelling "knoppen doen niets door kanaalfilter" (F8) geldt dus alleen voor RemoteFM1-firmware; op stock kan het gewoon niet-zenden zijn. Het onderscheid kan alleen met een ruwe RX-capture (⬜ eigenaar).
2. **Mijn PR16-patch 0002 (RemoteFM1-profiel, branch claude/pr16-remotefm1-profile) is overbodig:** PR #17–#20 doen dit al, met eigen `fm1-remote-profile.mjs`, tests en firmware-kant. Niet mergen; gebruik #17–#20.
3. **Wat PR #16–#22 nog missen** (🟢 grep, 0 treffers): "MONITOR OFF = NO SOUND OUT" in de status, ruwe MIDI-RX-regel vóór filtering, dBFS-meter, uitgangskeuze (`setSinkId`).
4. **Patch gestapeld op PR #20:** branch `claude/pr20-monitor-status-rx-meter` (59aa054), patches `feedback/patches/pr20/`: MONITOR-uit-status, RX-monitor (de "any-channel notes"-wijziging uit 0001 is bewust weggelaten; PR #20 beheert kanalen zelf) en dB-meter. 🟢 syntax, `make test` 0, 9 JS-testbestanden 0 fail; ⬜ toestel; ⬜ geen eigen test voor de nieuwe UI-logica.
5. Docs #21: iPhone MIDI Connect heeft bidirectionele MIDI bevestigd zodra MIDI OUT aanstaat; ook relevant: de PR16-webplayer toont IN/OUT niet als "receive-only" (⬜ voorstel, niet gemaakt).

## Test voor de eigenaar (stock V16)
Open de branch, MIDI CONNECT, kies FM-1 in/uit, draai één knop tegelijk en noteer de RX-regel (kanaal/type/waarden) in `docs/`; verschijnt er niets, dan stuurt stock die knop niet.
