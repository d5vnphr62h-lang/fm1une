import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../worklet/fm1-media-processor.js', import.meta.url), 'utf8');
const sharedDspModule = new WebAssembly.Module(readFileSync(new URL('../fm1-dsp.wasm', import.meta.url)));

class TestAudioWorkletProcessor {
  constructor() {
    this.messages = [];
    this.port = {
      onmessage: null,
      postMessage: (message) => this.messages.push(message)
    };
  }
}

function loadProcessorConstructor(rate = 48000) {
  let Processor;
  vm.runInNewContext(source, {
    AudioWorkletProcessor: TestAudioWorkletProcessor,
    sampleRate: rate,
    WebAssembly,
    registerProcessor: (_name, constructor) => { Processor = constructor; }
  });
  return Processor;
}

function createProcessor(rate = 48000, module = null) {
  const Processor = loadProcessorConstructor(rate);
  return new Processor({ processorOptions: { dspModule: module ?? sharedDspModule } });
}

test('RMS floor uses C-compatible Float32 rounding at the exact threshold', () => {
  const Processor = loadProcessorConstructor();
  const below = 0.002499999711290002;
  const threshold = 0.0024999999441206455; // Math.fround(0.0025)
  const above = 0.002500000176951289;
  assert.equal(Processor.isBelowPitchRmsFloor(below), true);
  assert.equal(Processor.isBelowPitchRmsFloor(threshold), false);
  assert.equal(Processor.isBelowPitchRmsFloor(above), false);
});

test('YIN workspaces use binary32 storage to match the portable C detector', () => {
  const processor = createProcessor();
  assert.equal(processor.difference.constructor.name, 'Float32Array');
  assert.equal(processor.cmnd.constructor.name, 'Float32Array');
  assert.equal(processor.difference.BYTES_PER_ELEMENT, 4);
  assert.equal(processor.cmnd.BYTES_PER_ELEMENT, 4);
});

test('AudioWorklet refuses to start without the shared DSP WebAssembly module', () => {
  const Processor = loadProcessorConstructor();
  assert.throws(() => new Processor(), /shared DSP WebAssembly module is required/);
});

function feedTone(processor, hz, sampleCount = 8192, rate = 48000, amplitude = 0.25) {
  let cursor = 0;
  while (cursor < sampleCount) {
    const length = Math.min(128, sampleCount - cursor);
    const input = new Float32Array(length);
    for (let i = 0; i < length; i++, cursor++) {
      input[i] = amplitude * Math.sin(2 * Math.PI * hz * cursor / rate);
    }
    processor.process([[input]], [[new Float32Array(length)]]);
  }
  return processor.messages.filter((message) => message.type === 'pitch').at(-1);
}

for (const hz of [110, 220, 440, 880]) {
  test('YIN estimates ' + hz + ' Hz sine within 1%', () => {
    const processor = createProcessor();
    const result = feedTone(processor, hz);
    assert.ok(result && result.f0Hz > 0, 'expected voiced pitch result');
    assert.ok(Math.abs(result.f0Hz - hz) / hz < 0.01,
      'expected ' + hz + ' Hz, received ' + result.f0Hz);
    assert.ok(result.confidence > 0.8);
  });
}

test('quiet vocal-level 220 Hz input below the former 0.008 RMS gate is still tracked', () => {
  const processor = createProcessor();
  // Default input gain and gate are intentional: this exercises the real worklet path.
  const result = feedTone(processor, 220, 8192, 48000, 0.006);
  assert.ok(result && result.f0Hz > 0, 'quiet voiced input should reach YIN');
  assert.ok(Math.abs(result.f0Hz - 220) / 220 < 0.01,
    'expected 220 Hz, received ' + result.f0Hz);
  assert.ok(result.confidence > 0.8);
});

test('browser YIN selects the fundamental when the second harmonic dominates', () => {
  const processor = createProcessor();
  let cursor = 0;
  while (cursor < 8192) {
    const length = Math.min(128, 8192 - cursor);
    const input = new Float32Array(length);
    for (let i = 0; i < length; i++, cursor++) {
      const phase = 2 * Math.PI * 110 * cursor / 48000;
      input[i] = 0.10 * Math.sin(phase) + 0.50 * Math.sin(2 * phase);
    }
    processor.process([[input]], [[new Float32Array(length)]]);
  }
  const result = processor.messages.filter((message) => message.type === 'pitch').at(-1);
  assert.ok(result && result.f0Hz > 0, 'harmonic-rich voiced input should be detected');
  assert.ok(Math.abs(result.f0Hz - 110) < 2,
    'expected fundamental 110 Hz, received ' + result.f0Hz);
});


