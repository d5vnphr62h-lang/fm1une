# FM1UNE — DSP state recovery: stand van zaken en gerichte vragen aan Claude

Datum: 2026-12-28  
Status: **DRAFT — source-audit en vragenlijst. Geen implementatiebesluit.**  
Onderzoeksbasis: PR #54, exact HEAD `314686c12b51a46fef72e20b38cf05e47268963f`.  
Documentatietak: `docs/yin-detector-audit-2026-12-28`.

## 1. Doel van deze opdracht aan Claude

Onderzoek hoe FM1UNE na een audio-onderbreking, verloren audioblok, bron-/formaatwissel, stop/start of tijdelijke ongeldige input veilig terugkeert naar TRACKING.

Beantwoord niet alleen welke resetfuncties bestaan. Breng per DSP-component in kaart:

1. welke interne toestand veranderlijk is;
2. welke init-, configure- en resetfuncties die toestand wijzigen;
3. welke functies in de huidige WebPlayer werkelijk worden aangeroepen;
4. welke functies in de portable firmware-runtime werkelijk worden aangeroepen;
5. wat behouden moet blijven, wat ongeldig moet worden en wat opnieuw moet worden opgebouwd;
6. of een overgang naar unity/bypass hoorbare discontinuïteiten kan veroorzaken;
7. welke tests en meetgegevens nodig zijn om een conclusie te bewijzen.

Dit is een read-only onderzoeksopdracht. **Wijzig geen productiecode, tests, branches, PR-metadata, firmware, hardware of licenties.** Maak geen commit en voer geen merge of flash uit. Rapporteer voorstellen afzonderlijk van bronwaarnemingen.

## 2. Bevroren uitgangspunten

- De normatieve pitch-baseline blijft **DIRECT_OPTION_B: N=2048, oorspronkelijke samplefrequentie, minimum 2,75 cycli, 65–1000 Hz**.
- PR #54 blijft een afzonderlijke decimated kandidaat: 4096 ruwe samples, FIR-factor-2, YIN op 2048 samples op halve samplefrequentie en 3,5-cycli-guard.
- Geen automatische profielwissel en geen promotie van PR #54.
- De bestaande §13 Audio Pipeline Integration Contract is een voorstel, geen geïmplementeerde firmwaretoestand.
- De portable runtime is host-buildbare code. Dit onderzoek mag niet worden voorgesteld als bewijs van een vendor-target, DMA-callback, FM-1-hardware-integratie, WCET of fysieke audioherstelkwaliteit.

## 3. Exacte bronbasis en provenance

PR #54 HEAD: `314686c12b51a46fef72e20b38cf05e47268963f`.

Geïnspecteerde bronbestanden en blob-SHA's:

| Bestand | Blob SHA |
|---|---|
| `dsp-core/src/fm1_dynamics.c` | `08f440d1a9baf3c2e9f7901c7028775c3bca5e99` |
| `dsp-core/include/fm1_dynamics.h` | `49c0c85ab578fcec01ae9bf5dbbfa79e98863bc3` |
| `dsp-core/src/fm1_eq.c` | `50ddf88ff285317bf9992f1655196af748f844d3` |
| `dsp-core/include/fm1_eq.h` | `86eae732b667996ebd8c95eadeaa298e080df4d9` |
| `dsp-core/src/fm1_pitch.c` | `798ed1ad02eb21075a0ea4d67212ff779e149a98` |
| `dsp-core/include/fm1_pitch.h` | `7c4939d06b7b093835270a0c7925e106cc730720` |
| `dsp-core/src/fm1_pitch_shifter.c` | `0ae223312ede7f1fc7baaa24331a9e6a413560a8` |
| `dsp-core/include/fm1_pitch_shifter.h` | `a0a4825c2bbb5a555eba04bb6915b6db68da7e52` |
| `firmware/portable/fm1_firmware_runtime.c` | `a2e4c6b4d5bffa1e899be44f0280f1a28a52a53d` |
| `firmware/portable/fm1_firmware_runtime.h` | `73d3007da0ec62e0981c408ff58b8890609ad5e3` |
| `web-player/worklet/fm1-media-processor.js` | `bea250ff3fcafedff7de97210c93851e7e79e5da` |

De waarnemingen hieronder zijn SOURCE-OBSERVED op deze bronbasis. Controleer bij je antwoord eerst of je exact dezelfde PR-head en blobs onderzoekt. Als je een andere SHA gebruikt, vermeld dat en behandel de bevindingen niet als identiek.

## 4. Huidige stand van zaken — bronwaarnemingen

