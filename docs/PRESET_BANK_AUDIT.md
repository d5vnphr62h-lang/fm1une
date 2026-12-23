# FM1UNE preset-bank audit

## Imported assets

The two banks below were copied from the `latest/` directory in `fm1une_0031_pack_v4(1).zip` without changing their preset values:

- `schemas/fm1une-presets-extended-X01-X08.json` — eight read-only fine-tuning starters.
- `schemas/fm1une-presets-historical-H01-H06.json` — six read-only historical voice profiles.

Both use contract version 1 and are validated against `schemas/fm1une-preset-bank.schema.json`. The browser diagnostic also checks bank identity, exact slot IDs, read-only status, profile scope and required parameter types.

## Important implementation boundary

These files are **preset metadata, not yet executable presets**. The current WebPlayer has its own 12 factory presets and four user slots. The imported X/H banks are not silently injected into that selector.

The imported parameter vocabulary includes `deesser.amount`, `character.drive` and `fx.mix`, alongside controls whose units differ from the current WebPlayer's normalized 0–127 UI values. A `profile_scope: "shared_c11"` label in source JSON is not proof that every field is implemented identically in the portable C engine and the browser. Before making a bank loadable, each field needs an explicit unit/range mapping and a parity row backed by native C, WASM and firmware-adapter tests.

## Diagnostic URLs

The iOS diagnostic console checks these files at runtime:

- `../schemas/fm1une-presets-extended-X01-X08.json`
- `../schemas/fm1une-presets-historical-H01-H06.json`

It reports HTTP status, MIME type, slot coverage and structural validity. It does not claim that a structurally valid preset is already wired to the audio engine.


## FM Tune custom factory presets (2026-12-23)

The live WebPlayer factory selector now reserves slots 01–08 for the eight owner-supplied FM Tune concepts. The original factory presets in slots 09–12 remain unchanged, and the existing four local user slots U1–U4 remain available. The read-only X01–X08 and H01–H06 metadata banks are untouched.

The factory definitions live in `web-player/fm1une-factory-presets.mjs`; the WebPlayer imports these definitions directly. The user-facing concepts are starting points, not artist/song emulations.

### Executable parameter mapping

- Root and major/minor/chromatic scale selection use the existing WebPlayer parameters.
- Minor pentatonic uses the existing 12-bit relative scale-mask quantizer with mask `0x4A9` (intervals 0, 3, 5, 7, 10). It is available in the WebPlayer. Legacy FM-1 CC 21 remains limited to values 0–2; the custom scale is deliberately not transmitted over that unverified legacy mapping.
- Retune milliseconds are converted to the C engine's normalized 0–127 control using its implemented curve: `tau = 2 ms + (retune / 127)^2 × 248 ms`. The DSP's minimum time constant is 2 ms, so requested 0–1 ms values resolve to the fastest available setting.
- The requested smooth percentage is stored as design metadata and mapped only as a proportional starting value for the existing FLEX deadband. FLEX is a ±0–45-cent correction deadband, not a time smoother; it is not equivalent to a smooth parameter.
- A requested delay only toggles the existing fixed 280 ms feedback path. The current engine has no adjustable slapback, tempo-synced eighth-note, stereo-short or reverb implementation. The delay percentage/time is not represented as a functioning parameter.
- Wet/dry mix and formant shift are not implemented. The values remain explicit design metadata; they are not falsely mapped to master output level.
- Character descriptions (vocoder, talkbox, choir, etc.) remain intent metadata unless they match a verified existing algorithm. No synthetic vocoder, formant or choir capability is claimed.

Each new preset carries a `limitations` list. Loading one exposes a DSP-limit count in the status line and the full list in its title/tooltip. The pitch-class quantizer already accepts arbitrary 12-bit masks; the native C test suite now includes C minor pentatonic coverage.
