import test from 'node:test';
import assert from 'node:assert/strict';
import { createMidiAccess, selectMidiOutput } from '../midi-bridge.js';

function nativeWindow() {
  const messages = [];
  return {
    messages,
    ref: {
      webkit: { messageHandlers: { fm1Midi: { postMessage: message => messages.push(message) } } }
    }
  };
}

test('uses Web MIDI when no native WKWebView handler is injected', async () => {
  let options;
  const access = { inputs: new Map(), outputs: new Map() };
  const midi = createMidiAccess({
    navigatorRef: { requestMIDIAccess: async value => { options = value; return access; } },
    windowRef: {}
  });
  assert.equal(midi.mode, 'web-midi');
  assert.equal(await midi.requestAccess(), access);
  assert.deepEqual(options, { sysex: false });
});

test('native bridge requests access, exposes ports, sends bytes and delivers input', async () => {
  const { ref, messages } = nativeWindow();
  const midi = createMidiAccess({ navigatorRef: {}, windowRef: ref });
  assert.equal(midi.mode, 'ios-coremidi-bridge');
  const pending = midi.requestAccess();
  const request = messages[0];
  assert.equal(request.type, 'requestAccess');
  assert.equal(request.sysex, false);

  ref.fm1MidiBridge.receive({
    version: 1, type: 'accessGranted', requestId: request.requestId,
    inputs: [{ id: 'core-in-1', name: 'FM-1 Input', groupId: 'fm1-pair' }],
    outputs: [{ id: 'core-out-1', name: 'FM-1 Output', groupId: 'fm1-pair' }]
  });
  const access = await pending;
  const input = access.inputs.get('core-in-1');
  const output = access.outputs.get('core-out-1');
  const received = [];
  input.onmidimessage = event => received.push([...event.data]);
  output.send([0x90, 60, 100]);
  assert.deepEqual(messages[1], {
    version: 1, type: 'send', portId: 'core-out-1', data: [0x90, 60, 100]
  });
  ref.fm1MidiBridge.receive({ version: 1, type: 'midi', portId: 'core-in-1', data: [0x90, 60, 100] });
  assert.deepEqual(received, [[0x90, 60, 100]]);
  midi.close();
  assert.equal(ref.fm1MidiBridge, undefined);
});

test('native bridge rejects permission denial and ignores malformed MIDI payloads', async () => {
  const { ref } = nativeWindow();
  const midi = createMidiAccess({ navigatorRef: {}, windowRef: ref });
  const pending = midi.requestAccess();
  const requestId = ref.webkit.messageHandlers.fm1Midi.postMessage && 1;
  ref.fm1MidiBridge.receive({ version: 1, type: 'accessDenied', requestId, reason: 'denied' });
  await assert.rejects(pending, { name: 'NotAllowedError' });

  const second = createMidiAccess({ navigatorRef: {}, windowRef: ref });
  const accessPromise = second.requestAccess();
  ref.fm1MidiBridge.receive({
    version: 1, type: 'accessGranted', requestId: 1,
    inputs: [{ id: 'in', name: 'Input' }], outputs: []
  });
  const access = await accessPromise;
  const seen = [];
  access.inputs.get('in').onmidimessage = event => seen.push([...event.data]);
  ref.fm1MidiBridge.receive({ version: 1, type: 'midi', portId: 'in', data: [0x90, 300, 1] });
  ref.fm1MidiBridge.receive({ version: 1, type: 'midi', portId: 'in', data: [0x90, 60, 1] });
  assert.deepEqual(seen, [[0x90, 60, 1]]);
});

test('native port changes emit statechange for disconnect and reconnect', async () => {
  const { ref } = nativeWindow();
  const midi = createMidiAccess({ navigatorRef: {}, windowRef: ref });
  const pending = midi.requestAccess();
  ref.fm1MidiBridge.receive({
    version: 1, type: 'accessGranted', requestId: 1,
    inputs: [{ id: 'in', name: 'Input' }], outputs: []
  });
  const access = await pending;
  const states = [];
  access.onstatechange = event => states.push([event.port.id, event.port.state]);
  ref.fm1MidiBridge.receive({ version: 1, type: 'portsChanged', inputs: [], outputs: [] });
  ref.fm1MidiBridge.receive({
    version: 1, type: 'portsChanged',
    inputs: [{ id: 'in', name: 'Input' }], outputs: []
  });
  assert.deepEqual(states, [['in', 'disconnected'], ['in', 'connected']]);
});

test('native access request times out when the host never responds', async () => {
  const { ref } = nativeWindow();
  const midi = createMidiAccess({ navigatorRef: {}, windowRef: ref, timeoutMs: 1 });
  await assert.rejects(midi.requestAccess(), { name: 'TimeoutError' });
});


test('selects the uniquely paired output when multiple MIDI outputs exist', () => {
  const inputs = [{ id: 'fm-in', groupId: 'fm-pair', state: 'connected' }];
  const unrelated = { id: 'synth-out', groupId: 'synth-pair', state: 'connected' };
  const fm1 = { id: 'fm-out', groupId: 'fm-pair', state: 'connected' };
  assert.equal(selectMidiOutput(inputs, [unrelated, fm1]), fm1);
});

test('does not guess between multiple unpaired MIDI outputs', () => {
  const inputs = [{ id: 'input', groupId: '', state: 'connected' }];
  const outputs = [
    { id: 'out-a', groupId: '', state: 'connected' },
    { id: 'out-b', groupId: '', state: 'connected' }
  ];
  assert.equal(selectMidiOutput(inputs, outputs), null);
});

test('uses a lone MIDI output as an unambiguous fallback', () => {
  const output = { id: 'only-out', groupId: '', state: 'connected' };
  assert.equal(selectMidiOutput([], [output]), output);
});
