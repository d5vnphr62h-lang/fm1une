import test from 'node:test';
import assert from 'node:assert/strict';
import { Fm1LiveVoiceController, inspectAudioInputTrack } from '../live-voice-controller.mjs';

test('controller delegates to the existing audio chain and never creates another engine', async () => {
  const calls = [];
  const state = { running: false, starting: false };
  const controller = new Fm1LiveVoiceController({
    getState: () => state,
    applyParams: (params) => calls.push(['apply', params]),
    startAudio: (options) => { calls.push(['start', options]); state.starting = true; return Promise.resolve().then(() => { state.running = true; state.starting = false; }); },
    stopAudio: () => { calls.push(['stop']); state.running = false; },
    syncWorkletParams: () => calls.push(['sync']),
    setDeviceId: (id) => calls.push(['device', id])
  });

  controller.applyPlan({ inputGain: 92 }, { source: 'virtual' });
  assert.equal(controller.active, false);
  const started = controller.start('mic-1', { source: 'virtual' });
  assert.equal(calls.find(([kind]) => kind === 'start')[1].deviceId, 'mic-1');
  assert.equal(controller.active, true);
  await started;
  assert.equal(controller.active, true);
  controller.sync({ retune: 12 }, { source: 'visual' });
  assert.equal(controller.lastPlan.source, 'visual');
  controller.stop();
  assert.equal(controller.active, false);
  assert.deepEqual(calls.map(([kind]) => kind), ['apply', 'sync', 'device', 'start', 'apply', 'sync', 'stop']);
});

test('controller rejects incomplete integration contracts', () => {
  assert.throws(() => new Fm1LiveVoiceController(), /required/);
});

test('input diagnostics expose actual track settings without leaking device identifiers', () => {
  const result = inspectAudioInputTrack({
    getSettings: () => ({
      deviceId: 'private-device-token',
      groupId: 'private-group-token',
      sampleRate: 48000,
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false
    }),
    getCapabilities: () => ({ echoCancellation: [false, true], noiseSuppression: [false], autoGainControl: [false] })
  });
  assert.equal(result.available, true);
  assert.equal(result.sampleRate, 48000);
  assert.equal(result.channelCount, 1);
  assert.equal(result.deviceIdAvailable, true);
  assert.equal(result.groupIdAvailable, true);
  assert.equal('deviceId' in result, false);
  assert.equal('groupId' in result, false);
});
