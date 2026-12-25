import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const source = readFileSync(new URL('../worklet/fm1-media-processor.js', import.meta.url), 'utf8');
const nativeTool = fileURLToPath(new URL('../../build/print_fm1_yin_lag_bounded_vectors', import.meta.url));

class TestAudioWorkletProcessor {
  constructor() {
    this.port = { onmessage: null, postMessage() {} };
  }
}

function loadProcessor(rate) {
  let Processor;
  vm.runInNewContext(source, {
    AudioWorkletProcessor: TestAudioWorkletProcessor,
    sampleRate: rate,
    WebAssembly,
    registerProcessor: (_name, constructor) => { Processor = constructor; }
  });
  return Processor;
}

function makeFrame(rate, count, kind) {
  const frame = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const phase = 2 * Math.PI * kind.f0 * i / rate;
    let value = kind.amplitude * Math.sin(phase);
    if (kind.harmonics) {
      for (const [multiple, amplitude] of kind.harmonics) {
        value += amplitude * Math.sin(multiple * phase);
      }
    }
    if (kind.noise) {
      let state = (0x12345678 ^ i) >>> 0;
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      value += kind.noise * (((state >>> 8) / 8388607.5) - 1);
    }
    frame[i] = Math.fround(value);
  }
  return frame;
}

function runNative(frame, rate) {
  const input = Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength);
  const run = spawnSync(nativeTool, [String(frame.length), String(rate)], {
    input, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024
  });
  assert.equal(run.status, 0, run.stderr || 'native YIN parity tool failed');
  return JSON.parse(run.stdout);
}

function assertFloat32ArrayClose(actual, expected, label) {
  assert.equal(actual.length, expected.length, label + ' length mismatch');
  for (let i = 0; i < expected.length; i++) {
    // The native helper serializes C float values as 9 significant decimal
    // digits, which is sufficient for binary32 round-trip. Parse that value
    // back to binary32 before comparing it with the JS Float32Array element;
    // comparing the decimal JSON number as a binary64 value adds a spurious
    // representation error and can reject identical float32 results.
    const cFloat32 = Math.fround(expected[i]);
    assert.equal(actual[i], cFloat32, label + '[' + i + '] JS=' +
      actual[i] + ' C(float32)=' + cFloat32 + ' JSON=' + expected[i]);
  }
}


function assertEstimateParity(js, c, label) {
  assert.equal(js.voiced, Boolean(c.voiced), label + ' voiced decision');
  assert.equal(js.rms, Math.fround(c.rms), label + ' RMS float32 parity');
  assert.equal(js.frequencyHz, Math.fround(c.frequencyHz), label + ' frequency parity');
  assert.equal(js.confidence, Math.fround(c.confidence), label + ' confidence parity');
  assert.equal(js.minLag, c.minLag, label + ' minimum lag');
  assert.equal(js.maxLag, c.maxLag, label + ' maximum lag');
  assertFloat32ArrayClose(js.difference, c.difference, label + ' difference');
  assertFloat32ArrayClose(js.cmnd, c.cmnd, label + ' CMND');
}

function makeNoiseFrame(count, amplitude) {
  const frame = new Float32Array(count);
  let state = 0x6d2b79f5;
  for (let i = 0; i < count; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    frame[i] = Math.fround(amplitude * (((state >>> 8) / 8388607.5) - 1));
  }
  return frame;
}

const cases = [
  { name: 'bass 65 Hz', count: 4096, f0: 65, amplitude: 0.35 },
  { name: 'dominant second and third harmonics', count: 4096, f0: 110,
    amplitude: 0.10, harmonics: [[2, 0.50], [3, 0.08]] },
  { name: 'midrange 440 Hz', count: 2048, f0: 440, amplitude: 0.30 },
  { name: 'noisy 220 Hz', count: 4096, f0: 220, amplitude: 0.35, noise: 0.025 }
];

