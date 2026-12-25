import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const source = readFileSync(new URL('../worklet/fm1-media-processor.js', import.meta.url), 'utf8');
const nativeTool = fileURLToPath(new URL('../../build/print_fm1_yin_decimated_vectors', import.meta.url));

class TestAudioWorkletProcessor {
  constructor() { this.port = { onmessage: null, postMessage() {} }; }
}

function loadProcessor(rate) {
  let Processor;
  class FakeModule {}
  const fakeWebAssembly = {
    Module: FakeModule,
    Instance: class {
      constructor() {
        const noop = () => 0;
        this.exports = new Proxy({}, {
          get: (_target, name) => {
            if (name === '_initialize') return noop;
            if (name === 'fm1_wasm_pitch_shifter_init') return () => 1;
            if (name === 'fm1_wasm_pitch_guard_update') return (hz) => hz;
            return noop;
          }
        });
      }
    }
  };
  vm.runInNewContext(source, {
    AudioWorkletProcessor: TestAudioWorkletProcessor,
    sampleRate: rate,
    WebAssembly: fakeWebAssembly,
    registerProcessor: (_name, constructor) => { Processor = constructor; }
  });
  return new Processor({ processorOptions: { dspModule: new FakeModule() } });
}

function loadProcessorWithRealWasm(rate) {
  let Processor;
  const wasmBytes = readFileSync(new URL('../fm1-dsp.wasm', import.meta.url));
  const wasmModule = new WebAssembly.Module(wasmBytes);
  vm.runInNewContext(source, {
    AudioWorkletProcessor: TestAudioWorkletProcessor,
    sampleRate: rate,
    WebAssembly,
    registerProcessor: (_name, constructor) => { Processor = constructor; }
  });
  return new Processor({ processorOptions: { dspModule: wasmModule } });
}

function makeFrame(rate, fixture) {
  const frame = new Float32Array(4096);
  let state = 0x6d2b79f5;
  for (let i = 0; i < frame.length; i++) {
    const phase = 2 * Math.PI * fixture.f0 * i / rate;
    let value = fixture.amplitude * Math.sin(phase);
    for (const [multiple, amplitude] of fixture.harmonics ?? [])
      value += amplitude * Math.sin(multiple * phase);
    if (fixture.noise) {
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      value += fixture.noise * (((state >>> 8) / 8388607.5) - 1);
    }
    frame[i] = Math.fround(value);
  }
  return frame;
}

function runNative(frame, rate) {
  const input = Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength);
  const run = spawnSync(nativeTool, [String(rate)], {
    input, encoding: 'utf8', maxBuffer: 1024 * 1024
  });
  assert.equal(run.status, 0, run.stderr || 'native decimated YIN helper failed');
  return JSON.parse(run.stdout);
}

function assertFloat32ArrayEqual(actual, expected, label) {
  assert.equal(actual.length, expected.length, label + ' length');
  for (let i = 0; i < expected.length; i++) {
    const cValue = Math.fround(expected[i]);
    assert.equal(actual[i], cValue,
      label + '[' + i + '] JS=' + actual[i] + ' C=' + cValue);
  }
}

function runActiveJavaScript(frame, rate) {
  const processor = loadProcessor(rate);
  processor.analysisBuffer.set(frame, 0);
  processor.writeIndex = 4096;
  processor.analysisSamples = 4096;
  let pitchMessage = null;
  processor.port.postMessage = (message) => {
    if (message?.type === 'pitch') pitchMessage = message;
  };
  processor.estimatePitch();
  assert.ok(pitchMessage, 'active estimatePitch() did not emit a pitch result');
  return {
    decimated: processor.decimatedFrame,
    difference: processor.difference,
    cmnd: processor.cmnd,
    inputRms: Math.fround(Math.sqrt(frame.reduce((sum, sample) => sum + sample * sample, 0) / frame.length)),
    decimatedRms: Math.fround(Math.sqrt(processor.decimatedFrame.reduce((sum, sample) => sum + sample * sample, 0) / 2048)),
    voiced: pitchMessage.f0Hz > 0,
    frequencyHz: Math.fround(pitchMessage.f0Hz),
    confidence: Math.fround(pitchMessage.confidence)
  };
}