### 4.1 Input dynamics

De C-state bevat onder meer high-pass vorige input/output, gate-envelope/gain en compressor-envelope/gain.

- `fm1_dynamics_reset()` wist high-pass-geheugen en zet envelopes/gains terug naar hun neutrale beginwaarden.
- `fm1_dynamics_configure()` reset alles bij eerste configuratie of gewijzigde samplefrequentie.
- Bij een wijziging van enabled-status worden alleen gate- en compressor-envelopes/gains gereset.
- Een gewone herconfiguratie op dezelfde samplefrequentie reset de filter- en envelopegeschiedenis niet automatisch.
- De portable runtime biedt configure/process-wrappers, maar in de geïnspecteerde header geen afzonderlijke runtime-wrapper voor dynamics-reset.

Open punt: een audio-gap kan dus oude high-pass- en envelopegeschiedenis laten staan, tenzij een hogere laag de reset expliciet aanroept. Of dat hoorbaar of functioneel schadelijk is, is nog niet gemeten.

### 4.2 EQ

De EQ-state bevat vier biquads met per band x1/x2/y1/y2-geheugen plus configuratiecoëfficiënten.

- `fm1_eq_reset()` wist alleen de delay-/filtergeschiedenis x1/x2/y1/y2; de berekende coëfficiënten blijven behouden.
- `fm1_eq_configure()` reset de filtergeschiedenis bij eerste configuratie of samplefrequentiewijziging.
- Een gewone parameterconfiguratie op dezelfde samplefrequentie wist de filtergeschiedenis niet.
- De portable runtime biedt EQ configure/process, maar geen afzonderlijke runtime-resetwrapper.

Open punt: na een discontinuïteit moet worden beslist of de EQ-state behouden blijft of wordt gewist. Een reset kan een transiënt veroorzaken; behoud kan oude samples door de filtergeschiedenis laten lopen.

### 4.3 Pitch guard

De guard bewaart voiced-status, laatste frequentie, kandidaatfrequentie en jump-confirmation count.

- `fm1_pitch_guard_init()` wist die toestand en zet de confidence- en jumpdrempels opnieuw.
- Bij ongeldig/te zwak pitchmateriaal zet `fm1_pitch_guard_filter()` de guard terug naar unvoiced en wist last/candidate/jump state.
- Bij een grote octaafsprong kan de guard tijdelijk de oude `last_hz` blijven teruggeven terwijl hij nieuwe kandidaatframes bevestigt.
- De portable runtime initialiseert de guard in `fm1_fw_runtime_init()`, maar heeft in de geïnspecteerde API geen afzonderlijke `reset_pitch_guard`-wrapper.

Open punt: na een expliciete discontinuïteit mag de oude `last_hz` niet opnieuw als geldige correctiebron worden gebruikt. Bevestig hoe dit in alle paden wordt afgedwongen.

### 4.4 Pitch slew / ratio

De `Fm1PitchSlew` bewaart `current_semitones`, `target_semitones` en `initialized`.

- Er is in de geïnspecteerde C pitch-API geen aparte resetfunctie voor alleen deze state.
- De eerste geldige update initialiseert vanuit 0 semitones (unity) en beweegt daarna volgens retune/dt naar het doel.
- De state wordt door `fm1_fw_runtime_init()` indirect gewist doordat de volledige runtime met `memset` wordt geïnitialiseerd.
- De WebPlayer heeft een WASM-export `pitchRatioReset` / `resetPitch`; de Worklet roept die aan bij bepaalde unvoiced- en bypass-transities.

Open punt: bepaal exact welke velden de WASM-reset wist, of de reset onmiddellijk unity oplevert, en of dezelfde semantiek bestaat in portable C. Een reset van de slew-state is niet hetzelfde als een reset van de pitch-shifter-buffer.

### 4.5 Pitch shifter

De shifter bewaart een vaste delaybuffer, write-index en phase.

- `fm1_pitch_shifter_reset()` wist de buffer, write-index en phase.
- `fm1_pitch_shifter_init()` wist de volledige state en berekent de buffer-/delayparameters.
- De portable runtime initialiseert de shifter automatisch als die nog niet geïnitialiseerd is of als de samplefrequentie wijzigt.
- De geïnspecteerde portable runtime-header biedt geen expliciete selectieve resetwrapper voor een discontinuïteit.
- De Worklet heeft een WASM-resetexport en roept die onder meer aan bij een bypass-statusovergang. De Worklet-reset bij een audio-gap is niet aangetoond.

