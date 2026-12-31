/* Terugval-processor: alleen meter + opnamebus + (optioneel) monitor. Geen pitch-DSP.
 * Wordt gebruikt als fm1-dsp.wasm niet laadt, zodat microfoon/lavalier toch werkt en het
 * scherm eerlijk "PITCH DSP OFF" toont. Zelfde meter-bericht als fm1-media-processor. */
class Fm1MeterFallback extends AudioWorkletProcessor {
  constructor() {
    super();
    this.params = { inputGain: 96, outputLevel: 100, monitorEnabled: false, bypass: false };
    this.sampleCount = 0;
    this.sumSquares = 0;
    this.peak = 0;
    this.port.onmessage = ({ data }) => {
      if (!data || typeof data !== 'object' || data.type !== 'params') return;
      for (const key of ['inputGain', 'outputLevel']) {
        if (Number.isInteger(data[key]) && data[key] >= 0 && data[key] <= 127) this.params[key] = data[key];
      }
      for (const key of ['monitorEnabled', 'bypass']) {
        if (typeof data[key] === 'boolean') this.params[key] = data[key];
      }
    };
  }

  process(inputs, outputs) {
    const input = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    const record = outputs[1]?.[0];
    if (!input) { output?.fill(0); record?.fill(0); return true; }
    const inGain = this.params.inputGain / 127;
    const outGain = this.params.outputLevel / 127;
    for (let i = 0; i < input.length; i++) {
      const sample = input[i] * inGain;
      const abs = Math.abs(sample);
      if (abs > this.peak) this.peak = abs;
      this.sumSquares += sample * sample;
      this.sampleCount++;
      const capture = Math.tanh(sample * outGain);
      if (output) output[i] = this.params.monitorEnabled ? capture : 0;
      if (record) record[i] = capture;
      if (this.sampleCount >= 1024) {
        this.port.postMessage({ type: 'meter', rms: Math.sqrt(this.sumSquares / this.sampleCount), peak: this.peak, clipped: this.peak >= 0.99 });
        this.sampleCount = 0; this.sumSquares = 0; this.peak = 0;
      }
    }
    return true;
  }
}
registerProcessor('fm1-meter-fallback', Fm1MeterFallback);
