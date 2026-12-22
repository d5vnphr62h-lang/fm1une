import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
  assert.match(handler, /if\(channel!==MIDI_CHANNEL\)return/);
  assert.match(handler, /if\(kind===0xB0\)/);
  assert.match(handler, /el\.value=String\(value\);syncControls\(\)/);
  assert.doesNotMatch(handler, /sendCc\(/,
    'inbound CC handling must not echo the same update through sendCc');

  assert.match(handler, /midiInputIdentity\(event\.target\)/,
    'each incoming note must be attributed to its physical input port');
  assert.match(handler, /'midi:'\+sourcePortId\+':'\+channel\+':'\+data1/,
    'same-channel/same-note events from different ports must have distinct ownership keys');
  assert.match(app, /function releaseNotesFromSource\(sourcePortId\)/,
    'disconnect cleanup must release only notes owned by the removed input');
  assert.match(app, /releaseNotesFromSource\(midiInputIdentity\(i\)\)/,
    'MIDI refresh must clean up disconnected source ownership');
});
