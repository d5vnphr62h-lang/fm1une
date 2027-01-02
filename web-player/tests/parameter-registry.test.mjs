import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const registry = JSON.parse(read('schemas/fm1une-parameter-registry-candidate-2027-01-02.json'));
const app = read('web-player/app.js');

function parseAppCc(source) {
  const match = source.match(/const CC = (\{[^;]+\});/);
  assert.ok(match, 'app.js CC object must exist');
  return Object.fromEntries(
    [...match[1].matchAll(/([A-Za-z][A-Za-z0-9]*):(\d+)/g)]
      .map(([, id, cc]) => [id, Number(cc)])
  );
}

test('candidate registry is pinned to the reviewed main source', () => {
  assert.equal(registry.source_commit, '5234384030888fe8ec7c127a6da5972d382341a0');
  assert.equal(registry.status, 'source-derived-candidate-not-owner-approved');
});

test('registry MIDI CC assignments exactly match the WebPlayer CC object', () => {
  const appCc = parseAppCc(app);
  const registryCc = Object.fromEntries([
    ...registry.parameters.filter(p => p.midi_cc !== null).map(p => [p.id, p.midi_cc]),
    ...registry.state_controls.filter(s => s.midi_cc !== undefined && s.midi_cc !== null).map(s => [s.id, s.midi_cc])
  ]);
  assert.deepEqual(registryCc, appCc);
  const values = Object.values(registryCc);
  assert.equal(new Set(values).size, values.length, 'each CC must have one registry owner');
});

test('raw parameter ranges and defaults are valid', () => {
  const ids = registry.parameters.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length, 'parameter IDs must be unique');
  for (const parameter of registry.parameters) {
    assert.ok(parameter.raw_range.min <= parameter.default);
    assert.ok(parameter.default <= parameter.raw_range.max);
    assert.ok(parameter.conversion.length > 0);
    assert.ok(parameter.webplayer.length > 0);
    assert.ok(parameter.firmware.length > 0);
  }
});

test('MIDI scale profile excludes local-only Minor Pentatonic index 3', () => {
  const scale = registry.parameters.find(p => p.id === 'scale');
  assert.deepEqual(scale.raw_range, { min: 0, max: 3 });
  assert.deepEqual(registry.midi_profile.scale_midi_range, { min: 0, max: 2 });
  assert.match(app, /if\(id==='scale'&&Number\(value\)>2\)return/);
});

test('registry keeps host state separate from continuous DSP parameters', () => {
  const ids = registry.state_controls.map(s => s.id);
  for (const id of ['bypass', 'algorithm', 'feedbackEnabled', 'monitorEnabled', 'activeTargetMidi', 'presetIdentity', 'sequenceTransport']) {
    assert.ok(ids.includes(id), 'missing separate state domain: ' + id);
  }
});
