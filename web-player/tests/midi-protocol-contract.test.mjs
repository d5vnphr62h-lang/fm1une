import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMidiMessageHandler, releaseMidiNotesFromSource } from '../midi-note-ownership.js';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const protocol = readFileSync(new URL('../../docs/MIDI_PROTOCOL.md', import.meta.url), 'utf8');

function arrayBody(name) {
  const match = app.match(new RegExp('const ' + name + ' = \\[(.*?)\\];', 's'));
  assert.ok(match, name + ' declaration missing');
  return match[1];
}

function noteValues(name) {
  const body = arrayBody(name);
  if (name === 'BLACK') {
    return body.split('],[').map((tuple) => {
      const match = tuple.match(/^\[?(\d+),/);
      assert.ok(match, 'black-key tuple must begin with a MIDI note number');
      return Number(match[1]);
    });
  }
  return body.split(',').map((value) => Number(value.trim()));
}

function ccMap() {
  const match = app.match(/const CC = \{([^}]+)\};/);
  assert.ok(match, 'CC map declaration missing');
  return Object.fromEntries([...match[1].matchAll(/(\w+)\s*:\s*(\d+)/g)]
    .map(([, key, value]) => [key, Number(value)]));
}

test('the 27-key surface remains exclusively a musical keyboard', () => {
  const white = noteValues('WHITE');
  const black = noteValues('BLACK');
  assert.equal(white.length, 16, 'expected 16 white keys');
  assert.equal(black.length, 11, 'expected 11 black keys');
  assert.equal(new Set([...white, ...black]).size, 27, 'all 27 MIDI note numbers must be unique');

  assert.match(app, /midiOutput\.send\(\[0x90\|MIDI_CHANNEL,note,100\]\)/,
    'UI key-down must send Note On');
  assert.match(app, /midiOutput\.send\(\[0x80\|MIDI_CHANNEL,entry\.note,0\]\)/,
    'UI key-up must send matching Note Off');
  assert.match(app, /function bindKey\(button,baseNote\)/,
    'each key must be bound through the musical note handler');
});

test('the FM1UNE CC assignments remain stable and collision-free', () => {
  const expected = {
    root: 20, scale: 21, retune: 22, flex: 23, humanize: 24, vibrato: 25,
    inputGain: 27, outputLevel: 28, bypass: 29, eqHighpass: 30,
    eqLowMid: 31, eqPresence: 32, eqAir: 33, seqBpm: 34,
    seqSwing: 35, seqLength: 36, seqLoop: 37
  };
  const actual = ccMap();
  assert.deepEqual(actual, expected);
  assert.equal(new Set(Object.values(actual)).size, Object.keys(actual).length,
    'each parameter must have a unique CC number');

  assert.match(protocol, /\| 30 \| EQ high-pass \|/);
  assert.match(protocol, /\| 26 \| Unassigned \|/);
  assert.match(protocol, /CC30 is already assigned to FM1UNE EQ high-pass/);
  assert.match(protocol, /CC7 is not part of this FM1UNE project map/);
});

test('inbound MIDI updates state without calling the outbound CC sender', () => {
  const start = app.indexOf('function onMidiMessage(event){');
  const end = app.indexOf('function bindKnobs(){', start);
  assert.ok(start >= 0 && end > start, 'MIDI message handler boundaries missing');
  const handler = app.slice(start, end);
  assert.match(handler, /midiMessageHandler\(event\)/,
    'the live MIDI event handler must delegate to the tested protocol handler');
  assert.doesNotMatch(handler, /sendCc\(/,
    'inbound CC handling must not echo the same update through sendCc');
  assert.match(app, /releaseMidiNotesFromSource\(heldNotes,sourcePortId,releaseNote\)/,
    'disconnect cleanup must use the tested source-ownership release helper');
  assert.ok(app.includes('reconcileMidiInputs(midiInputs,nextInputs,{') && app.includes('releaseNotesFromSource,'),
    'MIDI refresh must reconcile input objects and release only the disconnected source');
});


test('same-note holds from separate MIDI ports remain independently owned', () => {
  const held = new Map();
  const released = [];
  const portA = { id: 'usb-a' };
  const portB = { id: 'ble-b' };
  const handler = createMidiMessageHandler({
    channel: 0,
    identifyInput: input => input.id,
    holdNote: (id, note, source, sourcePortId) => held.set(id, { note, source, sourcePortId }),
    releaseNote: id => { released.push(id); held.delete(id); },
    handleControlChange: () => {}
  });

  handler({ target: portA, data: [0x90, 60, 100] });
  handler({ target: portB, data: [0x90, 60, 100] });
  assert.equal(held.size, 2);
  assert.ok(held.has('midi:usb-a:0:60'));
  assert.ok(held.has('midi:ble-b:0:60'));

  handler({ target: portA, data: [0x80, 60, 0] });
  assert.equal(held.size, 1, 'Note Off from port A must not release port B');
  assert.ok(held.has('midi:ble-b:0:60'));

  const count = releaseMidiNotesFromSource(held, 'ble-b', id => {
    released.push(id);
    held.delete(id);
  });
  assert.equal(count, 1);
  assert.equal(held.size, 0);
  assert.deepEqual(released, ['midi:usb-a:0:60', 'midi:ble-b:0:60']);
});

test('MIDI handler filters channels and treats velocity-zero Note On as Note Off', () => {
  const held = new Map();
  const cc = [];
  const handler = createMidiMessageHandler({
    channel: 0,
    identifyInput: input => input.id,
    holdNote: (id, note, source, sourcePortId) => held.set(id, { note, source, sourcePortId }),
    releaseNote: id => held.delete(id),
    handleControlChange: (controller, value) => cc.push([controller, value])
  });
  const input = { id: 'usb-a' };

  handler({ target: input, data: [0x91, 62, 100] });
  assert.equal(held.size, 0, 'non-selected MIDI channels must be ignored');
  handler({ target: input, data: [0x90, 62, 100] });
  handler({ target: input, data: [0x90, 62, 0] });
  assert.equal(held.size, 0, 'velocity-zero Note On must release the matching note');
  handler({ target: input, data: [0xB0, 22, 75] });
  assert.deepEqual(cc, [[22, 75]]);
});