test('anti-aliased decimated YIN tracks 65 Hz at 44.1 and 48 kHz', () => {
  for (const rate of [44100, 48000]) {
    const processor = createProcessor(rate);
    const result = feedTone(processor, 65, 8192, rate, 0.25);
    assert.ok(result && result.f0Hz > 0, 'expected voiced 65 Hz result at ' + rate);
    assert.ok(Math.abs(result.f0Hz - 65) < 2,
      'expected 65 Hz at ' + rate + ', received ' + result.f0Hz);
    assert.ok(result.confidence > 0.8);
  }
});

test('worklet uses a 4096-sample input frame and 2048-sample decimated YIN frame', () => {
  const processor = createProcessor();
  assert.equal(processor.analysisSize, 4096);
  assert.equal(processor.analysisHop, 2048);
  assert.equal(processor.detectorSize, 2048);
  assert.equal(processor.analysisFrame.length, 4096);
  assert.equal(processor.decimatedFrame.length, 2048);
});

test('silence is reported as unvoiced', () => {
  const processor = createProcessor();
  for (let i = 0; i < 32; i++) {
    processor.process([[new Float32Array(128)]], [[new Float32Array(128)]]);
  }
  const result = processor.messages.filter((message) => message.type === 'pitch').at(-1);
  assert.equal(result.f0Hz, 0);
  assert.equal(result.midi, null);
});

test('monitor output is silent until explicitly enabled', () => {
  const processor = createProcessor();
  const input = new Float32Array(128).fill(0.25);
  const output = new Float32Array(128);
  processor.process([[input]], [[output]]);
  assert.ok(output.every((sample) => sample === 0));
});

test('active keyboard target is reported separately from detected pitch', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'target-key', activeTargetMidi: 60,
    fallbackMode: 'scale', rootPc: 0, scaleMask: 0xAB5,
    retune: 24, flex: 48, humanize: 12, vibrato: 0,
    inputGain: 127, outputLevel: 127, monitorEnabled: false, bypass: false
  }});
  const result = feedTone(processor, 440);
  assert.equal(result.targetMidi, 60);
  assert.ok(Math.abs(result.midi - 69) < 0.02);
  assert.ok(Math.abs(result.cents - 900) < 2);
});

test('explicit monitor enable passes attenuated input audio', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'scale', activeTargetMidi: null,
    fallbackMode: 'scale', rootPc: 0, scaleMask: 0xAB5,
    retune: 24, flex: 48, humanize: 12, vibrato: 0,
    inputGain: 127, outputLevel: 127, monitorEnabled: true, bypass: false
  }});
  const input = new Float32Array(128).fill(0.25);
  const output = new Float32Array(128);
  processor.process([[input]], [[output]]);
  assert.ok(output.some((sample) => sample > 0));
  assert.ok(output.every((sample) => sample <= 0.25));
});


test('worklet meter reports monitor and record buses independently', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'scale', activeTargetMidi: null,
    rootPc: 0, scaleMask: 0xAB5, inputGain: 127, outputLevel: 127,
    gateThreshold: 0, compThreshold: 127, compRatio: 0, compMakeup: 0,
    monitorEnabled: true, feedbackEnabled: false, bypass: true
  }});
  for (let block = 0; block < 8; block++) {
    const input = new Float32Array(128).fill(0.1);
    processor.process([[input]], [[new Float32Array(128)], [new Float32Array(128)]]);
  }
  const meter = processor.messages.filter((message) => message.type === 'meter').at(-1);
  assert.ok(meter && meter.rms > 0, 'input meter should report the incoming signal');
  assert.ok(meter.monitorRms > 0, 'enabled monitor bus should report non-zero output');
  assert.ok(meter.recordRms > 0, 'record bus should report non-zero output');
  assert.equal(meter.monitorEnabled, true);
});

