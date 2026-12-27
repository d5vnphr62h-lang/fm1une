# FM Tune / FM1UNE — roadmap WebPlayer → native FM-1 firmware

**Datum:** 27 december 2026  
**Status:** roadmap / voorstel voor gefaseerde uitvoering; geen implementatie- of flashautorisatie.  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Architectuurbaseline:** `architecture/firmware-first-feature-parity-2026-12-20` — HEAD `40d0e777f4fff9d8265053c90fc8fa16a141f6a7` bij aanmaak van deze roadmap.

## 1. Productdoel en architectuurbesluit

FM Tune wordt firmware-first ontwikkeld: de native FM-1-firmware is uiteindelijk het primaire product en de bron van waarheid voor realtime gedrag. De WebPlayer blijft een volwaardige companion, editor, configurator en ontwikkel-/diagnoseomgeving. De WebPlayer mag geen tweede, afwijkende DSP-implementatie worden.

De portable C-runtime en DSP-modules vormen de gedeelde functionele kern. Native firmware en WebPlayer/WASM gebruiken dezelfde algoritmische code waar dat technisch haalbaar is, maar hebben afzonderlijke platformadapters voor audio, input, MIDI, opslag, UI en realtime scheduling.

De omzetting is niet simpelweg “de WebPlayer in firmware compileren”. WebAudio, browserinput, browser MIDI, AudioWorklet, JavaScript orchestration, DOM/UI en browseropslag moeten worden vervangen door expliciete FM-1 platformdiensten.

## 2. Projectscope en vaste grenzen

### In scope
- Live pitch detection / YIN-achtige pitchanalyse, pitch correction en pitch shifting.
- EQ, input dynamics/gate/compressor, output stage en output protection.
- Live audio-ingress, monitoring, bypass, metersemantiek en ondersteunde input/output-routing.
- MIDI input/output, note ownership, source arbitration, echo prevention en state resynchronization.
- FM-1 fysieke bediening, display, 27-toetsenklavier en presetbeheer.
- Realtime DSP, geheugen-/bufferbeheer, target CPU/WCET en hardwarediagnostiek.
- WebPlayer als companion die dezelfde canonieke engine state en featuresemantiek gebruikt.

### Niet automatisch in scope
- Web-only functies die niet op FM-1 hardware passen; die blijven in de companion of krijgen een expliciete firmware-equivalent.
- Niet-ondersteunde browser-API's of iOS Web MIDI-workarounds als firmwarevereiste.
- Onbewezen gelijktijdige USB/BLE/audio-modi.
- Wijzigingen aan stock firmware, bootloader, licenties of andere projectrepositories.

### Harde projectgrenzen
- FM Tune blijft strikt gescheiden van Moog Modeler 55 en Roland S-760 × FM-1.
- Geen merge, firmwareflash, deployment, stock-firmwarewijziging of licentiewijziging zonder afzonderlijke expliciete toestemming.
- Geen hardwareclaim zonder target- en fysieke meetgegevens.
- De FM-1-beperkingen blijven leidend: 27 toetsen, 240×240-landscape-display, interne opslaglimieten en geen SD-kaartaanname.
- Presetlimiet blijft 16 slots; bestaande slots 1–13 zijn beschermd, slots 14–16 zijn de uitbreidingsruimte.

## 3. Bestaande basis die behouden moet blijven

De repository bevat al substantieel werk dat niet opnieuw ontworpen of weggegooid moet worden:

1. **Portable firmware-runtime:** `Fm1FirmwareRuntime` als caller-owned mutable aggregate, met lifecycle-/configuratie-/processingpaden voor EQ, dynamics, pitch guard en pitch-shifter. De concurrency audit op PR #24 benadrukt expliciet ownership en serialisatie.
2. **C DSP-kern en browser/WASM-koppeling:** gedeelde C pitch detector/YIN en DSP-modules; behoud de numerieke parity-tests en fixtures.
3. **Live audio ingress:** multi-source audio ingress en bronkeuze; behoud source ownership, bounded queues en audio stop/release lifecycle.
4. **Pitchtracking:** quiet-vocal tracking, confidence/voicing, RMS-gating en meter-/detectorsemantiek. Bestaande acceptance matrix is leidend.
5. **DSP-keten:** EQ, input dynamics, pitch shift/correction en output protection als afzonderlijke modules met expliciete configuratie en state ownership.
6. **MIDI contracten:** source-aware note ownership, note-off/panic/CC120–123-afhandeling, echo prevention, MIDI state synchronization en platformadapterwerk.
7. **Hardware- en browserdiagnostiek:** iOS WebKit/AudioWorklet, Android audio-dropout observaties, USB/BLE MIDI en output-route capability detection.
8. **FM-1 UI/controls:** WebPlayer-interface en bestaande control mapping; dit is een functionele specificatiebron voor firmware, geen DOM-port.

