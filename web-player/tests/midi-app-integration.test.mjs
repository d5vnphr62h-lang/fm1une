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
  assert.match(app, /midiRouter\?\.syncOutputs\(outputs\)/);
  assert.match(app, /selectedMidiOutputId\?outputs\.find\(port=>port\.id===selectedMidiOutputId\)/);
  assert.match(app, /selectMidiOutput\(midiInputs,outputs\)/);
  assert.match(app, /selectedMidiInputId\?allInputs\.filter\(port=>port\.id===selectedMidiInputId\):allInputs/);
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


test('audio output is honestly labelled OS-managed rather than a fake speaker selector', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /OUTPUT · OS ROUTE/);
  assert.match(html, /aria-label="Audio output is managed by iOS or the browser"/);
  assert.doesNotMatch(html, /<option value="speaker">|<option value="bluetooth">/);
  assert.match(app, /outputRoute:'system-managed'/);
  assert.doesNotMatch(app, /\$\('output-route'\)\.addEventListener/);
});


test('WebPlayer exposes independent MIDI input and output selection', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="midi-input-select"/);
  assert.match(html, /id="midi-output-select"/);
  assert.match(app, /selectedMidiInputId=e\.target\.value;refreshMidi\(\)/);
  assert.match(app, /selectedMidiOutputId=e\.target\.value;refreshMidi\(\)/);
});
