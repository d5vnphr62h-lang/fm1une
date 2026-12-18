class Fm1MediaProcessor extends AudioWorkletProcessor {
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
      sequenceResolveNote: getExport('fm1_wasm_sequence_resolve_note'),
      sequenceStepSamples: getExport('fm1_wasm_sequence_step_samples'),
      sequenceNextIndex: getExport('fm1_wasm_sequence_next_index')
    };
    if (Object.values(this.sharedDsp).some((fn) => typeof fn !== 'function')) {
      throw new Error('FM1UNE shared DSP WebAssembly exports are incomplete');
    }
    this.sharedDsp.resetPitch();
    this.sharedDsp.pitchGuardReset();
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
    this.peak = 0;
    this.analysisSize = 2048;
    this.analysisBuffer = new Float32Array(this.analysisSize * 2);
    this.writeIndex = 0;
    this.samplesSinceAnalysis = 0;
    this.analysisSamples = 0;
    this.analysisFrame = new Float32Array(this.analysisSize);
    this.difference = new Float64Array(Math.floor(this.analysisSize / 2));
    this.cmnd = new Float64Array(Math.floor(this.analysisSize / 2));
    this.feedbackBuffer = new Float32Array(Math.max(1, Math.floor(sampleRate * 0.28)));
    this.feedbackIndex = 0;
    this.robotPhase = 0;
    this.telephoneLow = 0;
    this.telephoneHigh = 0;
    this.telephoneInput = 0;
    this.hpInput = 0; this.hpOutput = 0;
    this.gateEnvelope = 0; this.gateGain = 1;
    this.compEnvelope = 0; this.compGain = 1;
    this.pitchDelaySpan = Math.max(64, Math.floor(sampleRate * 0.04));
    this.pitchMinDelay = Math.max(16, Math.floor(sampleRate * 0.005));
    this.pitchBuffer = new Float32Array(this.pitchDelaySpan + this.pitchMinDelay + 8);
    this.pitchWriteIndex = 0;
    this.pitchPhase = 0;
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
    const n = this.analysisSize;
    if (this.analysisSamples < n) return;
    const start = (this.writeIndex - n + this.analysisBuffer.length) % this.analysisBuffer.length;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      const sample = this.analysisBuffer[(start + i) % this.analysisBuffer.length];
      this.analysisFrame[i] = sample;
      energy += sample * sample;
    }
    const rms = Math.sqrt(energy / n);
    if (rms < 0.008) {
      this.sharedDsp.pitchGuardUpdate(0, 0);
      this.unvoicedFrames++;
      if (this.unvoicedFrames > 3) {
        this.pitchRatioTarget = 1;
        this.sharedDsp.resetPitch();
      }
      this.port.postMessage({ type: 'pitch', f0Hz: 0, confidence: 0, midi: null, targetMidi: null, cents: 0, correctionRatio: this.pitchRatioTarget });
      return;
    }

    // YIN difference function. Decimated comparisons keep the analysis bounded
    // enough for a real-time worklet while retaining a 65–1000 Hz voice range.
    const minLag = Math.max(2, Math.floor(sampleRate / 1000));
    const maxLag = Math.min(Math.floor(sampleRate / 65), Math.floor(n / 2) - 1);
    const difference = this.difference;
    difference.fill(0, 0, maxLag + 1);
    const stride = 4;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i < n - maxLag; i += stride) {
        const delta = this.analysisFrame[i] - this.analysisFrame[i + lag];
        sum += delta * delta;
      }
      difference[lag] = sum;
    }

    let running = 0;
    const cmnd = this.cmnd;
    cmnd.fill(1, 0, maxLag + 1);
    for (let lag = minLag; lag <= maxLag; lag++) {
      running += difference[lag];
      cmnd[lag] = running > 0 ? difference[lag] * (lag - minLag + 1) / running : 1;
    }

    let candidate = -1;
    for (let lag = minLag + 1; lag < maxLag; lag++) {
      if (cmnd[lag] < 0.15) {
        while (lag + 1 <= maxLag && cmnd[lag + 1] < cmnd[lag]) lag++;
        candidate = lag;
        break;
      }
    }
    if (candidate < 0) {
      let best = 1;
      for (let lag = minLag; lag <= maxLag; lag++) {
        if (cmnd[lag] < best) { best = cmnd[lag]; candidate = lag; }
      }
      if (candidate < 0 || best > 0.35) {
        this.sharedDsp.pitchGuardUpdate(0, 0);
        this.unvoicedFrames++;
        if (this.unvoicedFrames > 3) {
          this.pitchRatioTarget = 1;
          this.sharedDsp.resetPitch();
        }
        this.port.postMessage({ type: 'pitch', f0Hz: 0, confidence: 0, midi: null, correctionRatio: this.pitchRatioTarget });
        return;
      }
    }

    const left = cmnd[Math.max(minLag, candidate - 1)];
    const center = cmnd[candidate];
    const right = cmnd[Math.min(maxLag, candidate + 1)];
    const denominator = left - 2 * center + right;
    const correction = Math.abs(denominator) > 1e-12 ? 0.5 * (left - right) / denominator : 0;
    const period = candidate + Math.max(-1, Math.min(1, correction));
    const detectedF0Hz = sampleRate / period;
    const confidence = Math.max(0, Math.min(1, 1 - center));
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
        n / sampleRate, modulationCents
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

  setBiquad(index, b0, b1, b2, a0, a1, a2) {
    const c = this.eqCoefficients[index];
    c[0] = b0 / a0; c[1] = b1 / a0; c[2] = b2 / a0;
    c[3] = a1 / a0; c[4] = a2 / a0;
  }

  updateEqCoefficients() {
    const hpHz = 55 + this.params.eqHighpass * (125 / 127);
    const lowMidDb = (this.params.eqLowMid - 64) * (6 / 63);
    const presenceDb = (this.params.eqPresence - 64) * (6 / 63);
    const airDb = this.params.eqAir * (8 / 127);
    const omega = (hz) => 2 * Math.PI * Math.min(hz, sampleRate * 0.45) / sampleRate;
    const setPeak = (index, hz, gainDb, q) => {
      const w = omega(hz), cosine = Math.cos(w), alpha = Math.sin(w) / (2 * q);
      const A = Math.pow(10, gainDb / 40);
      this.setBiquad(index, 1 + alpha * A, -2 * cosine, 1 - alpha * A,
        1 + alpha / A, -2 * cosine, 1 - alpha / A);
    };
    const hpW = omega(hpHz), hpCos = Math.cos(hpW), hpAlpha = Math.sin(hpW) / (2 * 0.70710678);
    this.setBiquad(0, (1 + hpCos) / 2, -(1 + hpCos), (1 + hpCos) / 2,
      1 + hpAlpha, -2 * hpCos, 1 - hpAlpha);
    setPeak(1, 260, lowMidDb, 0.85);
    setPeak(2, 3600, presenceDb, 0.9);

    const w = omega(9000), cosine = Math.cos(w), A = Math.pow(10, airDb / 40);
    const alpha = Math.sin(w) / 2 * Math.sqrt((A + 1 / A) * (1 / 0.70710678 - 1) + 2);
    const beta = 2 * Math.sqrt(A) * alpha;
    this.setBiquad(3,
      A * ((A + 1) + (A - 1) * cosine + beta),
      -2 * A * ((A - 1) + (A + 1) * cosine),
      A * ((A + 1) + (A - 1) * cosine - beta),
      (A + 1) - (A - 1) * cosine + beta,
      2 * ((A - 1) - (A + 1) * cosine),
      (A + 1) - (A - 1) * cosine - beta);
  }

  applyEq(sample) {
    let output = sample;
    for (let i = 0; i < 4; i++) {
      const c = this.eqCoefficients[i], state = this.eqStates[i];
      const y = c[0] * output + c[1] * state.x1 + c[2] * state.x2
        - c[3] * state.y1 - c[4] * state.y2;
      state.x2 = state.x1; state.x1 = output;
      state.y2 = state.y1; state.y1 = y;
      output = y;
    }
    return output;
  }

  pitchShiftSample(sample) {
    const buffer = this.pitchBuffer;
    const length = buffer.length;
    const write = this.pitchWriteIndex;
    buffer[write] = sample;

    const difference = this.pitchRatio - 1;
    const absDifference = Math.abs(difference);
    let shifted = sample;
    if (absDifference > 0.0005) {
      const phaseA = this.pitchPhase;
      const phaseB = (phaseA + 0.5) % 1;
      const span = this.pitchDelaySpan;
      const minDelay = this.pitchMinDelay;
      const delayA = minDelay + (difference > 0 ? 1 - phaseA : phaseA) * span;
      const delayB = minDelay + (difference > 0 ? 1 - phaseB : phaseB) * span;
      let positionA = write - delayA;
      while (positionA < 0) positionA += length;
      const indexA = Math.floor(positionA);
      const fractionA = positionA - indexA;
      const sampleA = buffer[indexA] + (buffer[(indexA + 1) % length] - buffer[indexA]) * fractionA;
      let positionB = write - delayB;
      while (positionB < 0) positionB += length;
      const indexB = Math.floor(positionB);
      const fractionB = positionB - indexB;
      const sampleB = buffer[indexB] + (buffer[(indexB + 1) % length] - buffer[indexB]) * fractionB;
      const weightA = Math.sin(Math.PI * phaseA) ** 2;
      const weightB = 1 - weightA;
      shifted = sampleA * weightA + sampleB * weightB;
      this.pitchPhase = (phaseA + absDifference / span) % 1;
    }
    this.pitchWriteIndex = (write + 1) % length;
    return shifted;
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

    const inputGain = this.params.inputGain / 127;
    const outputGain = this.params.outputLevel / 127;
    // Pitch estimation and the selected audible character effect share this live path.
    const audible = this.params.monitorEnabled;
    const feedbackAllowed = this.params.feedbackEnabled;
    const processingEnabled = !this.params.bypass;
    const hpCoefficient = Math.exp(-2 * Math.PI * 70 / sampleRate);
    const gateThresholdDb = -60 + this.params.gateThreshold * (42 / 127);
    const gateThreshold = Math.pow(10, gateThresholdDb / 20);
    const gateAttackCoeff = Math.exp(-1 / (sampleRate * 0.003));
    const gateReleaseCoeff = Math.exp(-1 / (sampleRate * 0.08));
    const gateOpenCoeff = Math.exp(-1 / (sampleRate * 0.004));
    const gateCloseCoeff = Math.exp(-1 / (sampleRate * 0.075));
    const thresholdDb = -36 + this.params.compThreshold * (30 / 127);
    const compThreshold = Math.pow(10, thresholdDb / 20);
    const compRatio = 1 + this.params.compRatio * (7 / 127);
    const compAttackCoeff = Math.exp(-1 / (sampleRate * 0.008));
    const compReleaseCoeff = Math.exp(-1 / (sampleRate * 0.12));
    const compDetectorAttackCoeff = Math.exp(-1 / (sampleRate * 0.008));
    const compDetectorReleaseCoeff = Math.exp(-1 / (sampleRate * 0.12));
    const makeupGain = Math.pow(10, (this.params.compMakeup * (12 / 127)) / 20);
    if (processingEnabled) this.updateEqCoefficients();
    if (processingEnabled && this.params.mode !== 'bypass') {
      this.pitchRatio = this.pitchRatioTarget;
    } else {
      this.sharedDsp.resetPitch();
      this.pitchRatioTarget = 1;
      this.pitchRatio = 1;
    }
    for (let i = 0; i < output.length; i++) {
      let sample = input[i] * inputGain;
      if (processingEnabled) {
        // Input conditioning: 70 Hz one-pole DC/handling-noise high-pass.
        const hpOut = hpCoefficient * (this.hpOutput + sample - this.hpInput);
        this.hpInput = sample; this.hpOutput = hpOut; sample = hpOut;

        // Soft-knee-free downward expander with smoothed detector and gain.
        const gateDetector = Math.abs(sample);
        const gateDetectorCoeff = gateDetector > this.gateEnvelope ? gateAttackCoeff : gateReleaseCoeff;
        this.gateEnvelope = gateDetectorCoeff * this.gateEnvelope + (1 - gateDetectorCoeff) * gateDetector;
        const gateOpen = this.gateEnvelope >= gateThreshold || (this.gateGain > 0.5 && this.gateEnvelope >= gateThreshold * 0.72);
        const gateTarget = gateOpen ? 1 : 0.025;
        const gateCoeff = gateOpen ? gateOpenCoeff : gateCloseCoeff;
        this.gateGain = gateCoeff * this.gateGain + (1 - gateCoeff) * gateTarget;
        sample *= this.gateGain;

        // Feed-forward compressor with bounded ratio and smoothed gain reduction.
        const detector = Math.abs(sample);
        const detectorCoeff = detector > this.compEnvelope ? compDetectorAttackCoeff : compDetectorReleaseCoeff;
        this.compEnvelope = detectorCoeff * this.compEnvelope + (1 - detectorCoeff) * detector;
        const overDb = this.compEnvelope > compThreshold ? 20 * Math.log10(this.compEnvelope / compThreshold) : 0;
        const reductionDb = overDb * (1 - 1 / compRatio);
        const targetCompGain = Math.pow(10, -reductionDb / 20);
        const compCoeff = targetCompGain < this.compGain ? compAttackCoeff : compReleaseCoeff;
        this.compGain = compCoeff * this.compGain + (1 - compCoeff) * targetCompGain;
        sample *= this.compGain * makeupGain;
      } else {
        this.hpInput = sample; this.hpOutput = 0;
        this.gateEnvelope = 0; this.gateGain = 1;
        this.compEnvelope = 0; this.compGain = 1;
      }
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
      let effected = processingEnabled ? this.applyEq(this.pitchShiftSample(sample)) : sample;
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

      if (this.sampleCount >= 1024) {
        const rms = Math.sqrt(this.sumSquares / this.sampleCount);
        this.port.postMessage({ type:'meter', rms, peak:this.peak, clipped:this.peak >= 0.99 });
        this.sampleCount = 0; this.sumSquares = 0; this.peak = 0;
      }
      if (this.samplesSinceAnalysis >= this.analysisSize) {
        this.samplesSinceAnalysis = 0;
        this.estimatePitch();
      }
    }
    return true;
  }
}
registerProcessor('fm1-media-processor', Fm1MediaProcessor);
