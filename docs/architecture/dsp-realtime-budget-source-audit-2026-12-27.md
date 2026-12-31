# FM Tune / FM1UNE — DSP realtime budget source audit

Date: 27 December 2026  
Repository: `d5vnphr62h-lang/fm1une`  
Review baseline: PR #24, branch `architecture/firmware-first-feature-parity-2026-12-20`  
HEAD inspected: `de77bcc68ee777260e1408829d4042ff8a0327fa`  
Status: Source inspection only — no target WCET or hardware timing claim.

## Scope and evidence boundary

This review classifies work by execution frequency and identifies source-visible worst-case work in the portable C DSP and current AudioWorklet. It does not claim that the current WebPlayer is the firmware implementation: the worklet calls the WASM adapter, while the portable firmware runtime is a separate C entry point using the same DSP modules. Browser timing is not evidence of FM-1 MCU timing.

A 48 kHz, 128-frame audio block is used below only as a planning example: it represents 2.667 ms of audio time. The actual FM-1 DMA/interrupt quantum, scheduling model, compiler, clock, and deadline margin remain unverified.

## Execution-frequency inventory

| Operation | Current call frequency | Source-visible work |
|---|---|---|
| Dynamics processing | Per sample | High-pass, gate envelope, compressor envelope and gain; compressor path calls `log10f()` and `powf()` per sample when enabled |
| Pitch-shifter | Per sample | Delay-line write, two interpolated delay-head reads when ratio differs from unity, `sinf()`, phase update and wrap |
| Four-band EQ | Per sample | Four cascaded biquad sections; five multiplies plus state updates per section, with finite checks |
| Dynamics configuration | Per AudioWorklet process block | Recomputes several `expf()` coefficients and `powf()` dB conversions even when parameter values are unchanged |
| EQ configuration | Per AudioWorklet process block | Recomputes four biquad coefficient sets using `sinf()`, `cosf()`, `sqrtf()` and `powf()`, even when parameters are unchanged |
| Pitch-ratio slew | Per successful analysis window | Uses `expf()` and `exp2f()`; not called per audio sample in the inspected worklet |
| Pitch guard / quantization | Per analysis result / control event | Bounded scalar checks and small scale-mask search |
| YIN pitch analysis | Every 2048 input samples | Copies the analysis frame, calculates difference and CMND arrays, then selects/refines a candidate |
| Sequencer advance | Per AudioWorklet process block | Advances elapsed sample count and processes step boundaries; bounded by sequence length in the JS adapter |
| Meter telemetry | Every 1024 processed samples | Computes RMS and posts a new message object |
| Pitch telemetry | Per analysis window | Posts a new message object from the audio processing context |

## Source findings

### 1. Dynamics hot path

`dsp-core/src/fm1_dynamics.c::fm1_dynamics_process` performs compressor level conversion using `log10f()` and converts reduction back to linear gain using `powf()` on every processed sample while dynamics are enabled. These transcendental operations are therefore part of the per-sample cost, not just configuration work.

This is a high-priority optimization candidate for a constrained MCU. Any replacement must preserve the transfer curve, attack/release behaviour, threshold boundaries, makeup gain, finite-value handling and C/WASM numerical parity. Possible approaches include a measured approximation or a carefully designed piecewise/table representation, but neither is approved or implemented by this audit.

### 2. Pitch-shifter hot path

`dsp-core/src/fm1_pitch_shifter.c::fm1_pitch_shifter_process` uses a fixed 4096-float state buffer and performs dual-head interpolation when the ratio is not approximately unity. The active path includes `sinf()` for the crossfade weight and `floorf()` for phase wrapping. It is allocation-free, but its worst-case active path is materially more expensive than its unity-ratio path.

Do not reduce the 40 ms delay span, 5 ms minimum delay, interpolation quality or buffer capacity based on source inspection alone. First define acceptable audio quality and measure the target cost at representative ratios and transitions.

### 3. EQ and dynamics coefficients are recomputed every block

In `web-player/worklet/fm1-media-processor.js::process`, the worklet calls `dynamicsConfigure()` on every process invocation and calls `eqConfigure()` whenever processing is enabled. The C implementations recalculate coefficients on every call. Their internal guards only control initialization/reset behaviour; they do not skip coefficient calculation when controls and sample rate are unchanged.

This creates avoidable block-level work:
- dynamics configuration evaluates multiple exponentials and dB-to-linear power conversions;
- EQ configuration evaluates trigonometric and square-root/power expressions for all four bands.

The firmware design should publish a validated parameter snapshot and recalculate coefficients only when relevant controls or sample rate change. The update must be applied at a defined audio-block boundary and must not race with processing. This is a design recommendation, not an implemented change.