const fixtures = [
  { name: '65 Hz bass', f0: 65, amplitude: 0.35, expectedF0: 65, toleranceHz: 2.5 },
  { name: '110 Hz with dominant harmonics', f0: 110, amplitude: 0.10, expectedF0: 110, toleranceHz: 5,
    harmonics: [[2, 0.50], [3, 0.08]] },
  { name: '220 Hz with deterministic broadband noise', f0: 220, amplitude: 0.35, noise: 0.025, expectedF0: 220, toleranceHz: 8 },
  { name: '1000 Hz upper band', f0: 1000, amplitude: 0.30, expectedF0: 1000, toleranceHz: 15 },
  { name: 'below input RMS gate', f0: 220, amplitude: 0.0020 * Math.SQRT2, expectVoiced: false },
  { name: 'at input RMS gate', f0: 220, amplitude: 0.0025 * Math.SQRT2, expectedF0: 220, toleranceHz: 10 },
  { name: 'above input RMS gate', f0: 220, amplitude: 0.0030 * Math.SQRT2, expectedF0: 220, toleranceHz: 10 },
  { name: 'high-frequency stop-band rejection', f0: 15000, amplitude: 0.30, expectVoiced: false }
];

for (const rate of [44100, 48000]) {
  for (const fixture of fixtures) {
    test('active AudioWorklet/C decimated YIN arrays — ' + fixture.name + ' at ' + rate, () => {
      const frame = makeFrame(rate, fixture);
      const js = runActiveJavaScript(frame, rate);
      const c = runNative(frame, rate);
      const maxLag = c.maxLag;
      assertFloat32ArrayEqual(js.decimated, c.decimated, 'decimated samples');
      assertFloat32ArrayEqual(js.difference.slice(0, maxLag + 1), c.difference, 'difference');
      assertFloat32ArrayEqual(js.cmnd.slice(0, maxLag + 1), c.cmnd, 'CMND');
      assert.equal(js.inputRms, Math.fround(c.inputRms), 'input RMS');
      assert.equal(js.decimatedRms, Math.fround(c.decimatedRms), 'decimated RMS');
      assert.equal(js.voiced, Boolean(c.voiced), 'voiced decision');
      assert.equal(js.frequencyHz, Math.fround(c.frequencyHz), 'frequency estimate');
      assert.equal(js.confidence, Math.fround(c.confidence), 'confidence');
      if (fixture.expectVoiced === false) {
        assert.equal(js.voiced, false, 'fixture must be rejected as unvoiced');
        assert.equal(js.frequencyHz, 0, 'unvoiced fixture must not emit a frequency');
      }
      if (fixture.expectedF0 !== undefined) {
        assert.equal(js.voiced, true, 'known voiced fixture must be accepted');
        assert.ok(Math.abs(js.frequencyHz - fixture.expectedF0) <= fixture.toleranceHz,
          'frequency truth: expected ' + fixture.expectedF0 + ' Hz ± ' +
          fixture.toleranceHz + ', received ' + js.frequencyHz + ' Hz');
      }
    });
  }
}

