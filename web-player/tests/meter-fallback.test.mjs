import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function load() {
  let Cls = null;
  const posted = [];
  class AudioWorkletProcessor { constructor() { this.port = { postMessage: (m) => posted.push(m), onmessage: null }; } }
  vm.runInNewContext(readFileSync(new URL('../worklet/fm1-meter-fallback.js', import.meta.url), 'utf8'), {
    AudioWorkletProcessor, Math, Number, registerProcessor: (_name, c) => { Cls = c; }
  });
  return { proc: new Cls(), posted };
}
const sine = (n, amp) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(2 * Math.PI * 220 * i / 48000));

test('fallback reports meter, keeps monitor muted by default and feeds the record bus', () => {
  const { proc, posted } = load();
  const out = [new Float32Array(128), new Float32Array(128)];
  for (let b = 0; b < 16; b++) proc.process([[sine(128, 0.05)]], [[out[0]], [out[1]]]);
  assert.ok(posted.length >= 1 && posted.every((m) => m.type === 'meter'));
  assert.ok(posted[0].rms > 0.01, 'rms ' + posted[0].rms);
  assert.ok(out[0].every((v) => v === 0), 'monitor must stay muted');
  assert.ok(out[1].some((v) => Math.abs(v) > 0.005), 'record bus carries audio');
});

test('fallback monitor only after explicit enable; invalid params are ignored', () => {
  const { proc } = load();
  proc.port.onmessage({ data: { type: 'params', monitorEnabled: true, inputGain: 9999, outputLevel: 'x' } });
  assert.equal(proc.params.inputGain, 96);
  const out = [new Float32Array(128), new Float32Array(128)];
  proc.process([[sine(128, 0.2)]], [[out[0]], [out[1]]]);
  assert.ok(out[0].some((v) => Math.abs(v) > 0.01));
});
