import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const slice = (from, to) => {
  const start = app.indexOf(from);
  const end = app.indexOf(to, start);
  assert.notEqual(start, -1, `missing source marker: ${from}`);
  assert.notEqual(end, -1, `missing source marker: ${to}`);
  return app.slice(start, end);
};

function setup(inputs = [], storage = new Map()) {
  const elements = {};
  const calls = { saved: 0, held: [], released: [], synced: 0 };
  const ctx = vm.createContext({
    MIDI_LEARN_COUNT: 4,
    MIDI_CHANNEL: 0,
    PAGE_KNOBS: { HOME: ['inputGain', 'outputLevel', 'retune', 'flex'], PITCH: ['retune', 'flex', 'humanize', 'vibrato'] },
    state: { page: 'HOME', inputGain: 10, outputLevel: 20, retune: 30, flex: 40 },
    midiLearnState: null,
    midiLearnProfiles: {},
    midiInputs: inputs,
    localStorage: {
      getItem: key => storage.has(key) ? storage.get(key) : null,
      setItem: (key, value) => { calls.saved++; storage.set(key, value); }
    },
    $: id => (elements[id] ??= { textContent: '', value: '0', classList: { toggle() {} } }),
    syncControls: () => { calls.synced++; },
    holdNote: (...args) => calls.held.push(args),
    releaseNote: (...args) => calls.released.push(args),
    captureMidiLearn: null,
    applyLearnedMidiControl: null
  });
  vm.runInContext(slice('function loadMidiLearnProfiles', 'function midiInputKey'), ctx);
  ctx.midiLearnProfiles = ctx.loadMidiLearnProfiles();
  vm.runInContext(slice('function midiInputKey', 'function applyLearnedMidiControl'), ctx);
  vm.runInContext(slice('function applyLearnedMidiControl', 'function refreshMidi'), ctx);
  vm.runInContext(slice('function refreshMidi', 'function onMidiMessage'), ctx);
  vm.runInContext(slice('function onMidiMessage', 'function bindKnobs'), ctx);
  return { ctx, elements, calls };
}

test('CC120–127 channel-mode messages are excluded from encoder learning', () => {
  const input = { name: 'FM-1' };
  const { ctx } = setup([input]);
  ctx.startMidiLearn();
  for (let cc = 120; cc <= 127; cc++) {
    assert.equal(ctx.captureMidiLearn({ target: input }, 0, cc, 0), false);
  }
  assert.equal(ctx.midiLearnState.controls.length, 0);
});

test('four distinct ordinary CCs are learned in physical order and saved once', () => {
  const input = { name: 'FM-1' };
  const storage = new Map();
  const { ctx, calls } = setup([input], storage);
  ctx.startMidiLearn();
  for (const cc of [20, 21, 22, 23]) {
    assert.equal(ctx.captureMidiLearn({ target: input }, 0, cc, 64), true);
  }
  assert.equal(ctx.midiLearnState, null);
  assert.deepEqual(Array.from(ctx.midiLearnProfiles['name:FM-1'].controls, x => x.cc), [20, 21, 22, 23]);
  assert.equal(calls.saved, 1);
  const reloaded = setup([input], storage).ctx;
  assert.deepEqual(Array.from(reloaded.midiLearnProfiles['name:FM-1'].controls, x => x.cc), [20, 21, 22, 23]);
});

test('repeated movement on the current CC updates its value without consuming another knob slot', () => {
  const input = { name: 'FM-1' };
  const { ctx } = setup([input]);
  ctx.startMidiLearn();
  ctx.captureMidiLearn({ target: input }, 0, 20, 10);
  ctx.captureMidiLearn({ target: input }, 0, 20, 99);
  assert.equal(ctx.midiLearnState.controls.length, 1);
  assert.equal(ctx.midiLearnState.controls[0].lastValue, 99);
  ctx.captureMidiLearn({ target: input }, 0, 21, 20);
  assert.equal(ctx.midiLearnState.controls.length, 2);
});

test('messages from a non-selected input cannot enter the active learn session', () => {
  const other = { name: 'Other keyboard' };
  const fm1 = { name: 'FM-1' };
  const { ctx } = setup([other, fm1]);
  ctx.startMidiLearn();
  assert.equal(ctx.midiLearnState.inputKey, 'name:FM-1');
  assert.equal(ctx.captureMidiLearn({ target: other }, 0, 20, 64), false);
  assert.equal(ctx.midiLearnState.controls.length, 0);
});

test('preferred input selection and learn session use the same FM-1 input', () => {
  const other = { name: 'Other keyboard' };
  const fm1 = { name: 'M-VAVE FM1 MIDI' };
  const { ctx } = setup([other, fm1]);
  assert.equal(ctx.preferredMidiInput(), fm1);
  ctx.startMidiLearn();
  assert.equal(ctx.midiLearnState.inputKey, 'name:M-VAVE FM1 MIDI');
});

