import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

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
});