test('meter semantics separate post-dynamics input, muted monitor, and processed record RMS', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'bypass', activeTargetMidi: null,
    rootPc: 0, scaleMask: 0x0FFF,
    inputGain: 127, outputLevel: 127,
    gateThreshold: 0, compThreshold: 0, compRatio: 127, compMakeup: 0,
    eqHighpass: 0, eqLowMid: 64, eqPresence: 64, eqAir: 0,
    monitorEnabled: false, feedbackEnabled: false, bypass: false
  }});

  let cursor = 0;
  let rawEnergy = 0;
  for (let block = 0; block < 8; block++) {
    const input = new Float32Array(128);
    const monitor = new Float32Array(128);
    const record = new Float32Array(128);
    for (let i = 0; i < input.length; i++, cursor++) {
      input[i] = 0.9 * Math.sin(2 * Math.PI * 440 * cursor / 48000);
      rawEnergy += input[i] * input[i];
    }
    processor.process([[input]], [[monitor], [record]]);
    assert.ok(monitor.every(sample => sample === 0),
      'speaker monitor must remain muted while REC is active');
  }

  const meter = processor.messages.filter(message => message.type === 'meter').at(-1);
  assert.ok(meter, 'meter event must be emitted after 1024 samples');
  const rawRms = Math.sqrt(rawEnergy / 1024);
  assert.ok(meter.rms < rawRms * 0.9,
    'rms must represent the post-dynamics detector input, after strong compression');
  assert.equal(meter.monitorRms, 0,
    'monitorRms must measure the muted monitor bus, not the input or REC bus');
  assert.ok(meter.recordRms > 0,
    'recordRms must remain active while the speaker monitor is muted');
  assert.ok(meter.recordRms < meter.rms,
    'recordRms must include downstream output shaping after the detector-input meter point');
});

test('record bus carries input while speaker monitor is disabled', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'scale', activeTargetMidi: null,
    fallbackMode: 'scale', rootPc: 0, scaleMask: 0xAB5,
    retune: 24, flex: 48, humanize: 12, vibrato: 0,
    inputGain: 127, outputLevel: 127, monitorEnabled: false, feedbackEnabled: false, bypass: false
  }});
  const input = new Float32Array(128).fill(0.25);
  const monitor = new Float32Array(128);
  const record = new Float32Array(128);
  processor.process([[input]], [[monitor], [record]]);
  assert.ok(monitor.every(sample => sample === 0), 'speaker monitor must remain muted');
  assert.ok(record.some(sample => sample > 0.2), 'record bus should contain input signal');
});


test('bypass disables the feedback and saturation stage', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'scale', activeTargetMidi: null,
    fallbackMode: 'scale', rootPc: 0, scaleMask: 0xAB5,
    retune: 24, flex: 48, humanize: 12, vibrato: 0,
    inputGain: 127, outputLevel: 127, monitorEnabled: true,
    feedbackEnabled: true, bypass: true
  }});
  const input = new Float32Array(128).fill(0.25);
  const monitor = new Float32Array(128);
  const record = new Float32Array(128);
  processor.process([[input]], [[monitor], [record]]);
  assert.ok(monitor.every(sample => Math.abs(sample - 0.25) < 1e-6));
  assert.ok(record.every(sample => Math.abs(sample - 0.25) < 1e-6));
});


test('robot algorithm audibly modulates the live audio output', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'scale', activeTargetMidi: null,
    fallbackMode: 'scale', rootPc: 0, scaleMask: 0xAB5,
    retune: 24, flex: 48, humanize: 12, vibrato: 0,
    inputGain: 127, outputLevel: 127, monitorEnabled: true,
    feedbackEnabled: false, bypass: false, algorithm: 1
  }});
  const input = Float32Array.from({length:128}, (_, i) => 0.25 * Math.sin(2 * Math.PI * 440 * i / 48000));
  const monitor = new Float32Array(128);
  const record = new Float32Array(128);
  processor.process([[input]], [[monitor], [record]]);
  assert.ok(monitor.some(sample => Math.abs(sample) < 0.02), 'ring modulation should create audible amplitude variation');
  assert.ok(monitor.some(sample => Math.abs(sample) > 0.05), 'robot mode should retain an audible carrier-modulated signal');
  assert.deepEqual([...monitor], [...record], 'monitor and record buses must carry the same processed signal');
});

test('telephone algorithm filters the live audio output', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'scale', activeTargetMidi: null,
    fallbackMode: 'scale', rootPc: 0, scaleMask: 0xAB5,
    retune: 24, flex: 48, humanize: 12, vibrato: 0,
    inputGain: 127, outputLevel: 127, monitorEnabled: true,
    feedbackEnabled: false, bypass: false, algorithm: 2
  }});
  const input = new Float32Array(128).fill(0.25);
  const monitor = new Float32Array(128);
  const record = new Float32Array(128);
  processor.process([[input]], [[monitor], [record]]);
  assert.ok(monitor.some((sample, i) => Math.abs(sample - input[i]) > 1e-4));
  assert.deepEqual([...monitor], [...record]);
});


