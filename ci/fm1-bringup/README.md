# FM1UNE isolated FM-1 target probe

This directory contains a deliberately small app used only by the target-build
proof workflow. The workflow copies it into a checkout of the pinned
tidelands/fm1-base source tree and builds it with that repository's pinned
JieLi toolchain and AC79 SDK.

## Profiles

- **Silence profile (default):** emits stereo digital zero continuously.
- **Tone profile (CI-only):** the workflow adds APP_PROBE_TONE to a separate
  staged copy. It emits a deterministic, low-level, phase-accumulator triangle
  wave on both channels. The phase step is 440 Hz at the nominal 44,100 Hz
  render rate; the actual physical output frequency still requires measurement
  against the real audio clock. The waveform is approximately 9.8% of signed
  24-bit full scale.

Both profiles read the CPU clock through the public plat_cpu_khz() API from
the UI/main-loop drawing path and show the result in kHz, or UNKNOWN when the
platform returns zero. Neither profile reads private registers or accesses
clock APIs from the audio callback.

## Scope

- Compile and link PI32v2 applications against the pinned FM-1 platform/BSP.
- Exercise the minimal app contract, 240x240 display drawing, 27-key touch
  input, button/encoder reads and the stereo render callback.
- Produce separate retained ELF, disassembly, symbol/section reports and
  sizes.json for both profiles.
- Enable the upstream static stack-depth analysis.

The probes do not link dsp-core, Fm1FirmwareRuntime, the WebPlayer, Bluetooth
or experimental transport code. They are not product firmware candidates and
are not intended to be installed.

The workflow uploads only ELF files and diagnostic evidence. It does not
upload generated .fwsc packages, raw app images or update loaders, and contains
no flash/install/release step.

## Evidence boundary

A successful CI run proves reproducible target compile/link for the two
isolated profiles and their selected configuration. It does not prove physical
boot, actual audio output, measured tone frequency, USB streaming, real-time
performance, RAM high-water or physical control behaviour. Those remain
separate hardware gates.
