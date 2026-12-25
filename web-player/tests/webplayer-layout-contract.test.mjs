import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const router = readFileSync(new URL('../midi-router.js', import.meta.url), 'utf8');
const bridge = readFileSync(new URL('../midi-bridge.js', import.meta.url), 'utf8');

test('webplayer keeps all source, routing and status controls in the chassis', () => {
  for (const id of [
    'source-mode', 'mic-device', 'audio-file', 'root', 'scale',
    'midi-connect', 'bypass-button', 'monitor-button', 'feedback-button',
    'output-route', 'audio-status', 'midi-status'
  ]) assert.match(html, new RegExp('id="' + id + '"'));
});

test('webplayer retains a fixed landscape FM-1 stage and two-row utility strip', () => {
  assert.match(css, /#stage\s*\{[^}]*width:1200px[^}]*height:675px/s);
  assert.match(css, /grid-template-rows:repeat\(2,minmax\(17px,1fr\)\)/);
  assert.match(css, /\.media-strip > #output-route\{grid-column:6 \/ 8;grid-row:2/);
  assert.match(css, /\.keybed-well\{height:208px;flex:0 0 208px\}/);
});

test('the 27-key musical input remains 16 white plus 11 black keys', () => {
  const white = app.match(/const WHITE = \[([^\]]+)\]/);
  const black = app.match(/const BLACK = \[(.*)\];/);
  assert.ok(white, 'white-key note map is present');
  assert.ok(black, 'black-key note map is present');
  assert.equal(white[1].split(',').length, 16);
  assert.equal((black[1].match(/\[\d+/g) || []).length, 11);
  assert.match(app, /WHITE\.forEach/);
  assert.match(app, /BLACK\.forEach/);
  assert.match(app, /function bindKey\(/);
  assert.match(app, /BLACK\.forEach\(\(\[note,pos\]\)=>\{/);
  assert.match(app, /b\.setAttribute\('aria-label','Note '\+note\)/);
  assert.doesNotMatch(app, /b\.innerHTML=.*label/);
});


test('page selection exposes its context and selected state to assistive technology', () => {
  assert.match(html, /id="page-title"/);
  assert.match(html, /id="page-hint"/);
  assert.match(app, /const pageCopy=\{/);
  assert.match(app, /setAttribute\('aria-pressed',String\(active\)\)/);
  assert.match(css, /\.page-header\{/);
  assert.match(css, /#page-hint\{/);
});


test('source strip displays only the active microphone or file selector', () => {
  assert.match(html, /class="media-strip" data-source-mode="mic"/);
  assert.match(app, /dataset\.sourceMode=state\.sourceMode/);
  assert.match(css, /\.media-strip\[data-source-mode="mic"\]\s*>\s*\.media-field:nth-child\(4\),\s*\.media-strip\[data-source-mode="file"\]\s*>\s*\.media-field:nth-child\(3\)\s*\{\s*display:\s*none\s*\}/);
  assert.match(css, /data-source-mode\] > #output-route\{grid-column:6;grid-row:2\}/);
});


test('MIDI input uses the native/Web MIDI adapter and source-aware router with persisted Auto Learn', () => {
  assert.match(app, /createMidiAccess/);
  assert.match(app, /createMidiRouter/);
  assert.match(app, /message\.type==='noteon'/);
  assert.match(router, /sourcePortId \+ ':' \+ channel \+ ':' \+ data1/);
  assert.match(router, /releaseSource\(id, true\)/);
  assert.match(bridge, /messageHandlers\?\.fm1Midi/);
  assert.match(app, /if\(channel!==MIDI_CHANNEL\)return/);
  assert.match(app, /const MIDI_LEARN_COUNT=4/);
  assert.match(app, /function startMidiLearn\(/);
  assert.match(app, /function captureMidiLearn\(/);
  assert.match(app, /function applyLearnedMidiControl\(/);
  assert.match(app, /fm1une-midi-learn-v1/);
  assert.match(app, /RELEARN KNOBS/);
});
