const PITCH_RMS_FLOOR = 0.0025;
const YIN_DECIMATOR_FIR = new Float32Array([
  1.289353789e-19, -0.000005785870295, 0.00002818877021, 0.00008246457356, -0.00006786918560, -0.0003023738769, 2.333412388e-18, 0.0006870297063, 0.0003640876377, -0.001147038559, -0.001248098246, 0.001411033083, 0.002814149985, -0.0009882957456, -0.005007293454, -0.0007856392354, 0.007381244829, 0.004593624974, -0.008968592666, -0.01089268422, 0.008242059735, 0.01965470706, -0.003129513983, -0.03019675492, -0.009176836415, 0.04119397269, 0.03365837949, -0.05091143766, -0.08624674162, 0.05760904479, 0.3113560585, 0.4399978196, 0.3113560585, 0.05760904479, -0.08624674162, -0.05091143766, 0.03365837949, 0.04119397269, -0.009176836415, -0.03019675492, -0.003129513983, 0.01965470706, 0.008242059735, -0.01089268422, -0.008968592666, 0.004593624974, 0.007381244829, -0.0007856392354, -0.005007293454, -0.0009882957456, 0.002814149985, 0.001411033083, -0.001248098246, -0.001147038559, 0.0003640876377, 0.0006870297063, 2.333412388e-18, -0.0003023738769, -0.00006786918560, 0.00008246457356, 0.00002818877021, -0.000005785870295, 1.289353789e-19
]);

class Fm1MediaProcessor extends AudioWorkletProcessor {
  static isBelowPitchRmsFloor(rms) {
    // C stores RMS as float before comparing with the float threshold.
    return Math.fround(rms) < Math.fround(PITCH_RMS_FLOOR);
  }

  // Standalone JS mirror of fm1_pitch_detect_yin_lag_bounded().
  // Kept out of estimatePitch(): this is a parity/reference path, not the
  // active AudioWorklet detector. Float32 writes mirror C float assignments.
  static detectYinLagBounded(samples, sampleRate) {
    const invalid = { voiced: false, frequencyHz: 0, confidence: 0, rms: 0, minLag: 0, maxLag: 0, bestLag: 0, candidateLag: 0, correction: 0, difference: [], cmnd: [] };
    const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(Float32Array.prototype), Symbol.toStringTag
    )?.get;
    if (!ArrayBuffer.isView(samples) || !typedArrayTagGetter ||
        typedArrayTagGetter.call(samples) !== 'Float32Array' ||
        !Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 0xFFFFFFFF ||
        samples.length < 256 || samples.length > 8192) return invalid;
    const count = samples.length;
    let energy = 0;
    for (let i = 0; i < count; i++) {
      const value = samples[i];
      if (!Number.isFinite(value)) return invalid;
      energy += value * value;
      if (!Number.isFinite(energy)) return invalid;
    }
    const rms = Math.fround(Math.sqrt(energy / count));
    if (!Number.isFinite(rms)) return invalid;
    if (rms < Math.fround(PITCH_RMS_FLOOR)) return { ...invalid, rms };

