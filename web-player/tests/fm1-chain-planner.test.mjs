import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectFm1Platform,
  planFm1InputChain,
  Fm1ChainScheduler
} from '../fm1-chain-planner.mjs';

test('planner keeps the microphone/DSP path independent from FM source and MIDI', () => {
  for (const source of ['virtual', 'visual', 'physical']) {
    const plan = planFm1InputChain({
      fmSource: source,
      platform: { isIosWebKit: true, hasWebMidi: false, wiredHeadphonesConfirmed: true },
      desired: { inputGain: 92, outputLevel: 88, monitorEnabled: false },
      deviceId: 'iphone-input'
    });
    assert.equal(plan.source, source);
    assert.equal(plan.micPlan.enabled, true);
    assert.deepEqual(plan.micPlan.constraints.audio.deviceId, { exact: 'iphone-input' });
    assert.equal(plan.midiPlan.audioDuplex, false);
  }
});

test('monitoring is blocked until wired headphones are explicitly confirmed', () => {
  const blocked = planFm1InputChain({
    platform: { isIosWebKit: true, hasWebMidi: false, wiredHeadphonesConfirmed: false },
    desired: { monitorEnabled: true }
  });
  assert.equal(blocked.dspPlan.monitorEnabled, false);
  assert.ok(blocked.warnings.includes('monitor_blocked_until_headphones_confirmed'));
  assert.ok(blocked.warnings.includes('ios_wired_headphones_unconfirmed'));

  const allowed = planFm1InputChain({
    platform: { wiredHeadphonesConfirmed: true },
    desired: { monitorEnabled: true }
  });
  assert.equal(allowed.dspPlan.monitorEnabled, true);
});

test('an iOS host with an injected Web MIDI API is not rejected by user-agent alone', () => {
  const nav = {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    requestMIDIAccess() {}
  };
  const detected = detectFm1Platform(nav, { AudioContext() {}, isSecureContext: true });
  assert.equal(detected.isIosWebKit, true);
  assert.equal(detected.hasWebMidi, true);
  assert.equal(detected.browserFamily, 'ios-webkit');
  const plan = planFm1InputChain({
    fmSource: 'physical',
    platform: { ...detectFm1Platform(nav), wiredHeadphonesConfirmed: true }
  });
  assert.equal(plan.midiPlan.mode, 'bridge_available');
  assert.equal(plan.midiPlan.outputEnabled, false);
});

test('scheduler invokes microphone start synchronously and does not restart on FM source changes', async () => {
  const calls = [];
  const voice = {
    state: { active: false },
    applyPlan(params) { calls.push(['apply', params]); },
    start(deviceId, plan) {
      calls.push(['start', deviceId, plan.source]);
      this.state.active = true;
      return Promise.resolve();
    },
    sync(params, plan) { calls.push(['sync', plan.source]); },
    async stop() { calls.push(['stop']); this.state.active = false; }
  };
  const midi = { allNotesOffFm1Only() { calls.push(['all-notes-off']); } };
  const scheduler = new Fm1ChainScheduler({ voiceController: voice, midiAdapter: midi });

  const first = scheduler.schedule({
    fmSource: 'virtual',
    deviceId: 'mic-1',
    presetParams: { inputGain: 90 },
    wiredHeadphonesConfirmed: true
  });
  assert.equal(calls[1][0], 'start', 'start is invoked before schedule yields to its caller');
  assert.equal(calls[1][1], 'mic-1');
  await first;

  await scheduler.schedule({ fmSource: 'visual', startMic: true });
  assert.equal(calls.filter(([kind]) => kind === 'start').length, 1);
  assert.ok(calls.some(([kind, source]) => kind === 'sync' && source === 'visual'));
  await scheduler.teardown();
  assert.ok(calls.some(([kind]) => kind === 'all-notes-off'));
  assert.ok(calls.some(([kind]) => kind === 'stop'));
});

test('a delayed schedule cannot start the microphone outside a user gesture', async () => {
  let starts = 0;
  const scheduler = new Fm1ChainScheduler({
    voiceController: { state: { active: false }, start() { starts += 1; } }
  });
  await assert.rejects(
    scheduler.schedule({ startMic: true, delayMs: 1 }),
    /MIC_START_REQUIRES_USER_GESTURE/
  );
  assert.equal(starts, 0);
});

test('worklet parameters are bounded to the current WebPlayer 0..127 control contract', () => {
  const plan = planFm1InputChain({
    desired: { inputGain: 999, retune: -10, root: 13, scale: 99, bypass: 1 }
  });
  assert.equal(plan.dspPlan.inputGain, 127);
  assert.equal(plan.dspPlan.retune, 0);
  assert.equal(plan.dspPlan.root, 11);
  assert.equal(plan.dspPlan.scale, 2);
  assert.equal(plan.dspPlan.bypass, true);
});

test('concurrent start requests share one microphone startup and publish only the latest plan', async () => {
  let starts = 0;
  let finishStart;
  const published = [];
  const voice = {
    state: { active: false },
    applyPlan() {},
    start() {
      starts += 1;
      return new Promise((resolve) => { finishStart = () => { this.state.active = true; resolve(); }; });
    },
    sync(_params, plan) { published.push('sync:' + plan.source); }
  };
  const scheduler = new Fm1ChainScheduler({
    voiceController: voice,
    onPlanChange: (plan) => published.push('plan:' + plan.source)
  });

  const first = scheduler.schedule({ fmSource: 'virtual' });
  const second = scheduler.schedule({ fmSource: 'visual' });
  assert.equal(starts, 1);
  finishStart();
  await Promise.all([first, second]);
  assert.ok(published.includes('plan:visual'));
  assert.ok(!published.includes('plan:virtual'));
});


test('platform detection reports browser capabilities instead of relying on user-agent alone', () => {
  const androidNav = {
    userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
    platform: 'Linux armv8l',
    maxTouchPoints: 5,
    requestMIDIAccess() {},
    mediaDevices: { getUserMedia() {} }
  };
  class AudioContext {}
  class AudioWorkletNode {}
  class MediaRecorder {}
  const android = detectFm1Platform(androidNav, {
    AudioContext, AudioWorkletNode, MediaRecorder, isSecureContext: true,
    WebAssembly: {}
  });
  assert.equal(android.browserFamily, 'android');
  assert.equal(android.isAndroid, true);
  assert.equal(android.hasWebMidi, true);
  assert.equal(android.audioCaptureAvailable, true);
  assert.equal(android.hasAudioWorklet, true);
  assert.equal(android.hasMediaRecorder, true);

  const ios = detectFm1Platform({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    mediaDevices: { getUserMedia() {} }
  }, { webkitAudioContext: AudioContext, isSecureContext: true });
  assert.equal(ios.browserFamily, 'ios-webkit');
  assert.equal(ios.hasWebMidi, false);
  assert.equal(ios.audioCaptureAvailable, true);

  const insecure = detectFm1Platform({
    mediaDevices: { getUserMedia() {} }
  }, { AudioContext, isSecureContext: false });
  assert.equal(insecure.audioCaptureAvailable, false);
});
