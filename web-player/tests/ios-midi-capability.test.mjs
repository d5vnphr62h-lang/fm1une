import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const start = app.indexOf('function midiUnavailableMessage(nav){');
const end = app.indexOf('async function connectMidi(){', start);
assert.ok(start >= 0 && end > start, 'MIDI capability helper boundaries must exist');
const context = vm.createContext({});
vm.runInContext(app.slice(start, end), context);

test('supported Web MIDI is not reported as unavailable', () => {
  assert.equal(context.midiUnavailableMessage({ requestMIDIAccess() {} }), '');
});

test('iPhone and iPad without Web MIDI explain the native bridge requirement', () => {
  for (const userAgent of [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
    'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15'
  ]) {
    assert.match(context.midiUnavailableMessage({ userAgent }), /iOS BROWSER.*NATIVE MIDI BRIDGE REQUIRED/);
  }
});

test('iPadOS desktop-mode user agent is recognized by touch-capable MacIntel platform', () => {
  assert.match(context.midiUnavailableMessage({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 5 }), /iOS BROWSER.*NATIVE MIDI BRIDGE REQUIRED/);
});

test('other unsupported browsers get a generic capability message', () => {
  assert.match(context.midiUnavailableMessage({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux x86_64', maxTouchPoints: 0 }), /WEB MIDI UNAVAILABLE/);
});
