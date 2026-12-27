# FM1UNE Gate O1 — product audio-path and target-integration status

**Date:** 28 December 2026  
**Repository:** `d5vnphr62h-lang/fm1une`  
**Status:** Documentation-only integration evidence review  
**Docs branch:** `architecture/interspecs-runtime-ownership-2026-12-27`  
**Source baseline:** current docs branch after O1-BSP audit commit `8e88defc793eef28fc013f00e8d42f76691385b1`

## 1. Why this check is needed

The exact FM-1 BSP audit establishes the board's output DMA and the computer-to-app USB playback route. It does not by itself prove that the current FM1UNE firmware scaffold is wired to either route, nor that the product's intended microphone input can be captured on the FM-1.

This check compares the actual FM1UNE repository contents with those platform facts.

## 2. What the current repository actually contains

The repository's `firmware/README.md` explicitly states:

- a host-buildable portable firmware adapter scaffold exists;
- no vendor FM-1 target, hardware HAL or flashable firmware image exists;
- the portable runtime is hardware-independent;
- the current pitch shifter's 4096-float buffer consumes 16 KiB, which is not evidence of fit on the MCU;
- actual device RAM budget must be measured;
- the target hardware fact sheet is a blocking F0 milestone.

The current `ci/fm1-bringup/app.h` is explicitly a CI-only target bring-up probe. It declares the fm1-base callbacks and a 256-frame app block, but does not integrate the FM1UNE DSP runtime. Its `fm1.toml` is also explicitly labelled CI-only and not a release configuration.

The existing `docs/LIVE_AUDIO_TARGET_MODE.md` describes browser microphone capture using `getUserMedia` and AudioWorklet. It explicitly treats browser capture and mobile platform routing as browser-side concerns. It does not establish a corresponding FM-1 hardware microphone path.

## 3. Product ingress routes: evidence matrix

| Candidate source | Evidence in FM1UNE | FM-1 platform evidence | Current conclusion |
|---|---|---|---|
| Built-in FM-1 microphone/line input | No target capture implementation identified | FM-1 ALNK0 driver is output-only; ADC references are panel/battery sensing | Not established; no supported path proven |
| Computer audio over USB into FM-1 app | No FM1UNE target route integration identified | `APP_USB_ROUTE` / `plat_usb_audio_in()` is documented and implemented | Platform route exists; FM1UNE integration absent |
| External USB microphone connected directly to FM-1 | No target implementation identified | USB host API found is for MIDI/controller and optional drive; no generic USB Audio Class host path proven | Not established |
| Browser/mobile microphone | Browser `getUserMedia` + AudioWorklet design exists | Not the FM-1 hardware capture path | WebPlayer path only; not a firmware input proof |
| Bluetooth audio input | No product target route identified | fm1-base documents Bluetooth audio output (A2DP source); no FM-1 Bluetooth microphone capture route proven | Not established |

## 4. Consequence for the firmware-first architecture

The existing portable runtime cannot yet be described as a complete FM-1 firmware product. It is a reusable DSP/runtime layer awaiting a real target adapter.

A product architecture decision is required before implementation can be designed precisely:

- If the intended FM-1 use case is to correct a vocal signal arriving from a phone/computer, the USB playback route may be relevant, but it must be confirmed that this is the desired product topology and that its block format, latency, USB configuration and monitoring/output behaviour satisfy the use case.
- If the intended use case is a microphone plugged directly into the FM-1, the current exact FM-1 board/BSP evidence does not provide that input path. It must not be silently substituted with the browser's microphone capture.
- If an external host/interface is required, its role, audio transport and monitoring path must be specified separately.

This is an architecture/evidence issue, not permission to change product source or select a product direction on the user's behalf.

## 5. Gate O1 status after product-source comparison

**Result: O1 platform/BSP source facts are established for the inspected primitives; FM1UNE product audio integration is not present and the intended physical input route remains unresolved.**

The next technical gate cannot be a DSP integration implementation until the physical input topology is explicit. Before implementation, the owner-approved architecture should identify:

1. source device and physical connector/transport;
2. direction of audio flow (source → FM-1 → output/monitor/host);
3. whether the source is supported by the exact FM-1 board and pinned firmware stack;
4. expected channel count, sample representation and rate conversion policy;
5. capture/output buffering and latency budget;
6. how loss, disconnect, underrun and fallback are handled;
7. whether the FM-1 must operate standalone or with a phone/computer attached.

No assumption is made that the FM-1 contains a hidden audio ADC input or can host an arbitrary USB microphone.

## 6. Change control

This document records existing repository and pinned-platform evidence only. No product source, tests, target probe, workflow, PR, firmware image or device state was changed. No branch operation, merge, rebase or cherry-pick was performed. No install or flash occurred. No licence or stock firmware change was made.
