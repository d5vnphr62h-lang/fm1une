import test from 'node:test';
import assert from 'node:assert/strict';
import {
  supportsAudioOutputSelection,
  listAudioOutputDevices,
  selectAudioOutput
} from '../audio-output-routing.js';

test('output selection is reported only when AudioContext exposes setSinkId', () => {
  assert.equal(supportsAudioOutputSelection({ setSinkId() {} }), true);
  assert.equal(supportsAudioOutputSelection({}), false);
  assert.equal(supportsAudioOutputSelection(null), false);
});

test('output enumeration returns only audiooutput devices', async () => {
  const devices = await listAudioOutputDevices({
    enumerateDevices: async () => [
      { kind: 'audioinput', deviceId: 'mic-1' },
      { kind: 'audiooutput', deviceId: 'speaker-1' },
      { kind: 'videoinput', deviceId: 'camera-1' },
      { kind: 'audiooutput', deviceId: 'headphones-1' }
    ]
  });
  assert.deepEqual(devices.map(device => device.deviceId), ['speaker-1', 'headphones-1']);
});

test('output enumeration safely returns an empty list when unavailable', async () => {
  assert.deepEqual(await listAudioOutputDevices(null), []);
  assert.deepEqual(await listAudioOutputDevices({}), []);
});

test('selectAudioOutput applies the selected device to AudioContext', async () => {
  const selected = [];
  const context = { setSinkId: async id => selected.push(id) };
  assert.equal(await selectAudioOutput(context, 'speaker-1'), 'speaker-1');
  assert.deepEqual(selected, ['speaker-1']);
});

test('selectAudioOutput rejects unsupported browsers instead of claiming success', async () => {
  await assert.rejects(
    selectAudioOutput({}, 'speaker-1'),
    /not supported/
  );
});