test('ENV DSP attenuates a quiet signal below the gate threshold', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'scale', activeTargetMidi: null,
    rootPc: 0, scaleMask: 0xAB5, inputGain: 127, outputLevel: 127,
    gateThreshold: 127, compThreshold: 127, compRatio: 0, compMakeup: 0,
    monitorEnabled: true, bypass: false
  }});
  let finalBlockPeak = 0;
  for (let block = 0; block < 80; block++) {
    const output = new Float32Array(128);
    processor.process([[new Float32Array(128).fill(0.0005)]], [[output]]);
    finalBlockPeak = Math.max(...output.map(sample => Math.abs(sample)));
  }
  assert.ok(finalBlockPeak < 0.0002, 'gate should attenuate below-threshold room noise after its release smoothing');
});

test('compressor reduces sustained peaks and limiter bounds record output', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'scale', activeTargetMidi: null,
    rootPc: 0, scaleMask: 0xAB5, inputGain: 127, outputLevel: 127,
    gateThreshold: 0, compThreshold: 0, compRatio: 127, compMakeup: 0,
    monitorEnabled: true, bypass: false
  }});
  let peak = 0;
  for (let block = 0; block < 100; block++) {
    const input = new Float32Array(128);
    for (let i = 0; i < input.length; i++) input[i] = 0.9 * Math.sin(2 * Math.PI * 440 * (block * 128 + i) / 48000);
    const record = new Float32Array(128);
    processor.process([[input]], [[new Float32Array(128)], [record]]);
    for (const sample of record) peak = Math.max(peak, Math.abs(sample));
  }
  assert.ok(peak <= 0.89126, 'limiter must cap output below -1 dBFS');
  assert.ok(peak < 0.75, 'strong compression should reduce sustained peaks');
});

test('ENV processing is bypassed when bypass is enabled', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'scale', activeTargetMidi: null,
    inputGain: 127, outputLevel: 127, gateThreshold: 127, compThreshold: 0,
    compRatio: 127, compMakeup: 127, monitorEnabled: true, bypass: true
  }});
  const input = new Float32Array(128).fill(0.25), output = new Float32Array(128);
  processor.process([[input]], [[output]]);
  assert.ok(output.every(sample => Math.abs(sample - 0.25) < 1e-6));
});


test('pitch shifter moves a 440 Hz input toward the held C5 target on both buses', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'target-key', activeTargetMidi: 72,
    fallbackMode: 'scale', rootPc: 0, scaleMask: 0xAB5,
    retune: 0, flex: 0, humanize: 0, vibrato: 0,
    inputGain: 127, outputLevel: 127, gateThreshold: 0,
    compThreshold: 127, compRatio: 0, compMakeup: 0,
    monitorEnabled: true, feedbackEnabled: false, bypass: false, algorithm: 0
  }});
  const captured = [];
  let cursor = 0;
  for (let block = 0; block < 160; block++) {
    const input = new Float32Array(128);
    const monitor = new Float32Array(128);
    const record = new Float32Array(128);
    for (let i = 0; i < 128; i++, cursor++) {
      input[i] = 0.18 * Math.sin(2 * Math.PI * 440 * cursor / 48000);
    }
    processor.process([[input]], [[monitor], [record]]);
    if (block >= 96) {
      for (let i = 0; i < 128; i++) {
        captured.push(monitor[i]);
        assert.ok(Math.abs(monitor[i] - record[i]) < 1e-7,
          'monitor and record buses must share the corrected signal');
      }
    }
  }
  assert.ok(processor.pitchRatioTarget > 1.17 && processor.pitchRatioTarget < 1.21,
    'A4 to C5 should request approximately a three-semitone upward shift');
  const signal = captured.slice(-4096);
  let bestHz = 0, bestPower = -1;
  for (let hz = 510; hz <= 535; hz += 0.5) {
    let real = 0, imaginary = 0;
    for (let i = 0; i < signal.length; i++) {
      const phase = 2 * Math.PI * hz * i / 48000;
      real += signal[i] * Math.cos(phase);
      imaginary -= signal[i] * Math.sin(phase);
    }
    const power = real * real + imaginary * imaginary;
    if (power > bestPower) { bestPower = power; bestHz = hz; }
  }
  assert.ok(bestHz >= 518 && bestHz <= 529,
    'expected shifted fundamental near C5 (523.25 Hz), received ' + bestHz + ' Hz');
});

