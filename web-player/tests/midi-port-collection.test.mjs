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
  const values = { nextCalls: 0, next() { this.nextCalls += 1; return this.nextCalls === 1 ? { value: input, done: false } : { value: output, done: false }; } };
  // The iterator terminates explicitly after its two values.
  values.next = function () { this.nextCalls += 1; if (this.nextCalls === 1) return { value: input, done: false }; if (this.nextCalls === 2) return { value: output, done: false }; return { done: true }; };
  const mapLike = { values: () => values };
  assert.deepEqual(collectMidiPorts(mapLike), [input, output]);
});

test('falls back to indexed collections and removes duplicate references', () => {
  assert.deepEqual(collectMidiPorts({ 0: input, 1: input, length: 2 }), [input]);
});

test('returns an empty list for absent or unreadable collections', () => {
  assert.deepEqual(collectMidiPorts(null), []);
  const broken = { values() { throw new Error('host bridge failure'); }, 0: input, length: 1 };
  assert.deepEqual(collectMidiPorts(broken), [input]);
});
