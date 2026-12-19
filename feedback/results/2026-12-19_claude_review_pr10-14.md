# Claude — review PR #10 t/m #14 (IN UITVOERING, 2026-12-19)

"10 t/m 14" = pull requests in fm1une (niet aparte repo's). Overzicht (🔵 gelezen via git fetch):
- #10 iOS audio-sessie/route-diagnostiek (1 bestand, fm1-diag-console.js)
- #11 Web MIDI host-compatibiliteit, fm1-midi-adapter.mjs, RemoteFM1 master-CC op kanaal 15, iOS MIDIWeb-doc
- #12 hardware-diagnostiek (USB/BT capability-info, selected-input RMS-test), CI-evidence
- #13 voice-engine/firmware-uitbreiding: gedeelde detector, robot/telefoon-modi, worklet herschreven, 13+3 presetslots
- #14 gestapeld op #13 + YIN-fixes (bereikgrenzen, normalisatie vanaf lag 1, sample-rate contract)
Status: tests draaien en code lezen volgt; bevindingen worden hieronder aangevuld.