test('pitch shifter returns to unity ratio after unvoiced input', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'params', version: 1, mode: 'target-key', activeTargetMidi: 72,
    rootPc: 0, scaleMask: 0xAB5, retune: 0, flex: 0,
    inputGain: 127, outputLevel: 127, monitorEnabled: true, bypass: false
  }});
  let cursor = 0;
  for (let block = 0; block < 48; block++) {
    const input = new Float32Array(128);
    for (let i = 0; i < 128; i++, cursor++) input[i] = 0.18 * Math.sin(2 * Math.PI * 440 * cursor / 48000);
    processor.process([[input]], [[new Float32Array(128)], [new Float32Array(128)]]);
  }
  assert.ok(processor.pitchRatioTarget > 1.1);
  for (let block = 0; block < 100; block++) {
    processor.process([[new Float32Array(128)]], [[new Float32Array(128)], [new Float32Array(128)]]);
  }
  assert.equal(processor.pitchRatioTarget, 1);
});


test('EDIT EQ high-pass attenuates low-frequency rumble', () => {
  const measure = (hz) => {
    const processor = createProcessor();
    processor.port.onmessage({ data: {
      type: 'params', version: 1, mode: 'bypass', activeTargetMidi: null,
      rootPc: 0, scaleMask: 0x0FFF, inputGain: 127, outputLevel: 127,
      gateThreshold: 0, compThreshold: 127, compRatio: 0, compMakeup: 0,
      eqHighpass: 127, eqLowMid: 64, eqPresence: 64, eqAir: 0,
      monitorEnabled: false, bypass: false
    }});
    let cursor = 0, sum = 0, count = 0;
    for (let block = 0; block < 160; block++) {
      const input = new Float32Array(128), record = new Float32Array(128);
      for (let i = 0; i < 128; i++, cursor++) input[i] = 0.18 * Math.sin(2 * Math.PI * hz * cursor / 48000);
      processor.process([[input]], [[new Float32Array(128)], [record]]);
      if (block >= 80) for (const sample of record) { sum += sample * sample; count++; }
    }
    return Math.sqrt(sum / count);
  };
  const low = measure(40), mid = measure(1000);
  assert.ok(low < mid * 0.25, '180 Hz high-pass should strongly attenuate 40 Hz rumble');
  assert.ok(mid > 0.08, '1 kHz vocal body should remain audible');
});

test('sequencer uses shared WASM step timing and loop advancement', () => {
  const processor = createProcessor();
  processor.port.onmessage({ data: {
    type: 'sequence',
    sequence: {
      bpm: 120, swing: 0, length: 2, loop: false,
      steps: [
        { note: 60, tie: false, retune_ms: 10, fx_punch: 'none' },
        { note: 64, tie: false, retune_ms: 25, fx_punch: 'delay_throw' }
      ]
    }
  }});
  processor.port.onmessage({ data: { type: 'transport', action: 'start' }});
  assert.equal(processor.sequenceRunning, true);
  processor.advanceSequence(5999);
  assert.equal(processor.sequenceIndex, 0);
  processor.advanceSequence(1);
  assert.equal(processor.sequenceIndex, 1);
  assert.equal(processor.sequenceTargetMidi, 64);
  processor.advanceSequence(6000);
  assert.equal(processor.sequenceRunning, false);

  processor.port.onmessage({ data: {
    type: 'sequence',
    sequence: {
      bpm: 120, swing: 0.5, length: 2, loop: true,
      steps: [
        { note: 60, tie: false, retune_ms: 10, fx_punch: 'none' },
        { note: 64, tie: false, retune_ms: 25, fx_punch: 'none' }
      ]
    }
  }});
  processor.port.onmessage({ data: { type: 'transport', action: 'start' }});
  processor.advanceSequence(7500 + 4500);
  assert.equal(processor.sequenceRunning, true);
  assert.equal(processor.sequenceIndex, 0);
});

