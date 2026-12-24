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
      assert.equal(js.voiced, Boolean(c.voiced), 'voiced decision');
      assert.equal(js.minLag, c.minLag, 'minimum lag');
      assert.equal(js.maxLag, c.maxLag, 'maximum lag');
      assertFloat32ArrayClose(js.difference, c.difference, 'difference');
      assertFloat32ArrayClose(js.cmnd, c.cmnd, 'CMND');
      assert.equal(js.rms, Math.fround(c.rms), 'RMS float32 parity');
      assert.equal(js.frequencyHz, Math.fround(c.frequencyHz),
        'frequency float32 parity JS=' + js.frequencyHz + ' C=' + c.frequencyHz);
      assert.equal(js.confidence, Math.fround(c.confidence), 'confidence float32 parity');
      assert.ok(js.bestLag > 0 && js.candidateLag > 0, 'lag selection diagnostics missing');
    });
  }
}
