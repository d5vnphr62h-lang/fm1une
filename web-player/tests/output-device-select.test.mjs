import test from 'node:test';
import assert from 'node:assert/strict';
import { listOutputDevices, resolveOutputId, sinkSupport, applySink } from '../output-device-select.mjs';
const devs = [
  { kind: 'audioinput', deviceId: 'i1', label: 'mic' },
  { kind: 'audiooutput', deviceId: 'default', label: 'Default' },
  { kind: 'audiooutput', deviceId: 'a', label: 'Speaker' },
  { kind: 'audiooutput', deviceId: 'b', label: 'FM-1 USB Audio' },
  { kind: 'audiooutput', deviceId: 'c', label: '' },
];
test('lists only real outputs, FM-1 first', () => {
  const o = listOutputDevices(devs);
  assert.deepEqual(o.map(x => x.id), ['b', 'a', 'c']);
  assert.equal(o[0].fm1, true);
  assert.equal(o[2].label, 'OUTPUT 3');
  assert.deepEqual(listOutputDevices(null), []);
});
test('resolveOutputId falls back to default when device vanished', () => {
  const o = listOutputDevices(devs);
  assert.equal(resolveOutputId('b', o), 'b');
  assert.equal(resolveOutputId('gone', o), '');
});
test('applySink reports unsupported, success and failure', async () => {
  assert.equal(sinkSupport({}), false);
  assert.deepEqual(await applySink({}, 'a'), { ok: false, reason: 'unsupported' });
  let got; assert.deepEqual(await applySink({ setSinkId: async id => { got = id; } }, 'a'), { ok: true }); assert.equal(got, 'a');
  const r = await applySink({ setSinkId: async () => { const e = new Error('x'); e.name = 'NotAllowedError'; throw e; } }, 'a');
  assert.equal(r.ok, false); assert.equal(r.reason, 'NotAllowedError');
});
