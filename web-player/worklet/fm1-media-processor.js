class Fm1MediaProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.params = {
      version: 1, mode: 'scale', activeTargetMidi: null, fallbackMode: 'scale',
      rootPc: 0, scaleMask: 0xAB5, retune: 24, flex: 48, humanize: 12, vibrato: 0,
      inputGain: 96, outputLevel: 100, monitorEnabled: false, bypass: false
    };
    this.sampleCount = 0;
    this.sumSquares = 0;
    this.peak = 0;
    this.port.onmessage = ({ data }) => {
      if (!data || typeof data !== 'object' || data.type !== 'params' || data.version !== 1) return;
      const next = { ...this.params };
      const integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
      if (['target-key','scale','bypass'].includes(data.mode)) next.mode = data.mode;
      if (data.activeTargetMidi === null || integer(data.activeTargetMidi, 0, 127)) next.activeTargetMidi = data.activeTargetMidi;
      if (['scale','bypass'].includes(data.fallbackMode)) next.fallbackMode = data.fallbackMode;
      if (integer(data.rootPc,0,11)) next.rootPc = data.rootPc;
      if (integer(data.scaleMask,0,4095)) next.scaleMask = data.scaleMask;
      for (const key of ['retune','flex','humanize','vibrato','inputGain','outputLevel']) {
        if (integer(data[key],0,127)) next[key] = data[key];
      }
      if (typeof data.monitorEnabled === 'boolean') next.monitorEnabled = data.monitorEnabled;
      if (typeof data.bypass === 'boolean') next.bypass = data.bypass;
      this.params = next;
    };
  }

  process(inputs, outputs) {
    const input = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    if (!output) return true;
    if (!input) { output.fill(0); return true; }

    // First-pass monitor path is attenuation-only: no hidden preamp or gain boost.
    const inputGain = this.params.inputGain / 127;
    const outputGain = this.params.outputLevel / 127;
    const audible = this.params.monitorEnabled;
    for (let i = 0; i < output.length; i++) {
      const sample = input[i] * inputGain;
      const abs = Math.abs(sample);
      if (abs > this.peak) this.peak = abs;
      this.sumSquares += sample * sample;
      this.sampleCount++;
      // No pitch shifter is connected yet. Monitoring is an explicit, independent gate.
      output[i] = audible ? sample * outputGain : 0;
      if (this.sampleCount >= 1024) {
        const rms = Math.sqrt(this.sumSquares / this.sampleCount);
        this.port.postMessage({ type:'meter', rms, peak:this.peak, clipped:this.peak >= 0.99 });
        this.sampleCount = 0; this.sumSquares = 0; this.peak = 0;
      }
    }
    return true;
  }
}
registerProcessor('fm1-media-processor', Fm1MediaProcessor);