Deze onderdelen moeten vóór integratie per exact commit worden geïnventariseerd en gekoppeld aan hun tests. Een feature die alleen in JavaScript bestaat, is niet automatisch firmware-gereed.

## 4. Platformbasis en huidige bewijsstatus

### 4.1 Kandidaatplatform

De leading candidate in het platformonderzoek is `tidelands/fm1-base` met `hugelton/felucca-bsp`:

- fm1-base: `ef33f45cd9ed0b999e897378cb549922cf6f0176`
- felucca-bsp submodule: `5e54988edf17cb2c189de1c1abbfcbbc92541824`
- PI32v2 JieLi clang 4.0.1 toolchain lock entry release `20260730.1`, recorded SHA-256 `a1545cddbc451a06bac43eb5cd96d831470c42a97c5c0b1f98879a20fc7647bd`
- AC79 SDK tag `AC79NN_SDK_V1.2.1_2023-12-13`, commit `d179b4484759423312073f5fbb232501aa491047`

Dit zijn auditpins, geen finale platformselectie. fm1-base is beta; controleer de checkout, alle submodules, buildmanifest en licenties opnieuw vóór uitvoering.

### 4.2 Platform bring-up proof

Het bestaande document `docs/architecture/fm1-target-bringup-proof-plan-2026-12-27.md` is de verplichte platformgate. De exacte upstream fm1-base baseline heeft een succesvolle PI32v2 template build in run `52141722105`, maar dat bewijst niet dat een FM Tune image is gebouwd of dat audio/USB/peripherals op fysieke hardware werken.

Status zoals vastgelegd in de bring-up proof:
- B0: PARTIAL — candidate commits, toolchain/SDK en belangrijke licentiegrenzen geïnspecteerd; package-specifieke SBOM ontbreekt.
- B1: PARTIAL — upstream template target-package build bewezen; geïsoleerde bring-up app, map/section/helper-call bewijs ontbreekt.
- B2–B6: NOT RUN.
- Geen fysieke flash of hardwarevalidatie.

De named-buffer inventory die in het architectuuronderzoek is vastgelegd is geen volledige RAM-begroting. Een complete linker-map, stack watermark, RTOS/platformreserveringen en DMA footprint blijven nodig.

## 5. Roadmap en werkpakketten

### F0 — Baseline, feature matrix en bewijsregister

- Pin de gekozen FM Tune branch/HEAD, C- en JS-bronbestanden, open PR's en CI-resultaten.
- Maak een feature matrix: WebPlayer-feature → portable C module → firmware platformdienst → fysieke control/UI → tests.
- Classificeer elke feature als portable, adapter-required, web-only, hardware-dependent of not-yet-implemented.
- Leg de exacte runtime state, ownership en mutability van `Fm1FirmwareRuntime` vast.
- Maak een dependency/licence/SBOM-inventaris voor platform en DSP.

**Exit:** reproduceerbare source inventory; geen functionaliteit wordt als firmware-ready aangemerkt zonder bewijs.

### F1 — Platform bring-up los van FM Tune DSP

Volg B0–B6 uit `fm1-target-bringup-proof-plan-2026-12-27.md` in volgorde:
- pin SDK/toolchain/BSP en licenties;
- target compile/link van minimale app;
- map, symbols, disassembly, RAM/stack/DMA-accounting;
- gecontroleerde boot/clock observability op een geautoriseerd testtoestel;
- ALNK0/DMA silence, daarna deterministic tone;
- USB Audio playback naar FM-1 en capture terug naar host;
- WCET/late-refill/underrun- en memory stress;
- daarna pas physical keys/encoders/display smoke test.

Geen FM Tune DSP in deze proof. Geen BLE-MIDI/audio of tweede core in de eerste bring-up tenzij als afzonderlijk goedgekeurde vervolgtest.

**Exit:** B0–B6 status en ruwe evidence; platformselectie kan daarna pas worden bevestigd.

### F2 — Portable DSP contract en numerical parity

- Bevries expliciete C ABI voor init/reset/configure/process/events/snapshot.
- Maak alle state- en bufferownership expliciet; geen hidden global mutable state.
- Definieer samplerate, frame quantum, channel layout, latency en numeric representation.
- Behoud C↔JS parity en fixtures voor detector, EQ, dynamics, pitch shifter en output stage.
- Verifieer YIN-acceptance range 65–1000 Hz, de gekozen N=2048 / min_cycles=2.75 aanpak en grensgevallen.
- Behoud RMS fixtures 0.0020, 0.0025 en 0.0030 en expliciete voicing/confidence criteria.
- Houd input RMS, monitor RMS en output/record-bus RMS als afzonderlijke metersemantiek.
- Meet en documenteer targetnumeriek; Float32 browser buffers moeten waar relevant overeenkomen met C float semantics.

