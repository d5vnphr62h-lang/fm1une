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
      pitchMode: 'smooth', pitchInputType: 1, pitchTracking: 50, pitchDetuneCents: 0, pitchBypassMask: 0, pitchNoteBypassMask: new Array(16).fill(0), pitchOctaveLink: true, voiceTranspose: 0,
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
      if (['smooth','edge'].includes(data.pitchMode)) next.pitchMode = data.pitchMode;
      if (integer(data.pitchInputType,0,3)) next.pitchInputType = data.pitchInputType;
      if (integer(data.pitchTracking,0,100)) next.pitchTracking = data.pitchTracking;
      if (integer(data.pitchDetuneCents,-100,100)) next.pitchDetuneCents = data.pitchDetuneCents;
      if (integer(data.pitchBypassMask,0,4095)) next.pitchBypassMask = data.pitchBypassMask;
      if (Array.isArray(data.pitchNoteBypassMask) && data.pitchNoteBypassMask.length === 16 && data.pitchNoteBypassMask.every((value) => integer(value,0,255))) next.pitchNoteBypassMask = data.pitchNoteBypassMask.slice();
      if (typeof data.pitchOctaveLink === 'boolean') next.pitchOctaveLink = data.pitchOctaveLink;
      if (integer(data.voiceTranspose,-12,12)) next.voiceTranspose = data.voiceTranspose;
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
    const ranges=[[180,1200],[100,700],[55,350],[40,1500]];
    const [minHz,maxHz]=ranges[this.params.pitchInputType]||ranges[1];
    const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
    const maxLag = Math.min(Math.floor(sampleRate / minHz), Math.floor(n / 2) - 1);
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
      const trackingTolerance = 0.18 + (this.params.pitchTracking / 100) * 0.15;
      if (candidate < 0 || best > trackingTolerance) {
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
    const confidenceFloor = 0.90 - (this.params.pitchTracking / 100) * 0.40;
    const confidenceExit = Math.max(0, confidenceFloor - 0.15);
    const inSelectedRange = detectedF0Hz >= minHz && detectedF0Hz <= maxHz;
    /* Ignore out-of-range candidates without clearing voiced/jump history.
       In-range confidence is delegated to the shared hysteresis guard. */
    const guardConfidence = Math.max(0, Math.min(1,
      0.55 + (confidence - confidenceExit) * (0.17 / Math.max(0.01, confidenceFloor - confidenceExit))));
    const f0Hz = inSelectedRange
      ? this.sharedDsp.pitchGuardUpdate(detectedF0Hz, guardConfidence)
      : 0;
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
    const untransposedTarget = this.params.activeTargetMidi !== null
      ? this.params.activeTargetMidi
      : this.sequenceRunning
        ? (this.sequenceRest ? Math.round(midi) : this.sequenceTargetMidi)
        : this.quantizeMidi(midi);
    const targetMidi = untransposedTarget === null ? null
      : Math.max(0, Math.min(127, untransposedTarget + (this.params.pitchMode === 'smooth' ? this.params.voiceTranspose : 0)));
    const cents = (midi - targetMidi) * 100 - this.params.pitchDetuneCents;
    const sourcePitchClass=((Math.round(midi)%12)+12)%12;
    const sourceMidiNote = Math.max(0, Math.min(127, Math.round(midi)));
    const noteBypassed = this.params.pitchOctaveLink
      ? Boolean(this.params.pitchBypassMask & (1 << sourcePitchClass))
      : Boolean(this.params.pitchNoteBypassMask[sourceMidiNote >> 3] & (1 << (sourceMidiNote & 7)));
    if (confidence >= (0.90-(this.params.pitchTracking/100)*0.40) && targetMidi !== null && this.params.mode !== 'bypass' && !this.params.bypass && !noteBypassed) {
      const sourceMidi = Math.max(0, Math.min(127, Math.round(midi)));
      const errorCents = (targetMidi - midi) * 100;
      const flexDeadband = this.params.pitchMode === 'edge' ? 0 : this.params.flex * (45 / 127);
      const modulationCents = this.sequenceRunning && this.sequenceRest
        ? -errorCents
        : Math.abs(errorCents) <= flexDeadband
          ? -errorCents
          : -Math.sign(errorCents) * flexDeadband;
      const retune = this.params.pitchMode === 'edge' ? 0 : (this.sequenceRunning ? this.sequenceRetune : this.params.retune);
      const tunedRatio = this.sharedDsp.pitchRatio(
        sourceMidi, targetMidi, retune,
        n / sampleRate, modulationCents
      );
      this.pitchRatioTarget = tunedRatio * Math.pow(2, this.params.pitchDetuneCents / 1200);
      this.unvoicedFrames = 0;
    } else {
      if(noteBypassed){this.pitchRatioTarget=1;this.sharedDsp.resetPitch();}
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
    const source=Math.round(midi);
    const pc=((source%12)+12)%12;
    if (this.params.pitchOctaveLink && (this.params.pitchBypassMask & (1 << pc))) return source;
    if (!this.params.pitchOctaveLink && (this.params.pitchNoteBypassMask[source >> 3] & (1 << (source & 7)))) return source;
    const quantized=this.sharedDsp.quantizeMidi(source,this.params.rootPc,this.params.scaleMask);
    return Math.max(0,Math.min(127,quantized));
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
