import test from 'node:test';
import assert from 'node:assert/strict';
import { collectMidiPorts } from '../midi-port-collection.mjs';

const input = { id: 'input-1' };
const output = { id: 'output-1' };

test('collects native Map values', () => {
  assert.deepEqual(collectMidiPorts(new Map([['in', input], ['out', output]])), [input, output]);
});

test('collects map-like forEach values', () => {
  const mapLike = { forEach(callback) { callback(input, 'in', this); callback(output, 'out', this); } };
  assert.deepEqual(collectMidiPorts(mapLike), [input, output]);
});

test('collects a host iterator that lacks Symbol.iterator', () => {
  let index = 0;
  const values = {
    next() {
      if (index === 0) { index += 1; return { value: input, done: false }; }
      if (index === 1) { index += 1; return { value: output, done: false }; }
      return { done: true };
    }
  };
  assert.deepEqual(collectMidiPorts({ values: () => values }), [input, output]);
});

test('falls back to indexed collections and removes duplicate references', () => {
  assert.deepEqual(collectMidiPorts({ 0: input, 1: input, length: 2 }), [input]);
});

test('returns an empty list for absent collections and recovers from values() errors', () => {
  assert.deepEqual(collectMidiPorts(null), []);
  const broken = { values() { throw new Error('host bridge failure'); }, 0: input, length: 1 };
  assert.deepEqual(collectMidiPorts(broken), [input]);
});
