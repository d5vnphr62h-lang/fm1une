import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseMidi1Message } from '../midi-core.mjs';

const fixture = JSON.parse(await readFile(new URL('./fixtures/midi-contract-v1.json', import.meta.url), 'utf8'));

test('shared FM1 MIDI v1 fixture vectors normalize consistently', () => {
  assert.equal(fixture.schema, 'fm1.midi.contract.v1');
  for (const item of fixture.cases) {
    assert.deepEqual(parseMidi1Message(item.wire), item.expect, item.id);
  }
});

test('rejects malformed status, data bytes, and incomplete channel messages', () => {
  assert.equal(parseMidi1Message([]), null);
  assert.equal(parseMidi1Message([0x40, 60, 100]), null);
  assert.equal(parseMidi1Message([0x90, 60]), null);
  assert.equal(parseMidi1Message([0x90, 60, 0x80]), null);
  assert.equal(parseMidi1Message([0xc0, 3, 4]), null);
  assert.equal(parseMidi1Message([0xf0, 0x7d, 1]), null);
  assert.equal(parseMidi1Message([0xf0, 0x7d, 0x80, 0xf7]), null);
});

test('system common and real-time messages remain outside channel voice mapping', () => {
  assert.deepEqual(parseMidi1Message([0xf2, 1, 2]), { type: 'system', status: 0xf2, data: [1, 2] });
  assert.deepEqual(parseMidi1Message([0xfa]), { type: 'realtime', status: 0xfa });
});
