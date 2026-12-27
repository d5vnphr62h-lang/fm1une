# FM1UNE USB playback ingress: BSP packet-to-app trace — 2026-12-28

Status: exact-source trace of the pinned platform/BSP path; source-inspected only. No FM1UNE integration or hardware test.

## 1. Pinned source identities

- `tidelands/fm1-base@ef33f45cd9ed0b999e897378cb549922cf6f0176`
  - `device/main_fm1.c`: `aa44ab6ab649cc2edbff05ac2e4c784928f9916b`
  - `device/uac_mix.h`: fetched at the same commit
  - `include/plat.h`: `ecb572674df5611e60394f05931ffe12bc7fe7db`
- `hugelton/felucca-bsp@5e54988edf17cb2c189de1c1abbfcbbc92541824`
  - `chip/usb.c`: `25ddc18761f143848af31d7531d394b024d7e31c`

This is the computer-to-FM-1 USB playback direction (`FELUCCA_UAC_OUT`). It is not the reverse FM-1-to-computer recording direction (`FELUCCA_UAC`).

## 2. Packet and endpoint contract

The pinned BSP source header documents the USB playback/output function as:
- UAC1, stereo;
- 16-bit samples by default;
- 44.1 kHz;
- EP4 OUT isochronous adaptive endpoint;
- host packets are received by `uac_service()` into a ring;
- `FELUCCA_UAC_OUT_24=1` adds output alternate setting 2 for 24-bit samples; alternate setting 1 remains 16-bit. The host chooses the alternate setting.
- The separate `FELUCCA_UAC_48K` option applies to the FM-1-to-computer audio-input/recording direction (`FELUCCA_UAC`), not to the computer-to-FM-1 playback direction (`FELUCCA_UAC_OUT`). Do not incorrectly infer 48 kHz playback ingress from the similarly named option.

Default playback ingress therefore arrives as stereo 16-bit/44.1 kHz USB audio. With the optional OUT_24 build and host selection, the endpoint can instead receive stereo 24-bit at the same nominal 44.1 kHz rate.

## 3. Packet-to-ring path

The BSP's `uac_service()` services the USB playback endpoint when the device is configured and the playback streaming alternate setting is active. The received EP4 OUT packet is accepted into the USB playback ring, subject to ring capacity. The BSP maintains packet/frame and underrun/overrun counters.

The source describes the default playback ring as 16-bit stereo frames packed in a 32-bit word. With `FELUCCA_UAC_OUT_24`, the ring representation preserves 24-bit samples. The ring is not the FM1UNE-owned DSP workspace; it belongs to the BSP.

The playback path is serviced from the platform's USB polling/service path, including service nested during the audio render when needed. This is distinct from the application reading the final render-sized block.

## 4. Ring-to-render path and clock conversion

The platform's `device/uac_mix.h` defines `uac_route_in(int32_t *in, uint32_t n)`:
- With `FELUCCA_UAC_OUT`, it calls `uac_play_take(in, n)`.
- Without that feature, it fills the requested stereo block with zeroes.
- `uac_play_take()` is the BSP routine that writes the computer's audio into the caller's block (rather than mixing it into an existing output block) and returns whether valid playback is available. If not streaming, still priming, or the ring ran dry, the block is silence.

For the default non-feedback playback path, BSP source comments and implementation describe:
- host stream nominally 44.1 kHz;
- FM-1 I2S output clock approximately 44,117.6 Hz;
- the ring-fill-controlled playback resampler adjusts read rate to reconcile the host USB clock and I2S clock;
- the target ring fill is `UO_TGT = 2 * HALF_FRAMES`, approximately 11.6 ms when `HALF_FRAMES=256`;
- the rate adjustment is steered from ring fill, with a stated maximum adjustment step of 1/32768 faster or slower per frame in the relevant path.

This ring target is a buffering control target, not a proven end-to-end latency measurement. Actual host buffering, packet scheduling, ring priming, render scheduling and device output all contribute. No fixed latency bound is established by this source inspection.

If `FELUCCA_UAC_OUT_FEEDBACK=1` is enabled (and its compile-time constraints are met), the computer is instructed by explicit feedback to send at the I2S clock rate; the source documents that this path does not resample the playback samples. This is not the default and is not assumed to be enabled in FM1UNE.

