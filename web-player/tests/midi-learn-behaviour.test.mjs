import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));

function setup(inputs) {
  const elements = {};
  const ctx = vm.createContext({
    MIDI_LEARN_COUNT: 4, midiLearnState: null, midiLearnProfiles: {}, midiInputs: inputs,
    $: id => (elements[id] ??= { textContent: '' }),
    saveMidiLearnProfiles: () => true,
  });
  vm.runInContext(slice('function midiInputKey', 'function applyLearnedMidiControl'), ctx);
  return { ctx, elements };
}

test('channel mode messages are never learned as a knob', () => {
  const input = { name: 'FM-1' };
  const { ctx } = setup([input]);
  ctx.startMidiLearn();
  for (let cc = 120; cc <= 127; cc++) ctx.captureMidiLearn({ target: input }, 0, cc, 0);
  assert.equal(ctx.midiLearnState.controls.length, 0);
});

test('four ordinary controllers are learned in order', () => {
  const input = { name: 'FM-1' };
  const { ctx } = setup([input]);
  ctx.startMidiLearn();
  for (const cc of [20, 21, 22, 23]) ctx.captureMidiLearn({ target: input }, 0, cc, 64);
  assert.equal(ctx.midiLearnState, null);
  assert.deepEqual([...ctx.midiLearnProfiles['name:FM-1'].controls].map(c => c.cc), [20, 21, 22, 23]);
});

test('the button label follows the same input that learning uses', () => {
  const other = { name: 'Other keyboard' }, fm1 = { name: 'FM-1' };
  const { ctx } = setup([other, fm1]);
  assert.equal(ctx.preferredMidiInput(), fm1);
});