for (const rate of [44100, 48000]) {
  test('active AudioWorklet uses real WASM pitch guard for octave-jump confirmation and reset at ' + rate, () => {
    const processor = loadProcessorWithRealWasm(rate);
    const capture = (frame) => {
      processor.analysisBuffer.set(frame, 0);
      processor.writeIndex = 4096;
      processor.analysisSamples = 4096;
      let message = null;
      processor.port.postMessage = (value) => {
        if (value?.type === 'pitch') message = value;
      };
      processor.estimatePitch();
      assert.ok(message, 'real-WASM active estimatePitch() must emit a result');
      return message;
    };

    const tone220 = makeFrame(rate, { f0: 220, amplitude: 0.35 });
    const tone440 = makeFrame(rate, { f0: 440, amplitude: 0.30 });
    const silence = new Float32Array(4096);
    const noise = new Float32Array(4096);
    let noiseState = 0x13579bdf;
    for (let i = 0; i < noise.length; i++) {
      noiseState ^= noiseState << 13;
      noiseState ^= noiseState >>> 17;
      noiseState ^= noiseState << 5;
      noise[i] = Math.fround(0.20 * (((noiseState >>> 8) / 8388607.5) - 1));
    }

    const initial = capture(tone220);
    assert.ok(initial.confidence >= 0.72, '220 Hz fixture must cross WASM guard entry confidence');
    assert.ok(Math.abs(initial.f0Hz - 220) <= 8, 'WASM guard must admit initial 220 Hz tone');

    const jump1 = capture(tone440);
    const jump2 = capture(tone440);
    const jump3 = capture(tone440);
    assert.ok(Math.abs(jump1.f0Hz - 220) <= 8, 'first octave jump must retain prior pitch');
    assert.ok(Math.abs(jump2.f0Hz - 220) <= 8, 'second octave jump must retain prior pitch');
    assert.ok(Math.abs(jump3.f0Hz - 440) <= 12, 'third consistent octave jump must be admitted');

    const noisy = capture(noise);
    assert.equal(noisy.f0Hz, 0, 'broadband noise must clear WASM guard voicing');
    const reenteredAfterNoise = capture(tone440);
    assert.ok(Math.abs(reenteredAfterNoise.f0Hz - 440) <= 12,
      'new voiced signal must re-enter after broadband noise without stale pitch state');

    const silent = capture(silence);
    assert.equal(silent.f0Hz, 0, 'silence must immediately clear WASM guard voicing');
    const reenteredAfterSilence = capture(tone440);
    assert.ok(Math.abs(reenteredAfterSilence.f0Hz - 440) <= 12,
      'new voiced signal must re-enter after silence without stale pitch state');
  });
}
test('active AudioWorklet sequential frame recovery and stale-state reset at 48000', () => {
  const rate = 48000;
  const processor = loadProcessor(rate);
  const capture = (frame) => {
    processor.analysisBuffer.set(frame, 0);
    processor.writeIndex = 4096;
    processor.analysisSamples = 4096;
    let message = null;
    processor.port.postMessage = (value) => {
      if (value?.type === 'pitch') message = value;
    };
    processor.estimatePitch();
    assert.ok(message, 'active estimatePitch() did not emit a frame result');
    return message;
  };

  const voiced220 = makeFrame(rate, { f0: 220, amplitude: 0.35 });
  const voiced440 = makeFrame(rate, { f0: 440, amplitude: 0.30 });
  const silence = new Float32Array(4096);
  const noise = new Float32Array(4096);
  let noiseState = 0x13579bdf;
  for (let i = 0; i < noise.length; i++) {
    noiseState ^= noiseState << 13; noiseState ^= noiseState >>> 17; noiseState ^= noiseState << 5;
    noise[i] = Math.fround(0.20 * (((noiseState >>> 8) / 8388607.5) - 1));
  }

  const first = capture(voiced220);
  assert.ok(first.f0Hz > 0, 'initial 220 Hz frame must be detected');
  assert.ok(Math.abs(first.f0Hz - 220) <= 8, 'initial frequency must match 220 Hz fixture');
  assert.equal(processor.unvoicedFrames, 0);

  for (const [label, frame] of [
    ['silence 1', silence], ['silence 2', silence],
    ['broadband noise 1', noise], ['broadband noise 2', noise]
  ]) {
    const rejected = capture(frame);
    assert.equal(rejected.f0Hz, 0, label + ' must not retain a pitch estimate');
  }
  assert.equal(processor.unvoicedFrames, 4, 'four consecutive unvoiced frames tracked');
  assert.equal(processor.pitchRatioTarget, 1, 'pitch ratio target reset after four unvoiced frames');

  const recovered = capture(voiced440);
  assert.ok(recovered.f0Hz > 0, 'detector must recover on a different voiced frame');
  assert.ok(Math.abs(recovered.f0Hz - 440) <= 12, 'recovered frequency must match 440 Hz, not stale 220 Hz');
  assert.equal(processor.unvoicedFrames, 0, 'voiced frame clears unvoiced-frame counter');
});


test('real WASM pitch guard enforces entry/exit hysteresis and non-octave jump confirmation', () => {
  const processor = loadProcessorWithRealWasm(48000);
  const guard = processor.sharedDsp;
  assert.ok(guard?.pitchGuardReset && guard?.pitchGuardUpdate,
    'real WASM pitch guard exports must be available through active AudioWorklet');

  guard.pitchGuardReset();
  assert.equal(guard.pitchGuardUpdate(220, 0.719), 0,
    'confidence below 0.72 must not enter voiced state');
  assert.ok(Math.abs(guard.pitchGuardUpdate(220, 0.72) - 220) < 0.01,
    'confidence exactly at 0.72 must enter voiced state');

  assert.ok(Math.abs(guard.pitchGuardUpdate(220, 0.55) - 220) < 0.01,
    'confidence exactly at 0.55 must retain voiced state');
  assert.equal(guard.pitchGuardUpdate(220, 0.549), 0,
    'confidence below 0.55 must exit voiced state');

  guard.pitchGuardReset();
  assert.ok(Math.abs(guard.pitchGuardUpdate(220, 0.90) - 220) < 0.01,
    'guard must establish initial 220 Hz pitch');
  assert.ok(Math.abs(guard.pitchGuardUpdate(400, 0.90) - 400) < 0.01,
    'a stable jump within the 1.85 ratio bound must pass immediately');

  guard.pitchGuardReset();
  assert.ok(Math.abs(guard.pitchGuardUpdate(220, 0.90) - 220) < 0.01,
    'guard must re-establish baseline before non-octave jump');
  assert.ok(Math.abs(guard.pitchGuardUpdate(500, 0.90) - 220) < 0.01,
    'first non-octave jump confirmation must retain prior pitch');
  assert.ok(Math.abs(guard.pitchGuardUpdate(501, 0.90) - 220) < 0.01,
    'second non-octave jump confirmation must retain prior pitch');
  assert.ok(Math.abs(guard.pitchGuardUpdate(499, 0.90) - 499) < 0.01,
    'third consistent non-octave jump confirmation must be admitted');
});