## 5. App callback and pointer lifetime

Pinned `device/main_fm1.c` does the following for each render chunk when `APP_USB_ROUTE` is compiled in and route is enabled:

1. Calls `uac_route_in(uac_in, REND_FRAMES)`.
2. Publishes `uac_in` through the platform's `uac_in_now` pointer.
3. Calls `app_render(..., REND_FRAMES, ...)`.
4. Clears `uac_in_now` immediately after `app_render()` returns.

Pinned `include/plat.h` documents `plat_usb_audio_in()` as valid only during `app_render()`, returning stereo interleaved 24-bit audio in `int32_t` samples, with silence when no computer audio is playing.

Therefore the format presented to the app is not the same as the default USB wire format:
- USB wire default: stereo 16-bit, 44.1 kHz.
- App callback view: stereo interleaved 24-bit signal represented in `int32_t`, converted by the BSP playback routine to the FM-1 render/I2S domain.

The platform scratch buffer is `2 * REND_FRAMES` `int32_t` samples in `.pool`, not a persistent app-owned queue. The app must not retain the pointer after callback return. Any deferred DSP stage must copy the required samples into a preallocated, bounded FM1UNE-owned buffer before the callback ends.

## 6. Important distinction: route vs ordinary playback

With `APP_USB_ROUTE` and `plat_usb_audio_route(1)`, computer playback is read before the app render and made available as the app's input. The platform does not add the same computer playback again after the app render.

With route off (default), computer playback is mixed after the app render by the platform and is not exposed as `plat_usb_audio_in()` to the app.

The route is therefore a real host-fed app input path, not merely a monitor-mix toggle. It remains host-dependent.

## 7. Diagnostics and loss semantics

When the relevant USB statistics feature is compiled, the platform exposes:
- input packet count;
- underrun count (ring ran dry);
- overrun count (ring full);
- missed packet/token count;
- stall count;
- active alternate setting.

These counters are useful diagnostics but do not define FM1UNE policy. FM1UNE must still define how it treats silence, loss, stream stop, reconnect, format/alternate-setting change and stale frames. The BSP's silence output during unavailable playback must not be mistaken for proof of a connected, valid microphone signal.

## 8. Corrections to the previous API-contract note

The earlier note correctly described the app callback pointer format and lifetime, but left sample-rate details open. This exact BSP trace resolves the main directionality issue:
- The computer-to-FM-1 playback ingress is nominally 44.1 kHz by default.
- The 48 kHz option in this BSP source is documented for the opposite FM-1-to-computer recording/input stream, not this playback ingress.
- The playback ingress wire format is 16-bit stereo by default; optional OUT_24 enables a 24-bit alternate setting.
- The app callback receives the converted 24-bit-in-int32 render-domain block.

No claim is made here about which optional flags are enabled in the FM1UNE production target, because that target integration does not yet exist.

## 9. Remaining evidence gaps

- Inspect the actual FM1UNE target build configuration once an owner-approved host-ingress candidate exists; confirm `FELUCCA_UAC_OUT`, `FELUCCA_UAC_OUT_24`, `FELUCCA_UAC_OUT_FEEDBACK`, `APP_USB_ROUTE` and endpoint conflicts.
- Confirm `HALF_FRAMES` and `REND_FRAMES` from that exact build, not from platform defaults.
- Establish exact callback deadline and worst-case copy cost on target.
- Design and prove a bounded app-owned ingress queue, ownership transfer and overflow/underflow policy.
- Measure host-to-app and host-to-output latency on physical hardware.
- Verify actual host operating-system negotiation and selected alternate setting.

## 10. Evidence classification and change boundary

- **Source-inspected:** USB playback endpoint direction, default wire format/rate, optional 24-bit alternate, distinction from 48 kHz recording direction, BSP ring and clock-conversion description, callback block construction, app-facing format and pointer lifetime.
- **Not proven:** exact FM1UNE target flags, physical host negotiation, end-to-end latency, target WCET, app queue correctness, physical microphone-to-FM-1 standalone ingress.
- **Not performed:** build, install, flash, physical test or product-code modification.

Documentation-only. No FM1UNE product source, tests, build configuration, CI workflow, PR, branch topology, release artifact, license or stock firmware changed.
