import test from 'node:test';
import assert from 'node:assert/strict';
import { createMidiRouter } from '../midi-router.js';

function setup() {
  const events = [];
  const lost = [];
  let time = 100;
  const router = createMidiRouter({
    onEvent: event => events.push(event),
    onPortLost: id => lost.push(id),
    now: () => time
  });
  const a = { id: 'input-a', name: 'FM-1 A', groupId: 'pair-a', state: 'connected' };
  const b = { id: 'input-b', name: 'FM-1 B', groupId: 'pair-b', state: 'connected' };
  router.syncInputs([a, b]);
  return { router, events, lost, a, b, setTime: value => { time = value; } };
}

function send(port, data, timeStamp = 0) {
  port.onmidimessage({ target: port, currentTarget: port, data, timeStamp });
}

test('note ownership is isolated by source port and channel', () => {
  const { router, events, a, b } = setup();
  send(a, [0x90, 60, 100]);
  send(b, [0x90, 60, 90]);
  assert.equal(router.heldNoteCount, 2);
  send(a, [0x80, 60, 0]);
  assert.equal(router.heldNoteCount, 1);
  assert.deepEqual(events.map(event => [event.type, event.sourcePortId, event.note]), [
    ['noteon', 'input-a', 60], ['noteon', 'input-b', 60], ['noteoff', 'input-a', 60]
  ]);
});

test('repeated Note On retriggers while retaining one ownership key', () => {
  const { router, events, a } = setup();
  send(a, [0x90, 64, 80]);
  send(a, [0x90, 64, 100]);
  assert.equal(router.heldNoteCount, 1);
  assert.equal(events.filter(event => event.type === 'noteon').length, 2);
  send(a, [0x90, 64, 0]);
  assert.equal(router.heldNoteCount, 0);
});

test('disconnect synthesizes Note Off for only the disconnected source', () => {
  const { router, events, lost, a, b } = setup();
  send(a, [0x90, 60, 100]);
  send(b, [0x90, 62, 100]);
  router.syncInputs([b]);
  assert.equal(router.heldNoteCount, 1);
  assert.deepEqual(lost, ['input-a']);
  assert.equal(events.at(-1).type, 'noteoff');
  assert.equal(events.at(-1).synthetic, true);
  assert.equal(events.at(-1).sourcePortId, 'input-a');
});

test('channel-mode CC messages never reach parameter routing; All Notes Off releases source notes', () => {
  const { router, events, lost, a } = setup();
  send(a, [0x90, 65, 100]);
  for (let cc = 120; cc <= 127; cc++) send(a, [0xB0, cc, 0]);
  assert.equal(events.filter(event => event.type === 'cc').length, 0);
  assert.equal(router.heldNoteCount, 0);
  assert.deepEqual(lost, []);
});

test('ordinary CC is normalized with source identity', () => {
  const { events, a } = setup();
  send(a, [0xB0, 22, 75]);
  assert.deepEqual(events[0], {
    status: 0xB0, kind: 0xB0, channel: 0, data1: 22, data2: 75,
    bytes: [0xB0, 22, 75], sourcePortId: 'input-a', sourceGroupId: 'pair-a',
    target: a, timeStamp: 100, type: 'cc', cc: 22, value: 75
  });
});

test('echo suppression is scoped to the paired input group and exact bytes', () => {
  const { router, events, a, b, setTime } = setup();
  const output = { id: 'output-a', groupId: 'pair-a', state: 'connected', send() {} };
  router.syncOutputs([output]);
  router.send(output, [0xB0, 22, 80]);
  send(a, [0xB0, 22, 80]);
  send(b, [0xB0, 22, 80]);
  assert.equal(events.length, 1);
  assert.equal(events[0].sourcePortId, 'input-b');
  setTime(1000);
  send(a, [0xB0, 22, 80]);
  assert.equal(events.length, 2);
});