Open punt: resetten van de buffer kan een hoorbare overgang veroorzaken; niet resetten kan oude delay-inhoud laten uitlekken. Dit vereist een expliciet click-safe contract en audio-tests, niet alleen code-inspectie.

### 4.6 Worklet-herstelgedrag

De actieve Worklet initialiseert guard, pitch ratio en pitch shifter bij processorstart. Bij een bypass-statusovergang reset hij pitch shifter en EQ en zet hij de lokale pitch ratio/target op unity. Bij herhaalde unvoiced-detectie zet hij na meer dan drie frames de pitch target op unity en reset hij de pitch-slew via de WASM-export.

Dit zijn specifieke bestaande transities, geen bewijs van een volledige input-discontinuity-reset. De eerder vastgelegde missing-input-tak produceert stilte en keert terug zonder aantoonbaar de volledige analysis ring, guard, slew, dynamics, EQ en shifter gezamenlijk te resetten.

De sequence-engine heeft eigen voortgangsstate (running/index/elapsed samples/last note/target). Er is geen aangetoonde algemene regel dat die state bij een audio-input-gap wordt gepauzeerd, behouden of gereset.

### 4.7 Portable runtime en integratiegrens

`Fm1FirmwareRuntime` groepeert sequence, scale context, pitch slew, pitch guard, pitch shifter, dynamics en EQ in één mutable aggregate. `fm1_fw_runtime_init()` wist de volledige aggregate met `memset`, zet scale defaults en initialiseert de guard.

Dat is geen geschikte selectieve recovery-operatie zonder neveneffecten: ook sequence- en andere DSP-state worden gewist. De geïnspecteerde portable API biedt afzonderlijke configure/process-calls, maar geen complete sessie-reset-orchestratie die input discontinuity koppelt aan window assembler, detector, guard, slew, shifter, dynamics en EQ.

De caller-owned YIN-workspace staat los van de runtime. Er is geen aangetoonde firmware-callsite die een complete DMA/input → window → detector → guard → target → slew → shifter-keten orkestreert.

## 5. Vragen aan Claude — graag één voor één beantwoorden

### A. Controle van bron en callsites

1. Bevestig dat je exact PR #54 HEAD `314686c12b51a46fef72e20b38cf05e47268963f` hebt onderzocht. Geef per onderzocht bestand de blob-SHA. Welke relevante reset-, init- of configure-callsite ontbreekt in bovenstaande lijst?
2. Maak een callgraph voor de actieve WebPlayer vanaf audio-input tot output. Markeer per component alle reset- en init-callsites en de condities waaronder ze worden uitgevoerd.
3. Maak dezelfde callgraph voor de portable firmware. Welke schakels bestaan alleen als losse API en welke worden werkelijk vanuit één runtime/audio-callback aangeroepen?
4. Is er enig bestaand pad dat bij een input-drop, ontbrekend inputblok, source change, format change, stop/start of discontinuity alle relevante state coherent ongeldig maakt? Bewijs dit met exacte functies/callsites; zo niet, zeg expliciet dat het niet bestaat.

### B. Resetsemantiek per component

5. Geef voor dynamics, EQ, pitch guard, pitch slew en pitch shifter een tabel met:
   - alle statevelden;
   - init-semantiek;
   - configure-semantiek;
   - reset-semantiek;
   - huidige callers;
   - state die na reset behouden blijft;
   - state die wordt gewist.
6. Welke componenten moeten volgens jou bij een audio-gap worden gereset, welke moeten behouden blijven en welke moeten alleen gecontroleerd worden overgezet? Onderbouw dit per stateveld. Maak onderscheid tussen een verloren blok, een langere capture-pauze, bronwissel, sample-ratewissel en bypass.
7. Bevestig of `fm1_fw_runtime_init()` voor recovery ongeschikt is doordat het de volledige runtime wist. Welke minimale selectieve reset-API's ontbreken? Geef alleen een voorstel; implementeer niets.
8. Heeft de WebPlayer-resetexport `resetPitch` exact dezelfde semantiek als de portable C pitch-slew-state? Traceer de WASM-export tot de C-functie en vergelijk alle gewijzigde velden. Als je dit niet kunt bewijzen, label het UNVERIFIED.

### C. Veilige output en hoorbare overgang

