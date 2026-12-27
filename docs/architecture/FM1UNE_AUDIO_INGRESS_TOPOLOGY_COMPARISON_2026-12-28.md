# FM1UNE audio-ingress topology comparison — 2026-12-28

Status: architecture research / documentation-only / owner decision pending.

## 1. Purpose and scope

Compare plausible audio-ingress topologies for FM1UNE against the exact FM-1 platform and BSP evidence inspected for this repository. This document does not select a product topology, define a hardware modification, or authorize implementation.

Evidence baseline:
- `fm1-base`: `ef33f45cd9ed0b999e897378cb549922cf6f0176`
- Exact BSP gitlink: `hugelton/felucca-bsp@5e54988edf17cb2c189de1c1abbfcbbc92541824`
- FM1UNE docs branch parent at time of writing: `b58c7f980a6dc978596bd0541be24ff7e293887e`
- Related product-path audit: `FM1UNE_GATE_O1_PRODUCT_AUDIO_PATH_STATUS_2026-12-28.md`
- Related BSP audit: `FM1UNE_GATE_O1BSP_EXACT_BSP_AUDIO_DMA_CPU1_AUDIT_2026-12-28.md`

The baseline is source inspection, not physical hardware validation. No target microphone capture, end-to-end voice path, or measured input latency has been demonstrated.

## 2. Platform facts that constrain the design

1. FM-1 ALNK0 is a stereo Q23 double-buffer DMA **output** path. It is not a microphone, line-input, or duplex codec interface.
2. The documented computer-to-FM-1 USB playback route is exposed through `APP_USB_ROUTE` and `plat_usb_audio_in()`. The samples are callback-scoped during `app_render()`. This is a potential host-fed ingress, not a local microphone input.
3. FM-1 audio capture/output-to-computer is a distinct USB capture direction. It must not be confused with USB playback into the app.
4. The inspected USB-host documentation concerns MIDI/controllers and optional USB drive. It does not establish generic USB Audio Class microphone-host support.
5. The inspected ADC facilities concern battery/panel sensing; they do not establish an audio ADC input.
6. Bluetooth audio output (A2DP source) is documented. Bluetooth audio reception into the application is not established.
7. ALNK0 output DMA has a strict half-buffer refill deadline. The free-half index is a snapshot, not a queued ownership transfer. Late refill repeats old samples; late writes can overlap DMA reads. This is an output constraint, not an ingress mechanism.
8. No general FM1UNE RTOS task, generic SPSC queue, C11 atomic publication, or generic ISR-to-worker contract was found in the inspected source closure.

## 3. Candidate topology comparison

### A. Built-in FM-1 microphone / analogue line input

- Signal source: microphone or analogue line directly into the FM-1.
- Connector / analogue front end: unknown; no supported audio input connector or audio ADC path was found in the inspected BSP.
- Platform support: **not evidenced**. ALNK0 is output-only; ADC references inspected are not audio capture.
- Channels / format / rate: unknown.
- Latency: cannot be estimated until the actual codec/ADC and driver path are identified.
- Buffer and ownership: cannot be designed responsibly without the capture DMA/ISR contract and buffer topology.
- Failure handling: clipping, input unplug, overrun and clock-loss behaviour unknown.
- Standalone operation: desirable if hardware exists, but not currently evidenced.
- Assessment: **blocked by missing hardware/platform evidence**. Do not treat this as an available FM-1 capability.

### B. Computer-fed USB playback into the FM-1 application