test('failed output send removes its echo token and propagates the error', () => {
  const { router, events, a } = setup();
  const output = { id: 'output-a', groupId: 'pair-a', state: 'connected', send() { throw new Error('write failed'); } };
  assert.throws(() => router.send(output, [0xB0, 22, 80]), /write failed/);
  send(a, [0xB0, 22, 80]);
  assert.equal(events.length, 1);
});

test('dispose detaches inputs and releases all owned notes', () => {
  const { router, events, a } = setup();
  send(a, [0x90, 67, 100]);
  router.dispose();
  assert.equal(router.heldNoteCount, 0);
  assert.equal(a.onmidimessage, null);
  assert.equal(events.at(-1).type, 'noteoff');
});

test('All Notes Off is scoped to the originating MIDI channel', () => {
  const { router, events, a } = setup();
  send(a, [0x90, 60, 100]);
  send(a, [0x91, 62, 100]);
  send(a, [0xB0, 123, 0]);
  assert.equal(router.heldNoteCount, 1);
  assert.deepEqual(events.filter(event => event.type === 'noteoff').map(event => event.channel), [0]);
});

test('releaseAll clears every source-owned note without reporting a disconnect', () => {
  const { router, events, lost, a, b } = setup();
  send(a, [0x90, 60, 100]);
  send(b, [0x90, 61, 100]);
  router.releaseAll();
  assert.equal(router.heldNoteCount, 0);
  assert.deepEqual(events.filter(event => event.type === 'noteoff').map(event => event.sourcePortId), ['input-a', 'input-b']);
  assert.deepEqual(lost, []);
});

test('replacing a port object with the same ID detaches the stale handler and releases its notes', () => {
  const { router, events } = setup();
  const oldPort = { id: 'input-a', name: 'FM-1 A', groupId: 'pair-a', state: 'connected' };
  router.syncInputs([oldPort]);
  send(oldPort, [0x90, 60, 100]);
  assert.equal(router.heldNoteCount, 1);

  const replacement = { id: 'input-a', name: 'FM-1 A', groupId: 'pair-a', state: 'connected' };
  router.syncInputs([replacement]);
  assert.equal(oldPort.onmidimessage, null);
  assert.equal(typeof replacement.onmidimessage, 'function');
  assert.equal(router.heldNoteCount, 0);
  assert.equal(events.at(-1).type, 'noteoff');
  assert.equal(events.at(-1).synthetic, true);

  const count = events.length;
  oldPort.onmidimessage?.({ target: oldPort, currentTarget: oldPort, data: [0x90, 62, 100] });
  assert.equal(events.length, count, 'stale endpoint must not deliver after replacement');
  send(replacement, [0x90, 64, 100]);
  assert.equal(router.heldNoteCount, 1);
});


test('asynchronous native output failure removes the pending echo token', async () => {
  const { router, events, a } = setup();
  const output = {
    id: 'output-a',
    groupId: 'pair-a',
    state: 'connected',
    send: async () => { throw new Error('native write rejected'); }
  };
  await assert.rejects(router.send(output, [0xB0, 22, 80]), /native write rejected/);
  send(a, [0xB0, 22, 80]);
  assert.equal(events.length, 1, 'failed native send must not suppress a later real input');
});


test('out-of-order async send rejection rolls back only its own echo token', async () => {
  const { router, events, a, setTime } = setup();
  let rejectFirst;
  let resolveSecond;
  let sends = 0;
  const output = {
    id: 'output-a',
    groupId: 'pair-a',
    state: 'connected',
    send() {
      sends += 1;
      if (sends === 1) return new Promise((resolve, reject) => { rejectFirst = reject; });
      return new Promise(resolve => { resolveSecond = resolve; });
    }
  };
  const first = router.send(output, [0xB0, 22, 80]);
  setTime(200);
  const second = router.send(output, [0xB0, 22, 80]);
  resolveSecond();
  await second;
  setTime(250);
  rejectFirst(new Error('first send failed'));
  await assert.rejects(first, /first send failed/);
  send(a, [0xB0, 22, 80]);
  assert.equal(events.length, 0, 'successful second send token must remain to suppress one paired echo');
});
