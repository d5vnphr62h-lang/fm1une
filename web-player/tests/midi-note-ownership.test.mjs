import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { midiNoteId, releaseMidiNotes, refreshMidiInputs, routeMidiMessage } from '../midi-note-ownership.js';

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

  // Reconnect the same physical input identity and verify its handler is restored.
  keyboardA.state = 'connected';
  result = refreshMidiInputs({
    access: fakeAccess(keyboardA, keyboardB),
    previousIds: result.inputIds,
    previousInputs: result.inputs,
    onMessage: (event, portId) => received.push({ event, portId }),
    onDisconnect: portId => disconnected.push(portId)
  });

  assert.deepEqual([...result.inputIds].sort(), ['keyboard-a', 'keyboard-b']);
  assert.equal(typeof keyboardA.onmidimessage, 'function');
  const reconnectedNoteOn = { data: [0x90, 62, 100] };
  keyboardA.onmidimessage(reconnectedNoteOn);
  assert.deepEqual(received.at(-1), { event: reconnectedNoteOn, portId: 'keyboard-a' });
  assert.deepEqual(disconnected, ['keyboard-a']);
});

test('production MIDI router isolates Note On, Note Off and channel-mode CC by input port', () => {
  const held = new Map();
  const released = [];
  const controls = [];
  const dispatch = (portId, data) => routeMidiMessage({
    event: { data }, portId, channel: 0,
    onNoteOn: (id, note, ownerPort, channel) => held.set(id, {
      source: 'midi', note, portId: ownerPort, channel
    }),
    onNoteOff: id => { if (held.delete(id)) released.push(id); },
    onAllSoundOff: (ownerPort, channel) => {
      released.push(...releaseMidiNotes(held, ownerPort, channel));
      controls.push({ ownerPort, channel, command: 'all-sound-off' });
    },
    onAllNotesOff: (ownerPort, channel) => {
      released.push(...releaseMidiNotes(held, ownerPort, channel));
      controls.push({ ownerPort, channel, command: 'all-notes-off' });
    },
    onControlChange: (cc, value, ownerPort, channel) => controls.push({ cc, value, ownerPort, channel })
  });

  dispatch('keyboard-a', [0x90, 60, 100]);
  dispatch('keyboard-b', [0x90, 60, 100]);
  assert.equal(held.size, 2);

  dispatch('keyboard-a', [0x80, 60, 0]);
  assert.equal(held.has(midiNoteId('keyboard-a', 0, 60)), false);
  assert.equal(held.has(midiNoteId('keyboard-b', 0, 60)), true);

  dispatch('keyboard-a', [0x90, 64, 100]);
  dispatch('keyboard-b', [0x90, 67, 100]);
  dispatch('keyboard-a', [0xB0, 120, 0]);
  assert.equal(held.has(midiNoteId('keyboard-a', 0, 64)), false);
  assert.equal(held.has(midiNoteId('keyboard-b', 0, 60)), true);
  assert.equal(held.has(midiNoteId('keyboard-b', 0, 67)), true);

  dispatch('keyboard-b', [0xB0, 123, 0]);
  assert.equal(held.size, 0);
  assert.deepEqual(controls.map(x => x.command), ['all-sound-off', 'all-notes-off']);
  assert.equal(dispatch('keyboard-a', [0x91, 60, 100]), false);
});

test('app delegates MIDI input reconciliation to the lifecycle helper', () => {
  assert.match(app, /refreshMidiInputs\(\{/);
  assert.match(app, /onMessage:\(event,portId\)=>onMidiMessage\(event,portId\)/);
  assert.match(app, /onDisconnect:portId=>releaseMidiNotes\(portId\)/);
  assert.match(app, /routeMidiMessage\(\{/);
  assert.match(app, /onAllSoundOff:\(ownerPort,channel\)=>releaseMidiNotes\(ownerPort,channel\)/);
  assert.match(app, /onAllNotesOff:\(ownerPort,channel\)=>releaseMidiNotes\(ownerPort,channel\)/);
});


test('production MIDI router accepts Note On, Note Off and CC on MIDI channel 10', () => {
  const held = new Map();
  const controls = [];
  const dispatch = data => routeMidiMessage({
    event: { data }, portId: 'arturia-minilab', channel: null,
    onNoteOn: (id, note, ownerPort, channel) => held.set(id, {
      source: 'midi', note, portId: ownerPort, channel
    }),
    onNoteOff: id => held.delete(id),
    onAllSoundOff: (ownerPort, channel) => {
      releaseMidiNotes(held, ownerPort, channel);
      controls.push({ command: 'all-sound-off', channel });
    },
    onAllNotesOff: (ownerPort, channel) => {
      releaseMidiNotes(held, ownerPort, channel);
      controls.push({ command: 'all-notes-off', channel });
    },
    onControlChange: (cc, value, ownerPort, channel) => controls.push({ cc, value, ownerPort, channel })
  });

  // Arturia pad 1 / pad 2 evidence: Note On/Off on channel 10, notes 36 and 37.
  assert.equal(dispatch([0x99, 36, 18]), true);
  assert.equal(dispatch([0x89, 36, 0]), true);
  assert.equal(dispatch([0x99, 37, 13]), true);
  assert.equal(dispatch([0x89, 37, 0]), true);
  assert.equal(held.size, 0);

  // Channel-mode messages on channel 10 must also be routed.
  assert.equal(dispatch([0xB9, 120, 0]), true);
  assert.equal(dispatch([0xB9, 123, 0]), true);
  assert.deepEqual(controls.map(x => x.command), ['all-sound-off', 'all-notes-off']);
  assert.deepEqual(controls.map(x => x.channel), [9, 9]);
});

test('router safely accepts ordinary CC when no parameter callback is provided', () => {
  assert.equal(routeMidiMessage({
    event: { data: [0xB9, 7, 100] },
    portId: 'arturia-minilab',
    channel: null
  }), true);
});