test('sequencer preserves tie notes and treats rests as uncorrected steps', () => {
  const processor = createProcessor();
  assert.equal(processor.setSequence({
    bpm: 120, swing: 0, length: 3, loop: false,
    steps: [
      { note: 60, tie: false, retune_ms: 10, fx_punch: 'none' },
      { note: 67, tie: true, retune_ms: 10, fx_punch: 'none' },
      { note: -1, tie: false, retune_ms: 40, fx_punch: 'none' }
    ]
  }), true);
  processor.startSequence();
  processor.advanceSequence(6000);
  assert.equal(processor.sequenceTargetMidi, 60);
  processor.advanceSequence(6000);
  assert.equal(processor.sequenceRest, true);
  assert.equal(processor.sequenceTargetMidi, null);
  assert.equal(processor.setSequence({
    bpm: 120, swing: 0, length: 1, loop: 'yes',
    steps: [{ note: 60, tie: false, retune_ms: 10, fx_punch: 'none' }]
  }), false);
});


test('standalone lag-bounded YIN JS reference tracks 65 Hz at both supported rates', () => {
  for (const rate of [44100, 48000]) {
    const frame = new Float32Array(4096);
    for (let i = 0; i < frame.length; i++) {
      frame[i] = Math.fround(0.35 * Math.sin(2 * Math.PI * 65 * i / rate));
    }
    const result = loadProcessorConstructor(rate).detectYinLagBounded(frame, rate);
    assert.equal(result.voiced, true);
    assert.ok(Math.abs(result.frequencyHz - 65) < 2.5,
      'expected 65 Hz at ' + rate + ', received ' + result.frequencyHz);
    assert.ok(result.confidence > 0.8);
  }
});

test('standalone lag-bounded YIN JS reference preserves a weak fundamental under dominant harmonics', () => {
  const rate = 48000;
  const frame = new Float32Array(4096);
  for (let i = 0; i < frame.length; i++) {
    const phase = 2 * Math.PI * 110 * i / rate;
    frame[i] = Math.fround(0.10 * Math.sin(phase) +
      0.50 * Math.sin(2 * phase) + 0.08 * Math.sin(3 * phase));
  }
  const result = loadProcessorConstructor(rate).detectYinLagBounded(frame, rate);
  assert.equal(result.voiced, true);
  assert.ok(Math.abs(result.frequencyHz - 110) < 5,
    'expected 110 Hz fundamental, received ' + result.frequencyHz);
});

test('standalone lag-bounded YIN JS reference matches input validation and RMS gate contract', () => {
  const Processor = loadProcessorConstructor(48000);
  const silence = new Float32Array(4096);
  const quiet = new Float32Array(4096);
  const invalid = new Float32Array(4096);
  for (let i = 0; i < quiet.length; i++) {
    quiet[i] = Math.fround(0.002 * Math.sin(2 * Math.PI * 220 * i / 48000));
  }
  invalid[17] = Number.NaN;
  assert.equal(Processor.detectYinLagBounded(silence, 48000).voiced, false);
  assert.equal(Processor.detectYinLagBounded(quiet, 48000).voiced, false);
  assert.equal(Processor.detectYinLagBounded(invalid, 48000).voiced, false);
  assert.equal(Processor.detectYinLagBounded(new Float32Array(128), 48000).voiced, false);
  assert.equal(Processor.detectYinLagBounded(silence, 7000).voiced, false);
  assert.equal(Processor.detectYinLagBounded(new Int32Array(4096), 48000).voiced, false,
    'integer typed arrays must not be accepted as Float32 PCM');
  const spoofedInt32 = new Int32Array(4096);
  for (let i = 0; i < spoofedInt32.length; i++) {
    spoofedInt32[i] = Math.round(1000 * Math.sin(2 * Math.PI * 220 * i / 48000));
  }
  Object.defineProperty(spoofedInt32, Symbol.toStringTag, { value: 'Float32Array' });
  const spoofedResult = Processor.detectYinLagBounded(spoofedInt32, 48000);
  assert.equal(spoofedResult.voiced, false,
    'Symbol.toStringTag spoofing must not bypass the Float32 PCM contract');
  assert.equal(spoofedResult.rms, 0,
    'spoofed integer arrays must be rejected before sample analysis');
  assert.equal(Processor.detectYinLagBounded(silence, 0x100000000).voiced, false,
    'sample rate must fit the C uint32_t contract');

  const foreignFloat32 = vm.runInNewContext('new Float32Array(4096)');
  assert.equal(Processor.detectYinLagBounded(foreignFloat32, 48000).voiced, false);
  for (let i = 0; i < foreignFloat32.length; i++) {
    foreignFloat32[i] = Math.fround(0.35 * Math.sin(2 * Math.PI * 220 * i / 48000));
  }
  assert.equal(Processor.detectYinLagBounded(foreignFloat32, 48000).voiced, true,
    'cross-realm Float32Array must remain supported');
});
