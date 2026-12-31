import test from 'node:test';
import assert from 'node:assert/strict';
import { createMidiMessageHandler, releaseMidiNotesFromSource } from '../midi-note-ownership.js';
import { listMidiPorts, reconcileMidiInputs } from '../midi-port-lifecycle.js';

function setup() {
  const held = new Map();
  const released = [];
  const handler = createMidiMessageHandler({
    channel: 0,
    identifyInput: input => input.id,
    holdNote: (id, note, source, sourcePortId) => held.set(id, { note, source, sourcePortId }),
    releaseNote: id => { released.push(id); held.delete(id); },
    handleControlChange: () => {}
  });
  const releaseSource = sourcePortId => releaseMidiNotesFromSource(held, sourcePortId, id => {
    released.push(id);
    held.delete(id);
  });
  const reconcile = (previous, next) => reconcileMidiInputs(previous, next, {
    identifyInput: input => input.id,
    releaseNotesFromSource: releaseSource,
    onMessage: handler
  });
  return { held, released, handler, reconcile };
}

test('two live MIDI inputs own the same note independently through disconnect', () => {
  const { held, released, handler, reconcile } = setup();
  const usb = { id: 'usb-a', state: 'connected', onmidimessage: null };
  const ble = { id: 'ble-b', state: 'connected', onmidimessage: null };

  let inputs = reconcile([], [usb, ble]);
  assert.strictEqual(usb.onmidimessage, handler);
  assert.strictEqual(ble.onmidimessage, handler);
  usb.onmidimessage({ target: usb, data: [0x90, 60, 100] });
  ble.onmidimessage({ target: ble, data: [0x90, 60, 100] });
  assert.equal(held.size, 2);

  inputs = reconcile(inputs, [ble]);
  assert.strictEqual(usb.onmidimessage, null);
  assert.strictEqual(ble.onmidimessage, handler);
  assert.equal(held.size, 1);
  assert.ok(held.has('midi:ble-b:0:60'));
  assert.deepEqual(released, ['midi:usb-a:0:60']);

  ble.onmidimessage({ target: ble, data: [0x80, 60, 0] });
  assert.equal(held.size, 0);
});

test('replacing a port object with the same stable ID releases the old object ownership', () => {
  const { held, released, handler, reconcile } = setup();
  const oldPort = { id: 'ble-b', state: 'connected', onmidimessage: null };
  let inputs = reconcile([], [oldPort]);
  oldPort.onmidimessage({ target: oldPort, data: [0x90, 64, 90] });
  assert.ok(held.has('midi:ble-b:0:64'));

  const replacement = { id: 'ble-b', state: 'connected', onmidimessage: null };
  inputs = reconcile(inputs, [replacement]);
  assert.strictEqual(oldPort.onmidimessage, null);
  assert.strictEqual(replacement.onmidimessage, handler);
  assert.equal(held.size, 0);
  assert.deepEqual(released, ['midi:ble-b:0:64']);
});

test('empty callback contract is rejected instead of silently leaking held notes', () => {
  assert.throws(() => reconcileMidiInputs([], [], {}), /callbacks are required/);
});

test('Web MIDI map enumeration uses forEach when values() is non-iterable or throws', () => {
  const a = { id: 'usb-a' }, b = { id: 'ble-b' };
  const map = {
    forEach(callback) { callback(a, 'a', this); callback(b, 'b', this); },
    values() { throw new TypeError('polyfill values iterator failure'); }
  };
  assert.deepEqual(listMidiPorts(map), [a, b]);
});

test('Web MIDI map enumeration consumes next()-only iterators without Symbol.iterator', () => {
  const a = { id: 'usb-a' }, b = { id: 'ble-b' };
  const sequence = [a, b];
  let index = 0;
  const map = { values: () => ({ next: () => index < sequence.length ? { value: sequence[index++], done: false } : { done: true } }) };
  assert.deepEqual(listMidiPorts(map), [a, b]);
});

test('Web MIDI map enumeration bounds object fallback and deduplicates ports', () => {
  const a = { id: 'usb-a' }, b = { id: 'ble-b' };
  assert.deepEqual(listMidiPorts({ first: a, second: b, duplicate: a }, 2), [a, b]);
  assert.deepEqual(listMidiPorts(null), []);
});