### 4. Browser-only character effects also contain expensive per-sample math

The current worklet's optional effects add further hot-path cost:
- robot mode calls `Math.sin()` per sample;
- telephone mode calculates two `Math.exp()` coefficients inside the sample loop, although sample rate and cutoff constants are unchanged during a block;
- the active capture path applies `Math.tanh()` per sample.

These are WebPlayer/WASM-adapter surrounding-path findings, not proof that the corresponding code exists in the portable C firmware runtime. For firmware parity, decide explicitly whether these effects are required, then implement and budget them in the target DSP rather than assuming the browser implementation is already portable.

### 5. YIN analysis is a periodic synchronous workload

The worklet uses a 2048-sample analysis window and a stride of four in the difference-function loop. At 48 kHz, a new full window is analysed every 42.67 ms after the window is filled.

For the configured 65 Hz lower bound:
- `maxLag = min(floor(48000 / 65), floor(2048 / 2) - 1) = 738`;
- the inner loop visits approximately 328 positions per lag;
- the difference calculation therefore performs approximately 242,000 delta-square accumulation iterations per analysis window in the maximum-lag case, before CMND, candidate search, interpolation and message work.

This is a source-derived operation-count estimate, not a measured cycle count. Since `estimatePitch()` is called synchronously from `process()`, one audio callback can contain both its normal sample loop and the full analysis workload. Average CPU utilization alone would not demonstrate that every callback meets its deadline.

For firmware, the analysis workload should be scheduled or budgeted separately from the sample-consumption path. Options such as incremental analysis, a lower-rate analysis task or a bounded work quota require an explicit latency/accuracy contract and measured target behaviour; no option is selected here.

### 6. Sequencer and telemetry

The inspected worklet advances the sequencer once per audio block and posts sequence-state messages only on transitions. The sequence length is capped at 32 and the JS transition loop has an explicit transition bound. This is structurally bounded, although target timing and worst-case boundary behaviour still require measurement.

Meter messages are posted every 1024 samples and pitch messages on analysis windows. These allocations and message operations are browser-specific. A firmware implementation should use bounded telemetry snapshots/counters and avoid unbounded formatting or message construction in an audio interrupt.

## Planning arithmetic — not target evidence

At 48 kHz:
- 128 frames correspond to 2.667 ms of audio time;
- 2048 frames correspond to 42.667 ms;
- 1024-frame meter intervals correspond to 21.333 ms.

The 2.667 ms figure is a useful candidate deadline for a 128-frame target block, not confirmation that the FM-1 uses that exact quantum. No source inspected here provides target clock cycles, WCET, interrupt overhead, DMA timing or deadline margin.

## Recommended firmware design gates

1. **Separate sample path from analysis path.** The audio interrupt must not be forced to execute a complete YIN window as an unbounded synchronous side task.
2. **Move coefficient generation out of the steady-state block path.** Generate complete EQ/dynamics coefficient snapshots only when controls or sample rate change; adopt them atomically at a block boundary.
3. **Measure expensive functions on the actual target.** Profile dynamics enabled/disabled, pitch ratio unity/active/extreme, all EQ bands, and each required character effect.
4. **Measure worst-case combinations, not isolated averages.** Include pitch analysis coincident with an audio block, MIDI/control bursts, telemetry, UI/display traffic and maximum enabled processing.
5. **Keep the callback allocation-free and nonblocking.** No heap allocation, locks, waits, filesystem/transport work or unbounded loops in the audio interrupt.
6. **Preserve numerical contracts.** Any approximation or algorithm replacement requires canonical fixtures, C reference comparisons and explicit error bounds for pitch ratio, compressor gain and EQ response.
7. **Record target evidence.** Require compiler/optimization flags, clock, sample rate, block size, cycles or timer measurements, max/percentile callback duration, underrun counters and remaining deadline margin.

## Evidence classification

- **Source-inspected:** per-sample dynamics uses `log10f()` and `powf()`; active pitch shifting uses `sinf()`; EQ and dynamics coefficients are recalculated on each worklet process block; YIN analysis runs synchronously from the worklet process path.
- **Calculated:** analysis-window cadence and approximate YIN inner-loop iteration count at 48 kHz / 65 Hz.
- **Recommended, not implemented:** dirty-parameter coefficient updates, analysis scheduling separation, target profiling and numerical parity gates.
- **Not established:** FM-1 target WCET, actual DMA quantum, MCU clock margin, real-time safety, audible quality under optimizations, or hardware performance.

No product code, firmware, WebPlayer implementation, branch protection, license, merge state or hardware state was changed by this audit.