- Signal source: a computer-side application or audio interface captures the microphone/line source and sends audio to the FM-1 through the documented USB playback route.
- Connector / direction: computer → USB playback → FM-1 app. This is the direction represented by `APP_USB_ROUTE` / `plat_usb_audio_in()`.
- Platform support: **documented platform route exists**; FM1UNE product integration is absent in the inspected repository.
- Channels / format / rate: exact application-facing contract must be read from the pinned platform headers and verified against the actual target configuration before implementation. Do not assume 44.1 kHz or 48 kHz from browser/WebPlayer settings.
- Latency: includes host capture, host buffering, USB transport and FM-1 callback scheduling. No end-to-end measurement exists.
- Buffer and ownership: samples are callback-scoped during `app_render()`; any consumer needing later processing must copy into explicitly owned bounded storage. Queue depth, overflow policy and producer/consumer synchronization remain to be designed against the real callback contract.
- Failure handling: host disconnect, stream stop, format change, underflow and stale samples need explicit state transitions and recovery rules.
- Standalone operation: **no**; requires a connected host to supply the audio.
- Assessment: **best-supported platform ingress candidate**, but only for host-attached operation. This is not a built-in microphone solution and is not yet an approved product choice.

### C. External USB microphone connected directly to the FM-1

- Signal source: USB microphone or USB audio interface attached to the FM-1 host port.
- Platform support: **not evidenced**. The inspected USB-host facilities do not establish USB Audio Class host enumeration, isochronous audio endpoints, clock handling or capture buffers.
- Channels / format / rate: unknown and device-dependent.
- Latency: unknown; would depend on UAC support, isochronous scheduling, buffering and application integration.
- Buffer and ownership: no supported capture-buffer contract identified.
- Failure handling: enumeration, alternate-setting negotiation, clock drift, packet loss and device removal are all unproven.
- Standalone operation: potentially yes, if UAC host support and power requirements are established.
- Assessment: **unsupported / research required**. Do not infer support from USB MIDI/controller or USB-drive support.

### D. Bluetooth audio input to FM-1

- Signal source: Bluetooth microphone/audio transmitter or phone.
- Platform support: **not evidenced**. The inspected platform documentation establishes Bluetooth audio output (A2DP source), not an application-facing Bluetooth audio sink/receiver.
- Channels / format / rate: unknown.
- Latency: codec and buffering latency likely material, but cannot be quantified from current evidence.
- Buffer and ownership: no receive-stream contract identified.
- Failure handling: pairing, reconnect, codec negotiation and discontinuity handling unproven.
- Standalone operation: could be host-independent after pairing, but not established.
- Assessment: **not a viable evidenced ingress path at present**.

### E. Browser/mobile microphone capture in the WebPlayer

- Signal source: microphone captured by the browser through `getUserMedia` and processed through the Web Audio / AudioWorklet path.
- Platform support: browser path is evidenced in WebPlayer testing; iOS Safari reports `getUserMedia=true`, `AudioContext=true`, `worklet=true`, while Web MIDI is unavailable there. This is a browser-host path, not FM-1 firmware ingress.
- Channels / format / rate: browser-selected device format and Web Audio graph rate; must be negotiated/observed at runtime rather than assumed to equal FM-1 firmware rate.
- Latency: browser capture, audio graph and any bridge/transport add latency. Current browser results do not prove a firmware round trip.
- Buffer and ownership: Web Audio callback/worklet ownership is distinct from firmware DMA ownership. A bridge must explicitly define frame format, sequence/timestamp, bounded buffering, backpressure and disconnect behaviour.
- Failure handling: permission denial, route changes, interruptions, browser suspension and device loss need browser-specific handling.
- Standalone operation: works on a phone/tablet without FM-1 firmware, but it does not make the FM-1 a standalone vocal processor.
- Assessment: **supported WebPlayer development/test path**, not evidence of physical FM-1 audio input.

### F. External audio interface connected to a computer, then USB-fed to FM-1

- Signal source: microphone/line → computer-connected audio interface → host audio application → USB playback route into FM-1.
- Platform support: the final computer → FM-1 leg is the documented USB playback route. The audio interface and host routing are external to FM-1.
- Channels / format / rate: determined by the interface and host application, then constrained by the exact FM-1 USB playback contract. Requires explicit format/rate conversion policy if they differ.
- Latency: analogue interface, host driver, host application buffering and USB/FM-1 callback all contribute. Must be measured end-to-end.
- Buffer and ownership: host-side buffering plus the callback-scoped FM-1 input. FM1UNE must copy into owned storage before deferred processing.
- Failure handling: host device loss, host app stop, USB disconnect and format renegotiation require explicit handling.
- Standalone operation: **no**; requires computer and interface.
- Assessment: a practical host-attached variant of B when a known microphone preamp/interface is required. It does not solve standalone capture.

