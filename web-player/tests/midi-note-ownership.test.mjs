import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { midiNoteId, releaseMidiNotes } from '../midi-note-ownership.js';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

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

test('app binds MIDI messages to their port and handles disconnect plus channel-mode CCs', () => {
  assert.match(app, /onMidiMessage\(event,input\.id\)/);
  assert.match(app, /if\(!nextIds\.has\(previousId\)\)releaseMidiNotes\(previousId\)/);
  assert.match(app, /if\(data1===120\|\|data1===123\)\{releaseMidiNotes\(portId,channel\);return;\}/);
});
