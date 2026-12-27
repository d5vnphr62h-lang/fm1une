# FM1UNE isolated FM-1 target probe

This directory contains a deliberately small app used only by the target-build
proof workflow. The workflow copies it into a checkout of the pinned
`tidelands/fm1-base` source tree and builds it with that repository's pinned
JieLi toolchain and AC79 SDK.

## Scope

- Compile and link a PI32v2 application against the pinned FM-1 platform/BSP.
- Exercise the platform's minimal app contract, 240x240 display drawing,
  27-key touch input, button/encoder reads and silent stereo render callback.
- Produce a retained ELF, disassembly, symbol/section reports and `sizes.json`.
- Enable the upstream static stack-depth analysis.

The app intentionally emits silence. It does not link `dsp-core`,
`Fm1FirmwareRuntime`, the WebPlayer, Bluetooth or any experimental transport.
It is not a product firmware candidate and is not intended to be installed.

The workflow uploads only the ELF and diagnostic evidence. It does not upload
the generated `.fwsc` package, raw app image or update loader, and contains no
flash/install/release step.

## Evidence boundary

A successful CI run proves a reproducible target compile/link for this isolated
probe and its selected configuration. It does not prove physical boot, actual
audio I/O, USB streaming, real-time performance, RAM high-water, or physical
control behavior. Those remain separate hardware gates.