## 4. Comparative summary

| Topology | Evidence status | Standalone FM-1 | Main unresolved issue |
|---|---|---:|---|
| Built-in analogue mic/line | Not evidenced | Unknown | Actual input hardware and driver |
| Computer → USB playback | Platform route documented; FM1UNE integration absent | No | Exact format/rate and bounded app integration |
| Direct USB microphone | Not evidenced | Potentially | USB Audio Class host support |
| Bluetooth audio input | Not evidenced | Potentially | Audio sink/receive support |
| Browser/mobile mic | Browser path evidenced only | No firmware proof | No firmware bridge / physical ingress proof |
| Interface → computer → FM-1 | Final USB leg documented | No | Host routing and end-to-end latency |

## 5. Cross-cutting engineering requirements

Any selected topology must define, before implementation:

1. **Canonical input frame:** channel count, signedness, integer/float representation, valid bits, endianness and interleaving.
2. **Clock contract:** nominal and actual sample rate, clock source, drift policy, resampling location and rate-change behaviour.
3. **Ownership:** exact producer, consumer and exclusive writer for each buffer/runtime/workspace; callback-scoped pointers must not escape their lifetime.
4. **Bounded buffering:** fixed capacity, maximum tolerated latency, overflow/underflow policy, stale-frame handling and observable counters.
5. **Concurrency:** ISR/callback-to-worker handoff, memory-ordering or interrupt-masking proof, and a single exclusive mutating owner for each runtime state group.
6. **Lifecycle:** start, stop, disconnect, reconnect, route change, format change and error recovery.
7. **Output coordination:** ALNK0 half-buffer deadline remains a separate real-time constraint; ingress processing must not block or overrun output refill.
8. **Evidence:** target build/link, static RAM/stack accounting, target WCET under realistic load, then physical hardware capture and end-to-end latency measurement.

## 6. Evidence gaps / next verification gates

- Confirm the exact `plat_usb_audio_in()` sample format, channel count, callback lifetime and configured rate from pinned headers/source; record exact line-level evidence.
- Determine whether the FM-1 hardware has any undocumented or board-specific audio input circuit not represented by the inspected BSP. This requires authoritative schematic/board evidence, not inference.
- If direct USB microphone is considered, locate explicit UAC host driver and isochronous capture support in the exact firmware/BSP dependency closure.
- If Bluetooth ingress is considered, locate an application-facing sink/receiver API and codec/stream contract.
- For browser ingress, keep browser capture and firmware capture claims separate; specify a real bridge only if host-attached operation is selected.
- Measure end-to-end latency and target WCET only after the owner selects a topology and a source path is implementable.

## 7. Owner decision required

The architecture evidence supports one narrow conclusion: **computer-fed USB playback is the only FM-1 firmware ingress route currently documented in the inspected platform source**. It is host-dependent and has no FM1UNE product integration yet. All other direct physical FM-1 capture paths remain unproven.

No topology is selected by this document.

The single product decision needed to proceed is:

**Must FM1UNE accept a microphone/line signal directly on the FM-1 and operate without a connected computer, or is computer-attached audio ingress acceptable?**

If direct standalone capture is mandatory, the next task is hardware/BSP feasibility research, not DSP implementation. If host-attached ingress is acceptable, the next task is to extract the exact USB playback frame/rate/callback contract and draft the ingress ownership and buffering design.

## 8. Change and safety boundary

Documentation only. No product source, firmware runtime, DSP, tests, build configuration, CI workflow, PR, branch topology, release artifact, license or stock firmware changed by this analysis. No firmware was installed or flashed. This document does not authorize hardware modification or deployment.
