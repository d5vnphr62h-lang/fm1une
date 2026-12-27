# FM1UNE USB playback ingress: exact platform API contract — 2026-12-28

Status: source-inspected platform contract; FM1UNE integration not implemented; no hardware validation.

## 1. Pinned source identity

- Repository: `tidelands/fm1-base`
- Commit: `ef33f45cd9ed0b999e897378cb549922cf6f0176`
- `include/plat.h` blob: `ecb572674df5611e60394f05931ffe12bc7fe7db`
- `device/main_fm1.c` blob: `aa44ab6ab649cc2edbff05ac2e4c784928f9916b`
- `device/plat_fm1.c` blob: `8a1da27fd740ee305690dcb4e716d6e792760be0`
- BSP gitlink: `hugelton/felucca-bsp@5e54988edf17cb2c189de1c1abbfcbbc92541824`

This document narrows the computer-to-FM-1 playback route only. It does not claim that a physical microphone can connect directly to the FM-1.

## 2. Compile-time and runtime gates

- The route is conditional on `#define APP_USB_ROUTE` in the app's `app.h`.
- In `device/plat_fm1.c`, `FM1B_USB_ROUTE` maps to `FELUCCA_UAC_OUT` only when `APP_USB_ROUTE` is defined.
- Without this route, `plat_usb_audio_route()` / `plat_usb_audio_in()` do not provide an input block and no block is kept.
- The USB Audio Class platform feature must also be enabled in the FM-1 build configuration; this is not established by the current FM1UNE CI-only bring-up app.
- `plat_usb_audio_route(int on)` sets the route request. The platform reads the request once per render chunk; a change takes effect on the next chunk.
- When routing is on, computer playback is consumed by the app and is no longer played after the app render. When routing is off (default), computer playback is mixed after the app render at the platform's USB playback gain.

## 3. Application-facing input block

The pinned `include/plat.h` documents:

```c
const int32_t *plat_usb_audio_in(void);
```

Contract stated by the header:
- Valid only during `app_render()` while the route is on.
- Returns 0 with route off, outside `app_render()`, or without the USB audio output stream.
- Stereo interleaved samples.
- 24-bit audio represented in `int32_t`.
- Full-level range documented as `+/-8388607`.
- Input is at the level sent by the computer; `plat_usb_play_gain` is not applied to the routed app input.

The pointer is not a persistent ownership transfer. The app must not retain it after `app_render()`. Any deferred worker or DSP stage must receive data copied into a separately owned buffer before the callback returns.

## 4. Render granularity and storage

In pinned `device/main_fm1.c`:
- `REND_FRAMES` is defined as `HALF_FRAMES`.
- `HALF_FRAMES` is supplied by the platform/app block configuration; the source comment describes the default I2S half as 256 frames, but this must not be treated as an immutable FM1UNE contract without checking the actual target build configuration.
- The render loop calls `app_render(o + 2*k, REND_FRAMES, ...)` for each render chunk.
- With `FM1B_USB_ROUTE`, the platform has a static `uac_in[2 * REND_FRAMES]` buffer in section `.pool`, explicitly described as outside the RAM apps count on.
- When route is enabled, `uac_route_in(uac_in, REND_FRAMES)` fills that block, then `uac_in_now = uac_in` before `app_render()`.
- Immediately after `app_render()`, `uac_in_now = 0`.

Consequences:
1. The input pointer is a view over a platform-owned scratch block, not a queue.
2. The pointer lifetime is exactly the app-render call window.
3. The app must copy into an owned bounded buffer for asynchronous processing.
4. Any copy or processing performed synchronously inside `app_render()` consumes the same real-time render budget as the output path.

## 5. Sample-rate and format boundaries

Confirmed:
- The app-facing sample representation is stereo interleaved signed `int32_t`, with 24-bit signal range as documented above.
- `device/main_fm1.c` defines `FS 44100u` for the platform render/output budget.
- The USB Audio Class statistics expose the selected input alternate setting (`in_alt`) and packet/underrun/overrun/missed/stall counters through `plat_usb_audio_stats()` when `APP_USB_STATS` is enabled.

Not yet proven from the inspected app-facing contract:
- The exact set of USB host-negotiated playback sample rates and alternate settings supported on this pinned build.
- Whether every accepted USB playback rate is resampled to the app's `FS` before `uac_route_in()`, and the exact resampling/filter/clock-drift behaviour.
- Whether the platform's render rate is configurable in the FM1UNE target build and how that interacts with the USB playback endpoint.
- Any fixed end-to-end latency bound.

Therefore, do not hardcode a 44.1 kHz input assumption solely from `#define FS 44100u`. The app-facing sample format is documented, but the negotiated USB rate and conversion details need a further exact-source trace.

## 6. Diagnostics and failure visibility

When `APP_USB_STATS` is enabled, `plat_usb_audio_stats()` exposes:
- `in_packets`
- `in_underruns`
- `in_overruns`
- `in_missed`
- `in_stalls`
- `in_alt`

The header describes these as input-stream counters including packets sent, ring run dry, ring full, an IN token finding nothing, and the computer stopping reads. These are platform counters, not an FM1UNE ingress health policy.

FM1UNE still needs explicit application semantics for:
- no active USB stream / `in_alt == 0`;
- silence versus missing/stale input;
- input underrun and overrun thresholds;
- disconnect and reconnect;
- host sample-rate or alternate-setting changes;
- bounded queue overflow and stale-frame discard;
- DSP reset/re-prime after discontinuity.

No application-level recovery behaviour is implemented by this documentation.

## 7. Integration constraints for a future owner-approved design

A future design must:
1. Read the platform input only inside `app_render()`.
2. Copy the exact frame count into a preallocated, bounded FM1UNE-owned ingress buffer before returning.
3. Define producer/consumer ownership and synchronization using a target-proven mechanism; do not infer atomicity from the `volatile` pointer in the platform wrapper.
4. Define overflow, underflow, discontinuity and reconnect behaviour.
5. Keep all copy and synchronous work within the ALNK0 render deadline; expensive pitch detection/correction should not be assumed safe in the callback without target WCET evidence.
6. Include the `APP_USB_ROUTE` and USB Audio Class configuration in an isolated CI target candidate only after an owner-approved topology decision.
7. Verify actual `HALF_FRAMES`, USB alternate settings, sample-rate conversion, pool usage and runtime counters from the exact built target.
8. Measure end-to-end host-to-FM-1 latency and target WCET before claiming real-time suitability.

## 8. Evidence classification

- **Source-inspected:** API direction, pointer lifetime, stereo interleaved int32/24-bit representation, route gating, route behaviour, render chunk use, `.pool` scratch buffer and diagnostics API.
- **Not proven:** exact negotiated USB input rates, resampling details, fixed latency, FM1UNE product integration, target WCET and physical microphone-to-FM-1 path.
- **Not performed:** target build for this ingress path, install, flash, hardware test or end-to-end measurement.

## 9. Change boundary

Documentation only. No product source, firmware runtime, DSP, tests, build configuration, CI workflow, PR, branch topology, release artifact, license or stock firmware changed by this analysis. No firmware was installed or flashed.