    const minLag = Math.max(2, Math.floor(sampleRate / 1000));
    const maxLag = Math.min(Math.floor(sampleRate / 65), Math.floor(count / 2) - 1);
    const result = { ...invalid, rms, minLag, maxLag };
    if (maxLag <= minLag + 1) return result;
    const difference = new Float32Array(Math.floor(count / 2));
    const cmnd = new Float32Array(Math.floor(count / 2));
    difference[0] = 0;
    cmnd[0] = 1;
    for (let lag = 1; lag <= maxLag; lag++) {
      let sum = 0;
      const overlap = count - lag;
      for (let i = 0; i < overlap; i++) {
        const delta = samples[i] - samples[i + lag];
        sum += delta * delta;
      }
      if (!Number.isFinite(sum)) return result;
      difference[lag] = Math.fround(sum);
      if (!Number.isFinite(difference[lag])) return result;
    }
    let cumulative = 0;
    for (let lag = 1; lag <= maxLag; lag++) {
      cumulative += difference[lag];
      if (!Number.isFinite(cumulative)) return result;
      cmnd[lag] = Math.fround(cumulative > 0
        ? difference[lag] * lag / cumulative : 1);
    }
    // C populates caller-owned diagnostic scratch arrays before its later
    // unvoiced / minimum-cycle rejection branches. Preserve those values in
    // the reference result even when no voiced estimate is returned.
    result.difference = Array.from(difference.slice(0, maxLag + 1));
    result.cmnd = Array.from(cmnd.slice(0, maxLag + 1));
    let bestLag = minLag;
    let best = cmnd[minLag];
    for (let lag = minLag + 1; lag <= maxLag; lag++) {
      if (cmnd[lag] < best) { best = cmnd[lag]; bestLag = lag; }
    }
    result.bestLag = bestLag;
    if (best > Math.fround(0.35)) return result;
    let candidate = bestLag;
    const tolerance = Math.fround(0.02);
    for (let lag = minLag; lag < maxLag; lag++) {
      const leftValue = lag > minLag ? cmnd[lag - 1] : cmnd[lag];
      if (cmnd[lag] <= leftValue && cmnd[lag] <= cmnd[lag + 1] &&
          cmnd[lag] <= Math.fround(best + tolerance)) {
        candidate = lag;
        break;
      }
    }
    result.candidateLag = candidate;
    if (count / candidate < 3.5) return result;
    const left = cmnd[candidate > minLag ? candidate - 1 : minLag];
    const center = cmnd[candidate];
    const right = cmnd[candidate < maxLag ? candidate + 1 : maxLag];
    const denominator = Math.fround(Math.fround(left - Math.fround(2 * center)) + right);
    let correction = 0;
    if (Math.abs(denominator) > 1e-12) {
      correction = Math.fround(Math.fround(
        Math.fround(0.5) * Math.fround(left - right)) / denominator);
    }
    correction = Math.max(-1, Math.min(1, correction));
    result.correction = correction;
    let period = Math.fround(candidate + correction);
    if (!Number.isFinite(period)) return result;
    period = Math.max(minLag, Math.min(maxLag, period));
    const frequencyHz = Math.fround(sampleRate / period);
    if (!Number.isFinite(frequencyHz) || !(frequencyHz > 0)) return result;
    return {
      ...result,
      voiced: true,
      frequencyHz,
      confidence: Math.max(0, Math.min(1, Math.fround(1 - center))),
      difference: Array.from(difference.slice(0, maxLag + 1)),
      cmnd: Array.from(cmnd.slice(0, maxLag + 1))
    };
  }

  constructor(options = {}) {
    super();
    const wasmModule = options.processorOptions?.dspModule;
    if (!(wasmModule instanceof WebAssembly.Module)) {
      throw new Error('FM1UNE shared DSP WebAssembly module is required');
    }
    const wasmInstance = new WebAssembly.Instance(wasmModule, {});
    wasmInstance.exports._initialize?.();
    const wasmExports = wasmInstance.exports;
    const getExport = (name) => wasmExports[name] ?? wasmExports['_' + name];
    this.sharedDsp = {
      quantizeMidi: getExport('fm1_wasm_quantize_midi'),
      pitchGuardReset: getExport('fm1_wasm_pitch_guard_reset'),
      pitchGuardUpdate: getExport('fm1_wasm_pitch_guard_update'),
      resetPitch: getExport('fm1_wasm_pitch_ratio_reset'),
      pitchRatio: getExport('fm1_wasm_pitch_ratio_update'),
      pitchShifterInit: getExport('fm1_wasm_pitch_shifter_init'),
      pitchShifterReset: getExport('fm1_wasm_pitch_shifter_reset'),
      pitchShifterProcess: getExport('fm1_wasm_pitch_shifter_process'),
      dynamicsConfigure: getExport('fm1_wasm_dynamics_configure'),
      dynamicsReset: getExport('fm1_wasm_dynamics_reset'),
      dynamicsProcess: getExport('fm1_wasm_dynamics_process'),
      eqConfigure: getExport('fm1_wasm_eq_configure'),
      eqReset: getExport('fm1_wasm_eq_reset'),
      eqProcess: getExport('fm1_wasm_eq_process'),
      sequenceResolveNote: getExport('fm1_wasm_sequence_resolve_note'),
      sequenceStepSamples: getExport('fm1_wasm_sequence_step_samples'),
      sequenceNextIndex: getExport('fm1_wasm_sequence_next_index')
    };
    if (Object.values(this.sharedDsp).some((fn) => typeof fn !== 'function')) {
      throw new Error('FM1UNE shared DSP WebAssembly exports are incomplete');
    }
    this.sharedDsp.resetPitch();
    this.sharedDsp.pitchGuardReset();
    if (!this.sharedDsp.pitchShifterInit(sampleRate)) {
      throw new Error('FM1UNE shared pitch shifter does not support this sample rate');
    }
    this.sequence = null;
    this.sequenceIndex = 0;
    this.sequenceElapsedSamples = 0;
    this.sequenceRunning = false;
    this.sequenceTargetMidi = null;
    this.sequenceLastNote = -1;
    this.sequenceRest = true;
    this.sequenceFxPunch = 'none';
    this.sequenceRetune = 0;
    this.params = {
      version: 1, mode: 'scale', activeTargetMidi: null, fallbackMode: 'scale',
      rootPc: 0, scaleMask: 0xAB5, retune: 24, flex: 48, humanize: 12, vibrato: 0,
      inputGain: 96, outputLevel: 100, gateThreshold: 24, compThreshold: 76, compRatio: 24, compMakeup: 0, eqHighpass: 24, eqLowMid: 64, eqPresence: 64, eqAir: 0, monitorEnabled: false, feedbackEnabled: false, bypass: false, algorithm: 0
    };
    this.sampleCount = 0;
    this.sumSquares = 0;
    this.monitorSumSquares = 0;
    this.recordSumSquares = 0;
    this.peak = 0;
    // Capture 4096 original samples, low-pass and decimate to 2048 before YIN.
    this.analysisSize = 4096;
    this.analysisHop = 2048;
    this.detectorSize = 2048;
    this.analysisBuffer = new Float32Array(this.analysisSize * 2);
    this.writeIndex = 0;
    this.samplesSinceAnalysis = 0;
    this.analysisSamples = 0;
    this.analysisFrame = new Float32Array(this.analysisSize);
    this.decimatedFrame = new Float32Array(this.detectorSize);
    // Match the portable C detector's float scratch buffers. Typed-array
    // writes round each difference/CMND value to IEEE-754 binary32.
    this.difference = new Float32Array(Math.floor(this.detectorSize / 2));
    this.cmnd = new Float32Array(Math.floor(this.detectorSize / 2));
    this.feedbackBuffer = new Float32Array(Math.max(1, Math.floor(sampleRate * 0.28)));
    this.feedbackIndex = 0;
    this.robotPhase = 0;
    this.telephoneLow = 0;
    this.telephoneHigh = 0;
    this.telephoneInput = 0;
    this.pitchRatio = 1;
    this.pitchRatioTarget = 1;
    this.unvoicedFrames = 0;
    this.eqCoefficients = Array.from({length:4},()=>new Float64Array(5));
    this.eqStates = Array.from({length:4},()=>({x1:0,x2:0,y1:0,y2:0}));
    this.port.onmessage = ({ data }) => {
      if (!data || typeof data !== 'object') return;
      if (data.type === 'sequence') {
        this.setSequence(data.sequence);
        return;
      }
      if (data.type === 'transport') {
        if (data.action === 'start') this.startSequence();
        else if (data.action === 'stop') this.stopSequence();
        return;
      }
      if (data.type !== 'params' || data.version !== 1) return;
      const next = { ...this.params };
      const integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
      if (['target-key','scale','bypass'].includes(data.mode)) next.mode = data.mode;
      if (data.activeTargetMidi === null || integer(data.activeTargetMidi, 0, 127)) next.activeTargetMidi = data.activeTargetMidi;
      if (['scale','bypass'].includes(data.fallbackMode)) next.fallbackMode = data.fallbackMode;
      if (integer(data.rootPc,0,11)) next.rootPc = data.rootPc;
      if (integer(data.scaleMask,0,4095)) next.scaleMask = data.scaleMask;
      for (const key of ['retune','flex','humanize','vibrato','inputGain','outputLevel','gateThreshold','compThreshold','compRatio','compMakeup','eqHighpass','eqLowMid','eqPresence','eqAir']) {
        if (integer(data[key],0,127)) next[key] = data[key];
      }
      if (typeof data.monitorEnabled === 'boolean') next.monitorEnabled = data.monitorEnabled;
      if (typeof data.feedbackEnabled === 'boolean') next.feedbackEnabled = data.feedbackEnabled;
      if (typeof data.bypass === 'boolean') next.bypass = data.bypass;
      if (integer(data.algorithm,0,2)) next.algorithm = data.algorithm;
      const wasBypassed = this.params.bypass || this.params.mode === 'bypass';
      const willBeBypassed = next.bypass || next.mode === 'bypass';
      if (wasBypassed !== willBeBypassed) {
        this.sharedDsp.pitchShifterReset();
        this.sharedDsp.eqReset();
        this.pitchRatio = 1;
        this.pitchRatioTarget = 1;
      }
      this.params = next;
    };
  }

  setSequence(sequence) {
    if (!sequence || typeof sequence !== 'object') return false;
    const bpm = Number(sequence.bpm);
    const swing = Number(sequence.swing);
    const length = Number(sequence.length);
    if (typeof sequence.loop !== 'boolean' || !Number.isFinite(bpm) || bpm < 40 || bpm > 240 ||
        !Number.isFinite(swing) || swing < 0 || swing > 0.75 ||
        !Number.isInteger(length) || length < 1 || length > 32 ||
        !Array.isArray(sequence.steps) || sequence.steps.length < length) {
      return false;
    }
    const steps = [];
    for (let i = 0; i < length; i++) {
      const step = sequence.steps[i];
      if (!step || !Number.isInteger(step.note) || step.note < -1 || step.note > 127 ||
          typeof step.tie !== 'boolean' ||
          !Number.isFinite(step.retune_ms) || step.retune_ms < 0 || step.retune_ms > 500 ||
          !['none', 'delay_throw', 'oct_down', 'oct_up', 'telephone', 'robot'].includes(step.fx_punch)) {
        return false;
      }
      steps.push({
        note: step.note,
        tie: step.tie,
        retune_ms: step.retune_ms,
        fx_punch: step.fx_punch
      });
    }
    const wasRunning = this.sequenceRunning;
    this.sequence = {
      bpm, swing, length, loop: Boolean(sequence.loop), steps
    };
    this.sequenceIndex = Math.min(this.sequenceIndex, length - 1);
    this.sequenceElapsedSamples = 0;
    if (wasRunning) this.applySequenceStep();
    return true;
  }

  startSequence() {
    if (!this.sequence) return false;
    this.sequenceRunning = true;
    this.sequenceIndex = 0;
    this.sequenceElapsedSamples = 0;
    this.sequenceLastNote = -1;
    this.applySequenceStep();
    this.port.postMessage({
      type: 'seq:state', running: true, index: this.sequenceIndex,
      note: this.sequenceTargetMidi, fxPunch: this.sequenceFxPunch
    });
    return true;
  }

  stopSequence() {
    this.sequenceRunning = false;
    this.sequenceElapsedSamples = 0;
    this.sequenceTargetMidi = null;
    this.sequenceLastNote = -1;
    this.sequenceRest = true;
    this.sequenceFxPunch = 'none';
    this.sequenceRetune = 0;
    this.port.postMessage({ type: 'seq:state', running: false, index: this.sequenceIndex, note: null });
  }

  applySequenceStep() {
    const step = this.sequence.steps[this.sequenceIndex];
    const resolvedNote = this.sharedDsp.sequenceResolveNote(
      this.sequenceLastNote, step.note, step.tie ? 1 : 0
    );
    this.sequenceTargetMidi = resolvedNote >= 0 ? resolvedNote : null;
    this.sequenceLastNote = resolvedNote;
    this.sequenceRest = resolvedNote < 0;
    this.sequenceFxPunch = step.fx_punch;
    this.sequenceRetune = Math.max(0, Math.min(127, Math.round(step.retune_ms * 127 / 500)));
  }

  advanceSequence(frames) {
    if (!this.sequenceRunning || !this.sequence || !Number.isInteger(frames) || frames <= 0) return;
    let remaining = frames;
    let changed = false;
    let transitions = 0;
    while (remaining > 0 && this.sequenceRunning && transitions <= this.sequence.length) {
      const duration = this.sharedDsp.sequenceStepSamples(
        this.sequence.bpm, this.sequence.swing, this.sequence.length,
        this.sequenceIndex, sampleRate
      );
      if (!duration) {
        this.stopSequence();
        return;
      }
      const untilBoundary = duration - this.sequenceElapsedSamples;
      if (remaining < untilBoundary) {
        this.sequenceElapsedSamples += remaining;
        remaining = 0;
        break;
      }
      remaining -= untilBoundary;
      this.sequenceElapsedSamples = 0;
      const next = this.sharedDsp.sequenceNextIndex(
        this.sequence.length, this.sequence.loop ? 1 : 0, this.sequenceIndex
      );
      if (next < 0) {
        this.stopSequence();
        changed = true;
        break;
      }
      this.sequenceIndex = next;
      this.applySequenceStep();
      changed = true;
      transitions++;
    }
    if (changed) {
      this.port.postMessage({
        type: 'seq:state', running: this.sequenceRunning,
        index: this.sequenceIndex, note: this.sequenceTargetMidi,
        fxPunch: this.sequenceFxPunch
      });
    }
  }

  estimatePitch() {
    const inputSize = this.analysisSize;
    const n = this.detectorSize;
    if (this.analysisSamples < inputSize) return;
    const start = (this.writeIndex - inputSize + this.analysisBuffer.length) % this.analysisBuffer.length;
    let energy = 0;
    for (let i = 0; i < inputSize; i++) {
      const sample = this.analysisBuffer[(start + i) % this.analysisBuffer.length];
      this.analysisFrame[i] = sample;
      energy += sample * sample;
    }
    const rms = Math.sqrt(energy / inputSize);
    if (Fm1MediaProcessor.isBelowPitchRmsFloor(rms)) {
      this.sharedDsp.pitchGuardUpdate(0, 0);
      this.unvoicedFrames++;
      if (this.unvoicedFrames > 3) {
        this.pitchRatioTarget = 1;
        this.sharedDsp.resetPitch();
      }
      this.port.postMessage({ type: 'pitch', f0Hz: 0, confidence: 0, midi: null, targetMidi: null, cents: 0, correctionRatio: this.pitchRatioTarget });
      return;
    }

    // 63-tap Blackman low-pass, then factor-2 decimation. Coefficients and
    // phase match fm1_pitch_detect_yin_decimated() in the portable C core.
    const half = (YIN_DECIMATOR_FIR.length - 1) >> 1;
    let detectorEnergy = 0;
    for (let out = 0; out < n; out++) {
      const center = out * 2;
      let sum = 0;
      for (let tap = -half; tap <= half; tap++) {
        const source = center + tap;
        if (source >= 0 && source < inputSize) {
          sum += YIN_DECIMATOR_FIR[tap + half] * this.analysisFrame[source];
        }
      }
      const filtered = Math.fround(sum);
      this.decimatedFrame[out] = filtered;
      detectorEnergy += filtered * filtered;
    }
    // The portable C YIN core applies its RMS gate to the decimated frame too.
    if (Fm1MediaProcessor.isBelowPitchRmsFloor(Math.sqrt(detectorEnergy / n))) {
      this.sharedDsp.pitchGuardUpdate(0, 0);
      this.unvoicedFrames++;
      if (this.unvoicedFrames > 3) {
        this.pitchRatioTarget = 1;
        this.sharedDsp.resetPitch();
      }
      this.port.postMessage({ type: 'pitch', f0Hz: 0, confidence: 0, midi: null, targetMidi: null, cents: 0, correctionRatio: this.pitchRatioTarget });
      return;
    }

    const detectorRate = sampleRate / 2;
    const minLag = Math.max(2, Math.floor(detectorRate / 1000));
    const maxLag = Math.min(Math.floor(detectorRate / 65), Math.floor(n / 2) - 1);
    const difference = this.difference;
    const cmnd = this.cmnd;
    difference.fill(0, 0, maxLag + 1);
    cmnd.fill(1, 0, maxLag + 1);
    for (let lag = 1; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i < n - maxLag; i++) {
        const delta = this.decimatedFrame[i] - this.decimatedFrame[i + lag];
        sum += delta * delta;
      }
      difference[lag] = sum;
    }
    let cumulative = 0;
    for (let lag = 1; lag <= maxLag; lag++) {
      cumulative += difference[lag];
      cmnd[lag] = cumulative > 0 ? difference[lag] * lag / cumulative : 1;
    }
    let bestLag = minLag;
    let best = cmnd[minLag];
    for (let lag = minLag + 1; lag <= maxLag; lag++) {
      if (cmnd[lag] < best) { best = cmnd[lag]; bestLag = lag; }
    }
    if (best > Math.fround(0.35)) {
      this.sharedDsp.pitchGuardUpdate(0, 0);
      this.unvoicedFrames++;
      if (this.unvoicedFrames > 3) {
        this.pitchRatioTarget = 1;
        this.sharedDsp.resetPitch();
      }
      this.port.postMessage({ type: 'pitch', f0Hz: 0, confidence: 0, midi: null, targetMidi: null, cents: 0, correctionRatio: this.pitchRatioTarget });
      return;
    }
    let candidate = bestLag;
    const candidateTolerance = Math.fround(0.02);
    for (let lag = minLag; lag < maxLag; lag++) {
      const leftCmnd = lag > minLag ? cmnd[lag - 1] : cmnd[lag];
      const isLocalMinimum = cmnd[lag] <= leftCmnd && cmnd[lag] <= cmnd[lag + 1];
      if (isLocalMinimum && cmnd[lag] <= Math.fround(best + candidateTolerance)) {
        candidate = lag;
        break;
      }
    }
    if (n / candidate < 3.5) {
      this.sharedDsp.pitchGuardUpdate(0, 0);
      this.unvoicedFrames++;
      if (this.unvoicedFrames > 3) {
        this.pitchRatioTarget = 1;
        this.sharedDsp.resetPitch();
      }
      this.port.postMessage({ type: 'pitch', f0Hz: 0, confidence: 0, midi: null, targetMidi: null, cents: 0, correctionRatio: this.pitchRatioTarget });
      return;
    }
    const left = cmnd[candidate > minLag ? candidate - 1 : minLag];
    const center = cmnd[candidate];
    const right = cmnd[candidate < maxLag ? candidate + 1 : maxLag];
    const denominator = Math.fround(Math.fround(left - Math.fround(2 * center)) + right);
    const correction = Math.abs(denominator) > 1e-12
      ? Math.max(-1, Math.min(1, Math.fround(
          Math.fround(Math.fround(0.5) * Math.fround(left - right)) / denominator
        )))
      : 0;
    const period = Math.max(minLag, Math.min(maxLag, Math.fround(candidate + correction)));
    const detectedF0Hz = Math.fround(detectorRate / period);
    const confidence = Math.max(0, Math.min(1, Math.fround(1 - center)));
    const f0Hz = this.sharedDsp.pitchGuardUpdate(detectedF0Hz, confidence);
    if (!(f0Hz > 0)) {
      this.unvoicedFrames++;
      if (this.unvoicedFrames > 3) {
        this.pitchRatioTarget = 1;
        this.sharedDsp.resetPitch();
      }
      this.port.postMessage({ type: 'pitch', f0Hz: 0, confidence, midi: null, targetMidi: null, cents: 0, correctionRatio: this.pitchRatioTarget });
      return;
    }
    const midi = 69 + 12 * Math.log2(f0Hz / 440);
    const targetMidi = this.params.activeTargetMidi !== null
      ? this.params.activeTargetMidi
      : this.sequenceRunning
        ? (this.sequenceRest ? Math.round(midi) : this.sequenceTargetMidi)
        : this.quantizeMidi(midi);
    const cents = (midi - targetMidi) * 100;
    if (confidence >= 0.72 && targetMidi !== null && this.params.mode !== 'bypass' && !this.params.bypass) {
      const sourceMidi = Math.max(0, Math.min(127, Math.round(midi)));
      const errorCents = (targetMidi - midi) * 100;
      const flexDeadband = this.params.flex * (45 / 127);
      const modulationCents = this.sequenceRunning && this.sequenceRest
        ? -errorCents
        : Math.abs(errorCents) <= flexDeadband
          ? -errorCents
          : -Math.sign(errorCents) * flexDeadband;
      const retune = this.sequenceRunning ? this.sequenceRetune : this.params.retune;
      this.pitchRatioTarget = this.sharedDsp.pitchRatio(
        sourceMidi, targetMidi, retune,
        this.analysisHop / sampleRate, modulationCents
      );
      this.unvoicedFrames = 0;
    } else {
      this.unvoicedFrames++;
      if (this.unvoicedFrames > 3) {
        this.pitchRatioTarget = 1;
        this.sharedDsp.resetPitch();
      }
    }
    this.port.postMessage({ type: 'pitch', f0Hz, confidence, midi, targetMidi, cents, correctionRatio: this.pitchRatioTarget });
  }

  pitchShiftSample(sample) {
    return this.sharedDsp.pitchShifterProcess(sample, this.pitchRatio);
  }

  quantizeMidi(midi) {
    if (!Number.isFinite(midi)) return null;
    return this.sharedDsp.quantizeMidi(
      Math.round(midi), this.params.rootPc, this.params.scaleMask
    );
  }

  process(inputs, outputs) {
    const input = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    const recordOutput = outputs[1]?.[0];
    if (!output && !recordOutput) return true;
    if (!input) { output?.fill(0); recordOutput?.fill(0); return true; }
    this.advanceSequence(input.length);

    const outputGain = this.params.outputLevel / 127;
    // Pitch estimation and the selected audible character effect share this live path.
    const audible = this.params.monitorEnabled;
    const feedbackAllowed = this.params.feedbackEnabled;
    const processingEnabled = !this.params.bypass;
    if (!this.sharedDsp.dynamicsConfigure(
      sampleRate, this.params.inputGain, this.params.gateThreshold,
      this.params.compThreshold, this.params.compRatio, this.params.compMakeup,
      processingEnabled ? 1 : 0
    )) {
      output?.fill(0); recordOutput?.fill(0); return true;
    }
    if (processingEnabled && !this.sharedDsp.eqConfigure(
      sampleRate, this.params.eqHighpass, this.params.eqLowMid,
      this.params.eqPresence, this.params.eqAir
    )) {
      output?.fill(0); recordOutput?.fill(0); return true;
    }
    if (processingEnabled && this.params.mode !== 'bypass') {
      this.pitchRatio = this.pitchRatioTarget;
    } else {
      this.sharedDsp.resetPitch();
      this.pitchRatioTarget = 1;
      this.pitchRatio = 1;
    }
    for (let i = 0; i < output.length; i++) {
      let sample = this.sharedDsp.dynamicsProcess(input[i]);
      const abs = Math.abs(sample);
      if (abs > this.peak) this.peak = abs;
      this.sumSquares += sample * sample;
      this.sampleCount++;
      this.analysisBuffer[this.writeIndex] = sample;
      this.analysisSamples = Math.min(this.analysisSamples + 1, this.analysisSize * 2);
      this.writeIndex = (this.writeIndex + 1) % this.analysisBuffer.length;
      this.samplesSinceAnalysis++;
      // Build the capture/effects signal independently of the speaker monitor.
      // The shared C pitch-slew state supplies the retune-smoothed ratio per analysis frame.
      let effected = processingEnabled ? this.sharedDsp.eqProcess(this.pitchShiftSample(sample)) : sample;
      if (!this.params.bypass && this.params.algorithm === 1) {
        effected *= Math.sin(this.robotPhase);
        this.robotPhase += 2 * Math.PI * 42 / sampleRate;
        if (this.robotPhase >= 2 * Math.PI) this.robotPhase -= 2 * Math.PI;
      } else if (!this.params.bypass && this.params.algorithm === 2) {
        const hpCoefficient = Math.exp(-2 * Math.PI * 280 / sampleRate);
        const lpCoefficient = 1 - Math.exp(-2 * Math.PI * 3400 / sampleRate);
        this.telephoneHigh = hpCoefficient * (this.telephoneHigh + effected - this.telephoneInput);
        this.telephoneInput = effected;
        this.telephoneLow += lpCoefficient * (this.telephoneHigh - this.telephoneLow);
        effected = this.telephoneLow;
      }
      let capture = effected * outputGain;
      if (!this.params.bypass && feedbackAllowed) {
        const delayed = this.feedbackBuffer[this.feedbackIndex];
        const feedback = Math.max(0, Math.min(0.55, outputGain * 0.55));
        capture += delayed * feedback;
        this.feedbackBuffer[this.feedbackIndex] = Math.max(-1, Math.min(1, effected + delayed * feedback));
      } else {
        this.feedbackBuffer[this.feedbackIndex] = 0;
      }
      this.feedbackIndex = (this.feedbackIndex + 1) % this.feedbackBuffer.length;
      if (!this.params.bypass) {
        const drive = this.params.algorithm === 1 ? 2.8 : (feedbackAllowed ? 1.35 : 1.15);
        capture = Math.tanh(capture * drive) / drive;
      }
      // Final peak protection is independent of monitor mute and bounds REC output.
      capture = Math.max(-0.89125, Math.min(0.89125, capture));
      // Monitoring is a separate gate; muting the iPhone speaker never mutes REC.
      if (output) output[i] = audible ? capture : 0;
      // Independent capture bus carries the same pitch-corrected/effected signal as monitor.
      if (recordOutput) recordOutput[i] = capture;
      const monitorSample = output ? output[i] : 0;
      const recordSample = recordOutput ? recordOutput[i] : 0;
      this.monitorSumSquares += monitorSample * monitorSample;
      this.recordSumSquares += recordSample * recordSample;

      if (this.sampleCount >= 1024) {
        const rms = Math.sqrt(this.sumSquares / this.sampleCount);
        const monitorRms = Math.sqrt(this.monitorSumSquares / this.sampleCount);
        const recordRms = Math.sqrt(this.recordSumSquares / this.sampleCount);
        this.port.postMessage({ type:'meter', rms, peak:this.peak, monitorRms, recordRms, monitorEnabled:audible, clipped:this.peak >= 0.99 });
        this.sampleCount = 0; this.sumSquares = 0; this.monitorSumSquares = 0; this.recordSumSquares = 0; this.peak = 0;
      }
      if (this.samplesSinceAnalysis >= this.analysisHop) {
        this.samplesSinceAnalysis = 0;
        this.estimatePitch();
      }
    }
    return true;
  }
}
registerProcessor('fm1-media-processor', Fm1MediaProcessor);