test('learned CCs control the corresponding knob on the active page and channel', () => {
  const input = { name: 'FM-1' };
  const { ctx, elements, calls } = setup([input]);
  ctx.midiLearnProfiles['name:FM-1'] = {
    controls: [{ channel: 0, cc: 20 }, { channel: 0, cc: 21 }, { channel: 0, cc: 22 }, { channel: 0, cc: 23 }]
  };
  ctx.state.page = 'PITCH';
  assert.equal(ctx.applyLearnedMidiControl({ currentTarget: input }, 0, 21, 87), true);
  assert.equal(ctx.state.flex, 87);
  assert.equal(elements.flex.value, '87');
  assert.equal(calls.synced, 1);
  assert.equal(ctx.applyLearnedMidiControl({ currentTarget: input }, 1, 21, 10), false);
  assert.equal(ctx.applyLearnedMidiControl({ currentTarget: input }, 0, 99, 10), false);
});

test('MIDI note-on and note-off remain musical events and do not enter CC learning', () => {
  const input = { name: 'FM-1' };
  const { ctx, calls } = setup([input]);
  ctx.startMidiLearn();
  ctx.onMidiMessage({ target: input, currentTarget: input, data: [0x90, 60, 100] });
  ctx.onMidiMessage({ target: input, currentTarget: input, data: [0x80, 60, 0] });
  assert.equal(calls.held.length, 1);
  assert.deepEqual(Array.from(calls.held[0]), ['midi:name:FM-1:0:60', 60, 'midi:name:FM-1']);
  assert.equal(calls.released.length, 1);
  assert.deepEqual(Array.from(calls.released[0]), ['midi:name:FM-1:0:60']);
  assert.equal(ctx.midiLearnState.controls.length, 0);
});

test('non-zero MIDI channels remain outside the channel-1 learn/input contract', () => {
  const input = { name: 'FM-1' };
  const { ctx, calls } = setup([input]);
  ctx.startMidiLearn();
  ctx.onMidiMessage({ target: input, currentTarget: input, data: [0xB1, 20, 64] });
  assert.equal(ctx.midiLearnState.controls.length, 0);
  assert.equal(calls.held.length, 0);
});

test('channel-mode CCs in an older saved profile are ignored rather than applied to a knob', () => {
  const input = { name: 'FM-1' };
  const { ctx, calls } = setup([input]);
  ctx.midiLearnProfiles['name:FM-1'] = {
    controls: [{ channel: 0, cc: 123 }, { channel: 0, cc: 124 }, { channel: 0, cc: 125 }, { channel: 0, cc: 126 }]
  };
  ctx.onMidiMessage({ target: input, currentTarget: input, data: [0xB0, 123, 127] });
  assert.equal(ctx.state.inputGain, 10);
  assert.equal(calls.synced, 0);
});


test('two MIDI inputs holding the same note retain independent source ownership', () => {
  const first = { id: 'coremidi:source:1', name: 'FM-1' };
  const second = { id: 'coremidi:source:2', name: 'FM-1' };
  const { ctx, calls } = setup([first, second]);
  ctx.onMidiMessage({ target: first, currentTarget: first, data: [0x90, 60, 100] });
  ctx.onMidiMessage({ target: second, currentTarget: second, data: [0x90, 60, 100] });
  assert.equal(calls.held.length, 2);
  assert.notEqual(calls.held[0][0], calls.held[1][0]);
  ctx.onMidiMessage({ target: first, currentTarget: first, data: [0x80, 60, 0] });
  assert.deepEqual(Array.from(calls.released[0]), ['midi:id:coremidi:source:1:0:60']);
});

test('disconnecting one MIDI input releases only notes owned by that input', () => {
  const first = { id: 'coremidi:source:1', name: 'FM-1', onmidimessage: null };
  const second = { id: 'coremidi:source:2', name: 'FM-1', onmidimessage: null };
  const { ctx, calls } = setup([first, second]);
  ctx.heldNotes = new Map([
    ['midi:id:coremidi:source:1:0:60', { note: 60, source: 'midi:id:coremidi:source:1' }],
    ['midi:id:coremidi:source:2:0:60', { note: 60, source: 'midi:id:coremidi:source:2' }]
  ]);
  ctx.midiAccess = { inputs: new Map([['coremidi:source:2', second]]), outputs: new Map() };
  ctx.refreshMidi();
  assert.equal(calls.released.length, 1);
  assert.deepEqual(Array.from(calls.released[0]), ['midi:id:coremidi:source:1:0:60']);
  assert.equal(ctx.midiInputs.length, 1);
  assert.equal(ctx.midiInputs[0].id, 'coremidi:source:2');
});


test('persistent profile identity is independent of a reconnecting session port id', () => {
  const firstSession = { id: 'session-a:source-1', profileId: 'fm1-hardware-identity', name: 'FM-1' };
  const secondSession = { id: 'session-b:source-9', profileId: 'fm1-hardware-identity', name: 'FM-1' };
  const { ctx } = setup([firstSession]);
  ctx.midiLearnProfiles['profile:fm1-hardware-identity'] = {
    controls: [{ channel: 0, cc: 20 }, { channel: 0, cc: 21 }, { channel: 0, cc: 22 }, { channel: 0, cc: 23 }]
  };
  assert.equal(ctx.midiInputKey(firstSession), ctx.midiInputKey(secondSession));
  assert.notEqual(ctx.midiSourceKey(firstSession), ctx.midiSourceKey(secondSession));
  assert.equal(ctx.midiProfileFor(secondSession).controls[0].cc, 20);
});