9. Wat gebeurt er in elk pad met de outputratio onmiddellijk na discontinuïteit: blijft de laatste ratio actief, wordt unity toegepast, wordt er gerampt of wordt audio gemute/bypassed? Beantwoord apart voor WebPlayer en portable runtime.
10. Kan het resetten van pitch shifter, EQ of dynamics een klik, transient of niveaupiek veroorzaken? Analyseer de concrete filter-/delay-state en stel een testmatrix voor. Geef geen garantie over click-free gedrag zonder gemeten audioresultaten.
11. Moet de shifter bij recovery worden geleegd, geleidelijk naar unity worden gebracht of tijdelijk worden omzeild? Vergelijk de risico's van bufferhistorie, fasecontinuïteit en stale audio. Geef een aanbevolen ontwerpoptie met expliciete onzekerheden.
12. Wat moet de sequence-engine doen bij inputverlies: doorgaan op klok/sampletijd, pauzeren, stoppen of target ongeldig maken? Welke bestaande code bepaalt dit nu? Als geen beleid bestaat, markeer dit als owner decision.

### D. Testen en bewijs

13. Ontwerp afzonderlijke tests voor:
   - één verloren blok tijdens voiced tracking;
   - meerdere verloren blokken;
   - stop/start met gedeeltelijk gevuld analysevenster;
   - sample-rate- en bronwissel;
   - langdurige unvoiced stilte;
   - recovery van stilte naar stem;
   - grote pitchsprong precies rond de onderbreking;
   - reset terwijl shifter actief corrigeert;
   - EQ/dynamics reset met een niet-nul filter/envelope state;
   - sequence actief tijdens captureverlies.
14. Welke tests kunnen native/host worden uitgevoerd en welke vereisen target-build of fysieke FM-1? Geef per test de vereiste observables: statevelden, output samples, ratio, latency/WCET, click/transient-meting en exact SHA.
15. Voeg een expliciete test toe die bewijst dat na generation change geen oud PCM-sample, pitch estimate, guard candidate, slew target of shifterbuffer-inhoud opnieuw invloed heeft op een nieuwe sessie.
16. Welke recovery-claims kunnen met de huidige tests al CI-PROVEN worden en welke blijven SOURCE-OBSERVED, DERIVED, UNVERIFIED of HARDWARE-PENDING?

### E. Eindadvies en open owner decisions

17. Lever een compacte voorgestelde recovery-volgorde met preconditions, state-invalidation, veilige output, re-priming en terugkeer naar TRACKING. Maak duidelijk wat voorstel is en wat al bestaat.
18. Welke keuzes moeten expliciet door de eigenaar worden goedgekeurd voordat implementatie start? Geef geen stilzwijgende defaults.
19. Noem de kleinste implementatie- en teststappen die later nodig zijn, maar voer ze niet uit. Houd project-specifieke wijzigingen in FM1UNE; zet alleen werkelijk generieke transport-/interoperabiliteitsregels in `fm1-interop-specs`.

## 6. Gewenste antwoordstructuur van Claude

Lever het antwoord in deze volgorde:

1. **Candidate identity** — branch, exact HEAD, bestudeerde blob-SHA's.
2. **Callgraph** — WebPlayer en portable firmware afzonderlijk.
3. **State inventory** — component/stateveld/init/configure/reset/callers.
4. **Gap analysis** — wat ontbreekt of niet bewezen is.
5. **Recovery-keuzes** — opties, gevolgen, risico's en aanbevolen ontwerp.
6. **Testmatrix** — host versus target versus hardware, met meetbare passcriteria.
7. **Owner decisions** — genummerd, zonder impliciete toestemming.
8. **Evidence ledger** — iedere conclusie gelabeld als SOURCE-OBSERVED, DERIVED, CI-PROVEN, UNVERIFIED of HARDWARE-PENDING.

Gebruik exacte bestandspaden, functienamen en relevante codeverwijzingen. Vermijd algemene uitspraken als “reset alles” of “de state wordt veilig hersteld” zonder de betrokken velden en callsites te benoemen. Als een antwoord niet uit de repository kan worden bewezen, schrijf dan letterlijk **UNVERIFIED** en beschrijf welk bewijs ontbreekt.

## 7. Guardrails en status

- Dit document is een stand van zaken en onderzoeksopdracht, geen goedkeuring voor implementatie.
- Geen productiecode of bestaande test gewijzigd.
- Geen PR aangemaakt, bijgewerkt of gemerged.
- Geen firmware gebouwd voor of geflasht naar fysieke FM-1-hardware.
- Geen hardware- of licentiewijziging.
- DIRECT_OPTION_B blijft de owner-approved baseline; PR #54 blijft een afzonderlijke decimated kandidaat.
- Claude mag bevindingen en voorstellen rapporteren, maar heeft geen toestemming om wijzigingen uit te voeren.

