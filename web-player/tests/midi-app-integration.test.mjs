import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

test('WebPlayer initializes the native/Web MIDI adapter and source-aware router', () => {
  assert.match(app, /import \{ createMidiAccess, selectMidiOutput \} from '\.\/midi-bridge\.js'/);
  assert.match(app, /import \{ createMidiRouter \} from '\.\/midi-router\.js'/);
  assert.match(app, /midiBridge=createMidiAccess\(\{navigatorRef:navigator,windowRef:window\}\)/);
  assert.match(app, /midiRouter=createMidiRouter\(\{onEvent:onMidiMessage/);
});

test('WebPlayer uses the bridge for access and reconciles ports through the router', () => {
  assert.match(app, /midiAccess=await midiBridge\.requestAccess\(\)/);
  assert.match(app, /midiRouter\?\.syncInputs\(midiInputs\)/);
  assert.match(app, /midiRouter\?\.syncOutputs\(outputs\)/);\n  assert.match(app, /midiOutput=selectMidiOutput\(midiInputs,outputs\)/);
});

test('WebPlayer routes incoming notes by source port and channel', () => {
  assert.match(app, /'midi:'\+JSON\.stringify\(\[port,channel,data1\]\)/);
  assert.match(app, /type==='noteon'/);
  assert.match(app, /type==='noteoff'/);
  assert.match(app, /midiRouter\?\.releaseAll\(\)/);
});

test('outgoing MIDI uses router echo suppression', () => {
  assert.match(app, /midiRouter\?midiRouter\.send\(midiOutput,data\)/);
  assert.match(app, /sendMidiMessage\(\[0xB0\|MIDI_CHANNEL,CC\[id\],v\]\)/);
});