**Exit:** exacte host tests/parity op de vastgelegde fixtures, met numerical tolerance en failure cases.

### F3 — Firmware runtime en realtime scheduling

- Integreer portable runtime in een firmware-owned context, niet in WebAudio lifecycle.
- Wijs DSP stages toe aan een bounded audio-block schedule.
- Houd pitch analyse buiten de hard audio callback tenzij WCET op target aantoont dat dit veilig is; gebruik een expliciete bounded cadence/queue en stale-result policy.
- Geen heapallocatie, blocking I/O, logging of onbegrensde loops in realtime callbacks.
- Maak scratch/workspace en DMA buffer ownership expliciet; controleer aliasing en lifecycle.
- Verifieer configuratiewijzigingen en parameter events via een bounded control-to-audio handoff.
- Bewijs concurrency van configure/process/reset: geen gelijktijdige mutatie van dezelfde runtime aggregate.
- Meet stage-WCET en complete chain p95/p99/max tegen de werkelijke audio deadline.

**Exit:** realtime scheduling contract + target measurements met veiligheidsmarge; geen dropouts in de afgesproken stressmatrix.

### F4 — Audio ingress, monitor, bypass en output

- Map elke WebPlayer input source naar een concrete ondersteunde FM-1 hardware/platformbron.
- Scheid capture, monitor, processed output en record/output bus.
- Definieer audio clock/rate conversion, channels, block size, gain staging, clipping en latency.
- Implementeer start/stop als volledig lifecycle contract: stop DSP, stop callbacks, release hardware streams, reset ownership en voorkom stale callbacks.
- Verifieer bypass als expliciete DSP-routingstatus, niet als alleen UI-indicator.
- Test USB Audio in beide richtingen; daarna pas andere platformroutes.
- Test Android/iOS alleen waar de FM-1 host/device topology dat werkelijk ondersteunt; browserbevindingen mogen niet worden veralgemeniseerd naar native firmware.

**Exit:** audio route matrix en end-to-end loopback/capture evidence op target.

### F5 — MIDI, fysieke bediening en state synchronization

- Port de bestaande MIDI contracten naar de firmware transport adapter.
- Definieer source IDs, note ownership, note-on/off, panic, CC120/123, echo suppression en resync.
- Houd USB MIDI en BLE MIDI als afzonderlijke adapters met expliciete capability/status.
- Test gelijktijdige fysieke toetsen en externe MIDI zonder dubbele noten of stuck notes.
- Elke fysieke toets, encoder en functietoets krijgt een betekenisvolle, geteste mapping.
- 27 toetsen blijven muzikaal; geen toetsen als menu shortcuts.
- Display en WebPlayer tonen dezelfde canonical state, parameter values, input/output status en bypass/monitor state.

**Exit:** volledige mapping matrix en tests voor alle fysieke controls, MIDI sources en failure/reconnect cases.

### F6 — Firmware UI en preset/data model

- Maak compact landscape 240×240 scherm met FM-1 hardwarelook.
- Schermpagina's en parameterlabels worden afgeleid van de bestaande WebPlayer informatiearchitectuur.
- Gebruik dezelfde parameter ranges, units, defaults en dirty/save semantics.
- Bescherm preset slots 1–13; slots 14–16 zijn de toegestane uitbreidingsruimte.
- Definieer interne opslagformaat, atomic save, corruption recovery en preset migration.
- Geen SD-kaartvereiste.
- WebPlayer blijft grotere editor/diagnostic view; UI mag verschillen in layout maar niet in betekenis.

**Exit:** UI-control parity tests en opslag/preset regression.

### F7 — Firmware package, emulator en CI

- Genereer een native `.fwsc` met exact gepinde toolchain en package manifest.
- Bewaar bron-HEAD, toolchain hashes, package hash, map/section/symbols en testlogs.
- Test het ongewijzigde `.fwsc` in fm1-emu; controleer boot, display, keys, MIDI, audio path, preset lifecycle en failure/restart.
- Bouw een WASM simulated-HAL harness voor snelle regressie, maar houd dit gescheiden van package-emulator bewijs.
- CI moet op dezelfde exacte commit draaien: host, parity, WASM, target compile/package, static/security checks en emulator integration waar reproduceerbaar.
- Geen CI job mag hardware status claimen.

**Exit:** target package + emulator evidence + exact-HEAD CI evidence.

### F8 — Fysieke FM-1 validatie en release gate

