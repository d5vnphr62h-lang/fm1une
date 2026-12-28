# FM1UNE preset-bank audit

## Imported assets

The two banks below were copied from the `latest/` directory in `fm1une_0031_pack_v4(1).zip` without changing their preset values:

- `schemas/fm1une-presets-extended-X01-X08.json` — eight read-only fine-tuning starters.
- `schemas/fm1une-presets-historical-H01-H06.json` — six read-only historical voice profiles.

Both use contract version 1 and are validated against `schemas/fm1une-preset-bank.schema.json`. The browser diagnostic also checks bank identity, exact slot IDs, read-only status, profile scope and required parameter types.

## Important implementation boundary

These files are **preset metadata, not yet executable presets**. The current WebPlayer has 12 concrete factory presets, slot 13 as a protected reserved placeholder (the corresponding existing patch content still needs confirmation), and exactly three user slots in positions 14–16. Slot 13 is non-writable; the user save path cannot overwrite slots 1–13. The imported X/H banks are not silently injected into that selector.

The imported parameter vocabulary includes `deesser.amount`, `character.drive` and `fx.mix`, alongside controls whose units differ from the current WebPlayer's normalized 0–127 UI values. A split-band de-esser and first-pass robot/telephone character modes now exist in the shared C/WASM/native-adapter core on PR #13, but this does not automatically make the imported metadata bank loadable. A `profile_scope: "shared_c11"` label in source JSON is not proof that every field is implemented identically. Before making a bank loadable, each field needs an explicit unit/range mapping and a parity row backed by native C, WASM and firmware-adapter tests.

## Diagnostic URLs

The iOS diagnostic console checks these files at runtime:

- `../schemas/fm1une-presets-extended-X01-X08.json`
- `../schemas/fm1une-presets-historical-H01-H06.json`

It reports HTTP status, MIME type, slot coverage and structural validity. It does not claim that a structurally valid preset is already wired to the audio engine.