for (const rate of [44100, 48000]) {
  for (const fixture of cases) {
    test('C/JS lag-bounded YIN intermediate parity — ' + fixture.name + ' at ' + rate, () => {
      const frame = makeFrame(rate, fixture.count, fixture);
      const js = loadProcessor(rate).detectYinLagBounded(frame, rate);
      const c = runNative(frame, rate);
      assertEstimateParity(js, c, fixture.name + ' at ' + rate);
      assert.ok(js.bestLag > 0 && js.candidateLag > 0, 'lag selection diagnostics missing');
    });
  }
}


for (const rate of [44100, 48000]) {
  const rejectedCases = [
    {
      name: 'below RMS gate',
      frame: (() => {
        const frame = new Float32Array(4096);
        for (let i = 0; i < frame.length; i++)
          frame[i] = Math.fround(0.002 * Math.sin(2 * Math.PI * 220 * i / rate));
        return frame;
      })()
    },
    { name: 'DC-only input', frame: new Float32Array(4096).fill(0.25) },
    { name: 'broadband unvoiced noise', frame: makeNoiseFrame(4096, 0.25) },
    {
      name: 'non-finite sample',
      frame: (() => {
        const frame = makeFrame(rate, 4096, { f0: 220, amplitude: 0.3 });
        frame[127] = Number.NaN;
        return frame;
      })()
    },
    { name: 'short analysis window', frame: makeFrame(rate, 256, { f0: 220, amplitude: 0.3 }) }
  ];

  for (const fixture of rejectedCases) {
    test('C/JS lag-bounded YIN rejection parity — ' + fixture.name + ' at ' + rate, () => {
      const js = loadProcessor(rate).detectYinLagBounded(fixture.frame, rate);
      const c = runNative(fixture.frame, rate);
      assertEstimateParity(js, c, fixture.name + ' at ' + rate);
      assert.equal(js.voiced, false, 'fixture must remain unvoiced');
      if (js.rms < 0.0025) {
        assert.equal(js.difference.length, 0, 'below-gate difference diagnostics must be empty');
        assert.equal(js.cmnd.length, 0, 'below-gate CMND diagnostics must be empty');
      }
    });
  }
}


test('C/JS lag-bounded YIN parity — RMS-passing frame with unsupported lag interval', () => {
  const rate = 384000;
  const frame = makeFrame(rate, 256, { f0: 220, amplitude: 0.3 });
  const js = loadProcessor(rate).detectYinLagBounded(frame, rate);
  const c = runNative(frame, rate);
  assertEstimateParity(js, c, 'unsupported lag interval at ' + rate);
  assert.equal(js.voiced, false);
  assert.equal(js.minLag, 384);
  assert.equal(js.maxLag, 127);
  assert.equal(js.difference.length, 0);
  assert.equal(js.cmnd.length, 0);
});


for (const rate of [44100, 48000]) {
  test('C/JS lag-bounded YIN parity — 1000 Hz upper endpoint at ' + rate, () => {
    const frame = makeFrame(rate, 4096, { f0: 1000, amplitude: 0.30 });
    const js = loadProcessor(rate).detectYinLagBounded(frame, rate);
    const c = runNative(frame, rate);
    assertEstimateParity(js, c, '1000 Hz endpoint at ' + rate);
    assert.equal(js.voiced, true);
    assert.ok(Math.abs(js.frequencyHz - 1000) < 12,
      'upper endpoint estimate was ' + js.frequencyHz);
  });

  for (const targetRms of [0.0020, 0.0025, 0.0030]) {
    test('C/JS lag-bounded YIN parity — RMS boundary ' + targetRms + ' at ' + rate, () => {
      const amplitude = targetRms * Math.sqrt(2);
      const frame = makeFrame(rate, 4096, { f0: 220, amplitude });
      const js = loadProcessor(rate).detectYinLagBounded(frame, rate);
      const c = runNative(frame, rate);
      assertEstimateParity(js, c, 'RMS boundary ' + targetRms + ' at ' + rate);
      if (js.rms < Math.fround(0.0025)) {
        assert.equal(js.voiced, false, 'below-threshold fixture must be rejected');
        assert.equal(js.difference.length, 0);
        assert.equal(js.cmnd.length, 0);
      } else {
        assert.equal(js.voiced, true, 'at/above-threshold sine must be accepted');
        assert.ok(Math.abs(js.frequencyHz - 220) < 5);
      }
    });
  }
}
