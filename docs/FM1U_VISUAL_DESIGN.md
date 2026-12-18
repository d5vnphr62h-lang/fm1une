# FM1U WebPlayer — Visual design direction

Status: working proposal for joint review. This document defines visual language only; it does not change the FM-1 chassis geometry, control count, key count, or DSP behavior.

## Product naming

- Product: **FM1U WebPlayer**
- Spoken name: “FM Tune”
- Repository slug: `fm1une`
- Use **FM1U** in the UI, documentation, and product-facing copy. Do not call this project M55 or M55 Media WebPlayer.

## Physical interface constraints

- Preserve the recognizable FM-1 landscape chassis and existing control positions.
- Preserve the 27-key logical keyboard (16 white + 11 black keys).
- Preserve the screen footprint and physical control layout; visual treatments may change.
- This is a voice input, monitoring, pitch and vocal-effects instrument. It is not a Moog-style modular synthesizer.
- Use original graphics and original interface styling. Hardware references are moodboard inspiration, not assets or permission to copy another manufacturer's trade dress.

## Moodboard references supplied for this project

Voice input:
- RCA 44-BX / 44-A ribbon microphones: warm metal, bronze, chrome, large sculptural grille.
- Neumann U47 / U87: nickel/chrome grille and dark microphone body.
- Electro-Voice RE20 / Shure SM7B: matte black and charcoal broadcast microphone language.

Monitoring:
- Yamaha NS-10M: black cabinet and distinctive off-white woofer.
- Genelec, PMC and JBL-style studio monitors: dark enclosures and restrained metal details.

Processing:
- Teletronix LA-2A: light grey/aluminium optical compressor.
- UREI/UA 1176: brushed aluminium, dark edge details.
- Neve-style consoles: slate-grey panels with restrained blue/red accents.
- API-style modules: dark metal and two-tone controls.
- Pitch/formant processors and vocoders: conceptual references only; do not reproduce Antares branding, interface, colors as a copied system, presets or implementation.

## Proposed base palette

The supplied RGB values are the working source of truth. Pantone references are approximate visual associations, not measured matches.

| Token | RGB | Hex | Role |
|---|---:|---|---|
| Studio charcoal | 35, 39, 46 | `#23272E` | Main chassis / dark surfaces |
| Brushed nickel | 198, 204, 212 | `#C6CCD4` | Metal trim, bezel, secondary controls |
| Speaker ivory | 236, 238, 240 | `#ECEEF0` | Keycaps, high-contrast text |
| Console slate blue | 84, 108, 134 | `#546C86` | Secondary controls, selected states |
| Copper / VU amber | 196, 122, 66 | `#C47A42` | Meter needles, signal activity, warm highlights |
| Signal vermilion | 196, 72, 64 | `#C44840` | Record, clip, warning and transport states |

Suggested CSS tokens (draft):
```css
:root {
  --fm1u-chassis: #23272e;
  --fm1u-nickel: #c6ccd4;
  --fm1u-ivory: #eceef0;
  --fm1u-slate: #546c86;
  --fm1u-copper: #c47a42;
  --fm1u-signal: #c44840;

  --key-white: #eceef0;
  --key-black: #23272e;
  --key-active: #c47a42;
  --key-accent: #546c86;

  --screen-bg: #171c22;
  --screen-grid: #39434e;
  --screen-text: #eceef0;
  --screen-meter: #c47a42;
  --screen-warning: #c44840;
}
```

The keyboard should remain easy to read at the FM-1 scale. White keys should read as speaker-cone ivory, black keys as charcoal with a subtle nickel edge. Active notes should use copper/amber; reserve vermilion for warnings, clipping, recording or other explicit signal states. Slate blue should indicate selection or a secondary mode, not compete with the active-note color.

## Mini-display: screen language

Treat the 240 × 240 TFT as a compact hardware instrument display, not a miniature webpage. Use a dark charcoal/slate field, thin grid lines, restrained typography, high contrast, and a small number of large readouts. Prefer analog-inspired meters and microphone/speaker motifs over decorative illustrations.

### Proposed screen pages

1. **HOME / Voice monitor**
   - Large input VU or peak meter.
   - Detected pitch (when F0 detection is implemented).
   - Current target note and key/scale.
   - Input source and monitor state.
   - Clear DSP status so unimplemented processing is never implied.

2. **INPUT**
   - Microphone / lavalier / file source.
   - Input device and permission state.
   - Input gain, RMS, peak and clipping.
   - A small microphone capsule / grille motif, not a brand replica.

3. **PITCH**
   - Detected note and confidence.
   - Target note or quantized scale note.
   - Pitch deviation in cents.
   - Retune / flex controls and correction status.
   - Distinguish “detected” from “corrected”; do not show corrected pitch until DSP actually produces it.

4. **SCALE**
   - Root note and scale mask.
   - A compact 12-note wheel or piano-strip visualization.
   - Held target-key state and fallback behavior.

5. **ECHO**
   - Delay time, feedback/repeats and wet/dry.
   - Timing display (ms or musical subdivision).
   - Clearly label as unavailable until the echo DSP exists.

6. **FX**
   - Available vocal effects and their active/bypass states.
   - Avoid displaying controls that do not yet affect audio.

7. **MIDI**
   - MIDI input/output connection state.
   - Channel, incoming note and CC activity.
   - Clear browser/OS capability limitations.

## Interaction and status rules

- Microphone monitoring remains OFF by default.
- Do not silently route microphone audio to speakers or create a feedback path.
- Red is reserved for clipping, recording/transport, or warnings; it is not a generic decorative accent.
- The display must distinguish available, planned and inactive features.
- The screen should remain legible on the small physical-size TFT when the full 1200 × 675 interface is scaled to a phone.
- Do not add controls that cannot be operated through the existing FM-1 physical layout or the browser UI.

## Review questions for a second opinion

1. Is the six-color palette balanced, or should one accent be reduced?
2. Which visual direction should dominate: broadcast console, classic studio processor, or microphone/monitoring equipment?
3. Should the TFT look more like a segmented/VU instrument, a small oscilloscope, or a hybrid?
4. Which information belongs on HOME, and which belongs on dedicated pages?
5. Are the key colors and active states legible at phone scale?
6. Which visual elements risk looking too close to a specific commercial product and should be made more original?

This is a proposal, not a frozen design system. The palette and page layouts remain open for joint review before a full visual restyle.
