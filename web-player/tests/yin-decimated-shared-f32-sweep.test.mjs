import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const manifestPath = new URL('../../bench/f32-sweep/generated/manifest.json', import.meta.url);
const nativeTool = new URL('../../build/print_fm1_yin_decimated_vectors', import.meta.url);
const workletSource = readFileSync(new URL('../worklet/fm1-media-processor.js', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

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
        this.exports = new Proxy({}, { get: (_target, name) => {
          if (name === '_initialize') return noop;
          if (name === 'fm1_wasm_pitch_shifter_init') return () => 1;
          if (name === 'fm1_wasm_pitch_guard_update') return hz => hz;
          return noop;
        }});
      }
    }
  };
  vm.runInNewContext(workletSource, {
    AudioWorkletProcessor: TestAudioWorkletProcessor, sampleRate: rate,
    WebAssembly: fakeWebAssembly,
    registerProcessor: (_name, constructor) => { Processor = constructor; }
  });
  return new Processor({ processorOptions: { dspModule: new FakeModule() } });
}
function runNative(payload, rate) {
  const run = spawnSync(nativeTool.pathname, [String(rate)], { input: payload, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr || 'native detector failed');
  return JSON.parse(run.stdout);
}
function runJavaScript(payload, rate) {
  const frame = new Float32Array(payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength));
  const processor = loadProcessor(rate);
  processor.analysisBuffer.set(frame, 0);
  processor.writeIndex = 4096;
  processor.analysisSamples = 4096;
  let pitch = null;
  processor.port.postMessage = message => { if (message?.type === 'pitch') pitch = message; };
  processor.estimatePitch();
  assert.ok(pitch, 'active estimatePitch() must emit pitch result');
  return { frame, pitch, decimated: processor.decimatedFrame,
    difference: processor.difference, cmnd: processor.cmnd,
    inputRms: Math.fround(Math.sqrt(frame.reduce((sum, x) => sum + x*x, 0) / frame.length)),
    decimatedRms: Math.fround(Math.sqrt(processor.decimatedFrame.reduce((sum,x)=>sum+x*x,0)/2048)) };
}
function equalF32(actual, expected, label) {
  assert.equal(actual.length, expected.length, label + ' length');
  for (let i=0;i<expected.length;i++)
    assert.equal(actual[i], Math.fround(expected[i]), label + '['+i+']');
}

test('shared .f32 manifest binds all payloads to SHA-256 and exact source SHA', () => {
  assert.match(manifest.git_sha, /^[0-9a-f]{40}$/);
  assert.equal(manifest.fixture_count, manifest.fixtures.length);
  assert.equal(manifest.fixtures.length, 22);
  for (const row of manifest.fixtures) {
    const payload = readFileSync(new URL('../../bench/f32-sweep/generated/' + row.file, import.meta.url));
    assert.equal(payload.length, 4096 * 4, row.fixture_id + ' byte length');
    assert.equal(createHash('sha256').update(payload).digest('hex'), row.payload_sha256, row.fixture_id + ' SHA-256');
  }
});

for (const row of manifest.fixtures) {
  test('shared Float32 C/AudioWorklet parity — ' + row.fixture_id + ' at ' + row.sample_rate_hz, () => {
    const payload = readFileSync(new URL('../../bench/f32-sweep/generated/' + row.file, import.meta.url));
    const c = runNative(payload, row.sample_rate_hz);
    const js = runJavaScript(payload, row.sample_rate_hz);
    equalF32(js.decimated, c.decimated, 'decimated');
    equalF32(js.difference.slice(0, c.maxLag + 1), c.difference, 'difference');
    equalF32(js.cmnd.slice(0, c.maxLag + 1), c.cmnd, 'CMND');
    assert.equal(js.inputRms, Math.fround(c.inputRms), 'input RMS');
    assert.equal(js.decimatedRms, Math.fround(c.decimatedRms), 'decimated RMS');
    assert.equal(js.pitch.f0Hz, Math.fround(c.frequencyHz), 'frequency');
    assert.equal(Math.fround(js.pitch.confidence), Math.fround(c.confidence), 'confidence');
    assert.equal(js.pitch.f0Hz > 0, Boolean(c.voiced), 'C/JS voicing parity');
    assert.equal(js.pitch.f0Hz > 0, Boolean(row.expected_voiced), 'manifest expected voicing');
    if (row.expected_voiced) {
      const toleranceHz = ({
        low_frequency_coverage: 3,
        harmonic_discrimination: 5,
        clean_tone_baseline: 8,
        upper_band_coverage: 15,
        rms_gate_boundary: 10
      })[row.category];
      assert.ok(Number.isFinite(toleranceHz), 'fixture category must define an F0 tolerance');
      assert.ok(Math.abs(js.pitch.f0Hz - row.reference_f0_hz) <= toleranceHz,
        row.fixture_id + ' at ' + row.sample_rate_hz + ' Hz: expected ' +
        row.reference_f0_hz + ' Hz ± ' + toleranceHz + ', received ' + js.pitch.f0Hz + ' Hz');
    } else {
      assert.equal(js.pitch.f0Hz, 0, row.fixture_id + ' must not emit an F0 below the RMS gate');
    }
    assert.equal(Math.fround(c.inputRms), Math.fround(row.dynamics.post_dynamics_input_rms),
      'post-dynamics RMS metadata');
  });
}