test('real WASM pitch guard rejects non-finite and out-of-range inputs without stale state', () => {
  const processor = loadProcessorWithRealWasm(48000);
  const guard = processor.sharedDsp;
  assert.ok(guard?.pitchGuardReset && guard?.pitchGuardUpdate,
    'real WASM pitch guard exports must be available');

  guard.pitchGuardReset();
  assert.equal(guard.pitchGuardUpdate(Number.NaN, 0.95), 0,
    'NaN frequency must not enter voiced state');
  assert.equal(guard.pitchGuardUpdate(Number.POSITIVE_INFINITY, 0.95), 0,
    'infinite frequency must not enter voiced state');
  assert.equal(guard.pitchGuardUpdate(220, Number.NaN), 0,
    'NaN confidence must be treated as zero confidence');
  assert.equal(guard.pitchGuardUpdate(220, Number.POSITIVE_INFINITY), 0,
    'infinite confidence must be treated as zero confidence');
  assert.equal(guard.pitchGuardUpdate(20, 0.95), 0,
    'lower frequency boundary is exclusive');
  assert.equal(guard.pitchGuardUpdate(4000, 0.95), 0,
    'upper frequency boundary is exclusive');

  assert.ok(Math.abs(guard.pitchGuardUpdate(220, 0.80) - 220) < 0.01,
    'valid pitch must enter after invalid inputs');
  assert.equal(guard.pitchGuardUpdate(Number.NaN, 0.95), 0,
    'invalid frequency must immediately clear an active pitch');
  assert.ok(Math.abs(guard.pitchGuardUpdate(330, 0.80) - 330) < 0.01,
    'valid pitch must re-enter after invalid input without stale state');
});


test('real WASM pitch guard remains stable across repeated valid/invalid recovery cycles', () => {
  const processor = loadProcessorWithRealWasm(48000);
  const guard = processor.sharedDsp;
  assert.ok(guard?.pitchGuardReset && guard?.pitchGuardUpdate,
    'real WASM pitch guard exports must be available');

  const expectPitch = (hz, confidence, expected, label) => {
    const actual = guard.pitchGuardUpdate(hz, confidence);
    assert.ok(Math.abs(actual - expected) < 0.01,
      label + ': expected ' + expected + ' Hz, received ' + actual + ' Hz');
  };

  guard.pitchGuardReset();
  const cycles = [
    { valid: 196, invalid: Number.NaN, recovered: 220 },
    { valid: 220, invalid: Number.POSITIVE_INFINITY, recovered: 247 },
    { valid: 247, invalid: 20, recovered: 262 },
    { valid: 262, invalid: 4000, recovered: 294 },
    { valid: 294, invalid: 0, recovered: 330 },
    { valid: 330, invalid: 440, recovered: 349.23 }
  ];

  for (let index = 0; index < cycles.length; index++) {
    const cycle = cycles[index];
    expectPitch(cycle.valid, 0.90, cycle.valid, 'cycle ' + (index + 1) + ' initial entry');
    expectPitch(cycle.invalid, 0.95, 0, 'cycle ' + (index + 1) + ' invalid frequency clears state');
    expectPitch(cycle.recovered, 0.90, cycle.recovered,
      'cycle ' + (index + 1) + ' fresh entry after invalid frequency');
    expectPitch(cycle.recovered, 0.549, 0,
      'cycle ' + (index + 1) + ' low confidence exits state');
    expectPitch(cycle.valid, 0.90, cycle.valid,
      'cycle ' + (index + 1) + ' re-entry after confidence exit');
  }
});
