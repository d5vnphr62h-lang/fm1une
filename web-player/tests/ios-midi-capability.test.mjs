import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const start = app.indexOf('function hasNativeMidiBridge(bridge){');
const end = app.indexOf('async function connectMidi(){', start);
assert.ok(start >= 0 && end > start, 'MIDI capability helper boundaries must exist');
const context = vm.createContext({});
vm.runInContext(app.slice(start, end), context);

test('supported Web MIDI is not reported as unavailable', () => {
  assert.equal(context.midiUnavailableMessage({ requestMIDIAccess() {} }, null), '');
});

test('a valid native bridge is preferred as a supported MIDI transport', () => {
  const bridge = { version: 1, requestAccess() {}, send() {}, setMessageHandler() {}, setStateChangeHandler() {} };
  assert.equal(context.hasNativeMidiBridge(bridge), true);
  assert.equal(context.midiUnavailableMessage({}, bridge), '');
});

test('iPhone and iPad without Web MIDI explain the native bridge requirement', () => {
  for (const userAgent of [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
    'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15'
  ]) {
    assert.match(context.midiUnavailableMessage({ userAgent }, null), /iOS BROWSER.*NATIVE MIDI BRIDGE REQUIRED/);
  }
});

test('iPadOS desktop-mode user agent is recognized by touch-capable MacIntel platform', () => {
  assert.match(context.midiUnavailableMessage({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 5 }, null), /iOS BROWSER.*NATIVE MIDI BRIDGE REQUIRED/);
});

test('other unsupported browsers get a generic capability message', () => {
  assert.match(context.midiUnavailableMessage({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux x86_64', maxTouchPoints: 0 }, null), /WEB MIDI UNAVAILABLE/);
});

test('native CoreMIDI adapter exposes ports, forwards MIDI messages and sends output', async () => {
  let messageHandler, stateHandler;
  const sent = [];
  const bridge = {
    version: 1,
    async requestAccess() {
      return {
        inputs: [{ id: 'fm1-in', profileId: 'fm1-stable-profile', name: 'FM-1', type: 'input' }],
        outputs: [{ id: 'fm1-out', name: 'FM-1 OUT', type: 'output' }]
      };
    },
    send: (portId, bytes) => sent.push({ portId, bytes }),
    setMessageHandler: callback => { messageHandler = callback; },
    setStateChangeHandler: callback => { stateHandler = callback; },
    close() {}
  };
  const access = await context.createNativeMidiAccess(bridge);
  const input = access.inputs.get('fm1-in');
  const output = access.outputs.get('fm1-out');
  assert.equal(input.profileId, 'fm1-stable-profile');
  let received = null;
  input.onmidimessage = event => { received = event; };
  messageHandler({ portId: 'fm1-in', data: [0x90, 60, 100], receivedTime: 123 });
  assert.deepEqual(Array.from(received.data), [0x90, 60, 100]);
  assert.equal(received.target, input);
  assert.equal(received.currentTarget, input);
  assert.equal(received.timeStamp, 123);
  output.send([0xB0, 20, 64]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].portId, 'fm1-out');
  // The adapter runs in a VM realm; normalize the cross-realm byte array before comparison.
  assert.deepEqual(Array.from(sent[0].bytes), [0xB0, 20, 64]);
  stateHandler({ action: 'disconnected', port: { id: 'fm1-in', type: 'input' } });
  assert.equal(access.inputs.has('fm1-in'), false);
});


test('native bridge accepts only complete MIDI 1.0 channel-voice messages', () => {
  const valid = [0x90, 60, 100];
  assert.deepEqual(Array.from(context.normalizeMidi1ChannelVoice(valid)), valid);
  assert.deepEqual(Array.from(context.normalizeMidi1ChannelVoice([0xC0, 7])), [0xC0, 7]);
  for (const invalid of [
    [0xF0, 1, 2],
    [0x90, 60],
    [0xC0, 7, 8],
    [0x90, 60, 128],
    [0x90, 60, -1],
    [0x90, 60, 1.5]
  ]) {
    assert.equal(context.normalizeMidi1ChannelVoice(invalid), null);
  }
});
