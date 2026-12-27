import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { midiNoteId, releaseMidiNotes, refreshMidiInputs } from '../midi-note-ownership.js';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function fakeInput(id, state = 'connected') {
  return { id, state, onmidimessage: null };
}
function fakeAccess(...inputs) {
  return { inputs: new Map(inputs.map(input => [input.id, input])), outputs: new Map() };
}

test('MIDI note identity is isolated by input port, channel and note', () => {
  assert.notEqual(midiNoteId('keyboard-a', 0, 60), midiNoteId('keyboard-b', 0, 60));
  assert.notEqual(midiNoteId('keyboard-a', 0, 60), midiNoteId('keyboard-a', 1, 60));
  assert.notEqual(midiNoteId('keyboard-a', 0, 60), midiNoteId('keyboard-a', 0, 61));
  assert.equal(midiNoteId('keyboard-a', 0, 60), midiNoteId('keyboard-a', 0, 60));
});

test('Note Off identity from one port cannot release another port note', () => {
  const held = new Map();
  const a = midiNoteId('keyboard-a', 0, 60);
  const b = midiNoteId('keyboard-b', 0, 60);
  held.set(a, { source: 'midi', portId: 'keyboard-a', channel: 0, note: 60 });
  held.set(b, { source: 'midi', portId: 'keyboard-b', channel: 0, note: 60 });
  held.delete(midiNoteId('keyboard-a', 0, 60));
  assert.equal(held.has(a), false);
  assert.equal(held.has(b), true);
});

test('disconnect releases every note owned by only the disconnected port', () => {
  const held = new Map([
    [midiNoteId('keyboard-a', 0, 60), { source: 'midi', portId: 'keyboard-a', channel: 0, note: 60 }],
    [midiNoteId('keyboard-a', 1, 64), { source: 'midi', portId: 'keyboard-a', channel: 1, note: 64 }],
    [midiNoteId('keyboard-b', 0, 60), { source: 'midi', portId: 'keyboard-b', channel: 0, note: 60 }],
    ['ui:17', { source: 'ui', note: 67 }]
  ]);
  const released = releaseMidiNotes(held, 'keyboard-a');
  assert.equal(released.length, 2);
  assert.equal(held.size, 2);
  assert.equal(held.has(midiNoteId('keyboard-b', 0, 60)), true);
  assert.equal(held.has('ui:17'), true);
});

test('CC120 and CC123 release only the addressed port and channel', () => {
  const held = new Map([
    [midiNoteId('keyboard-a', 0, 60), { source: 'midi', portId: 'keyboard-a', channel: 0, note: 60 }],
    [midiNoteId('keyboard-a', 0, 64), { source: 'midi', portId: 'keyboard-a', channel: 0, note: 64 }],
    [midiNoteId('keyboard-a', 1, 67), { source: 'midi', portId: 'keyboard-a', channel: 1, note: 67 }],
    [midiNoteId('keyboard-b', 0, 72), { source: 'midi', portId: 'keyboard-b', channel: 0, note: 72 }]
  ]);
  assert.equal(releaseMidiNotes(held, 'keyboard-a', 0).length, 2);
  assert.equal(held.has(midiNoteId('keyboard-a', 1, 67)), true);
  assert.equal(held.has(midiNoteId('keyboard-b', 0, 72)), true);
});

test('MIDIAccess input lifecycle binds events to ports and releases only disconnected owners', () => {
  const keyboardA = fakeInput('keyboard-a');
  const keyboardB = fakeInput('keyboard-b');
  const received = [];
  const disconnected = [];
  let result = refreshMidiInputs({
    access: fakeAccess(keyboardA, keyboardB),
    previousIds: new Set(),
    previousInputs: [],
    onMessage: (event, portId) => received.push({ event, portId }),
    onDisconnect: portId => disconnected.push(portId)
  });

  assert.deepEqual([...result.inputIds].sort(), ['keyboard-a', 'keyboard-b']);
  assert.equal(typeof keyboardA.onmidimessage, 'function');
  const noteOn = { data: [0x90, 60, 100] };
  keyboardA.onmidimessage(noteOn);
  assert.deepEqual(received, [{ event: noteOn, portId: 'keyboard-a' }]);

  keyboardA.state = 'disconnected';
  result = refreshMidiInputs({
    access: fakeAccess(keyboardA, keyboardB),
    previousIds: result.inputIds,
    previousInputs: result.inputs,
    onMessage: (event, portId) => received.push({ event, portId }),
    onDisconnect: portId => disconnected.push(portId)
  });

  assert.deepEqual(disconnected, ['keyboard-a']);
  assert.equal(keyboardA.onmidimessage, null);
  assert.equal(typeof keyboardB.onmidimessage, 'function');
  assert.deepEqual([...result.inputIds], ['keyboard-b']);
  const noteOff = { data: [0x80, 60, 0] };
  keyboardB.onmidimessage(noteOff);
  assert.equal(received.at(-1).portId, 'keyboard-b');
});

test('app delegates MIDI input reconciliation to the lifecycle helper', () => {
  assert.match(app, /refreshMidiInputs\(\{/);
  assert.match(app, /onMessage:\(event,portId\)=>onMidiMessage\(event,portId\)/);
  assert.match(app, /onDisconnect:portId=>releaseMidiNotes\(portId\)/);
  assert.match(app, /if\(data1===120\|\|data1===123\)\{releaseMidiNotes\(portId,channel\);return;\}/);
});