Alleen na expliciete toestemming:
- bevestig device revision, stock firmware baseline en recovery/rollback route;
- maak en verifieer backup voordat enige flash wordt overwogen;
- flash uitsluitend een goedgekeurd testtoestel;
- meet real-time audio, latency, CPU, RAM, thermal/stability, MIDI, reconnect, display and controls;
- voer langdurige stress- en fault-injection tests uit;
- leg package hash, device identity, raw logs en testconfiguratie vast.

**Exit:** HARDWARE-PROVEN op exact firmware package; zonder dit blijft de release hardwarestatus PENDING.

## 6. Firmware feature parity matrix

| WebPlayer feature | Firmware bestemming | Belangrijkste bewijs |
|---|---|---|
| Pitch detection / note monitor | portable C detector + bounded analysis scheduler | 65–1000 Hz fixtures, confidence/RMS, WCET |
| Pitch correction / shifter | portable C DSP stage | C/JS parity, latency, target WCET |
| EQ | portable C EQ | numerical parity, parameter bounds, target WCET |
| Input gate/compressor | portable C dynamics | RMS/attack/release parity, target WCET |
| Output protection | portable C output stage | clipping/limiter fixtures, target WCET |
| Live input selection | native capture adapter | supported route + loopback evidence |
| Monitor / bypass | audio graph state | routing and meter semantics |
| MIDI learn / routing | firmware MIDI/control router | ownership, no echo, reconnect/resync |
| Physical FM-1 panel | firmware UI/control mapping | all controls mapped and tested |
| Presets | internal storage adapter | 16-slot contract, protected 1–13 |
| Browser diagnostics | WebPlayer companion | may remain web-only; firmware has bounded diagnostics page |

## 7. Belangrijkste technische risico's en stopcriteria

1. **Target WCET onbekend:** host CPU% is geen targetbewijs. Stop integratie als volledige chain niet binnen DMA deadline plus veiligheidsmarge past.
2. **Runtime concurrency:** `Fm1FirmwareRuntime` is mutable; configure/process/reset mogen niet gelijktijdig dezelfde state wijzigen.
3. **YIN scheduling:** analyse-window en lag-range mogen geen onbegrensde realtime werkbelasting veroorzaken.
4. **RAM ownership:** PCM/scratch/DMA buffers moeten vooraf toegewezen en lifetime-safe zijn.
5. **Input route mismatch:** WebPlayer input APIs zijn niet gelijk aan native FM-1 input hardware.
6. **MIDI platformverschillen:** Web MIDI op iOS is niet beschikbaar in Safari; firmware transport moet native worden getest.
7. **Clock/rate assumptions:** gebruik gemeten platformklok en werkelijke audio rate, niet een marketing- of afgeronde nominale waarde.
8. **Platform/licentie:** fm1-base is beta; package-specifieke componentlicenties moeten zijn gecontroleerd vóór distributie.
9. **Flash/recovery:** geen write/flash zolang rollback route en autorisatie ontbreken.

## 8. Acceptatie- en bewijsclassificatie

- `SOURCE-READ`: bron of documentatie geïnspecteerd.
- `HOST-CI-PROVEN`: hosttests op exacte HEAD geslaagd.
- `WASM-CI-PROVEN`: WASM build/tests op exacte HEAD geslaagd.
- `TARGET-BUILD-PROVEN`: PI32v2 compile/link/package op exacte HEAD geslaagd.
- `EMULATOR-PROVEN`: exact `.fwsc` hash draait in fm1-emu met relevante tests.
- `HARDWARE-PROVEN`: exact package fysiek gemeten op FM-1.
- `UNVERIFIED`: onvoldoende bewijs.

CI op een platformtemplate is geen FM Tune target build. Een target link zonder hardware-run is geen hardwarevalidatie. Een emulatorrun is geen fysieke audio-, MIDI- of timingvalidatie.

## 9. Relatie met bestaande documenten

Deze roadmap vult aan en vervangt niet:
- `docs/architecture/fm1-target-bringup-proof-plan-2026-12-27.md` — platform bring-up proof.
- de firmware-first architectuur- en concurrency-auditdocumenten op de architectuurbranch.
- bestaande DSP acceptance fixtures, MIDI contracten en audio lifecycle tests.

Bij uitvoering moeten die documenten worden samengevoegd tot één evidence register zonder hun afzonderlijke bewijsstatus te verliezen.

## 10. Governance

Dit document is uitsluitend een roadmap. Het wijzigt geen firmware-, DSP-, WebPlayer-, MIDI-, preset- of licentiecode. Het autoriseert geen merge, deployment, stock-firmwarewijziging of fysieke flash. FM Tune blijft een zelfstandig project; geen implementatiebestanden of branches uit Moog55 of Roland S-760 worden hierin opgenomen.
