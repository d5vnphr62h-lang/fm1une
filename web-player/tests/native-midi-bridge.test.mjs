import test from 'node:test';
import assert from 'node:assert/strict';
import { createFm1NativeMidiAccess, isFm1NativeMidiBridge } from '../fm1-native-midi-bridge.mjs';

function fakeBridge() {
  let handler = null;
  let ports = { inputs: [{ id: 'usb-in', name: 'FM-1 IN' }], outputs: [{ id: 'usb-out', name: 'FM-1 OUT' }] };
  const sent = [];
  return {
    version: 1,
    sent,
    setEventHandler(fn) { handler = fn; },
    emit(event) { handler?.(event); },
    async requestPorts() { return ports; },
    sendMidi(packet) { sent.push(packet); },
    setPorts(next) { ports = next; }
  };
}

test('recognizes only the versioned native bridge contract', () => {
  assert.equal(isFm1NativeMidiBridge(fakeBridge()), true);
  assert.equal(isFm1NativeMidiBridge({ version: 2 }), false);
  assert.equal(isFm1NativeMidiBridge(null), false);
});

test('exposes native ports through a Web MIDI-compatible facade', async () => {
  const bridge = fakeBridge();
  const access = await createFm1NativeMidiAccess(bridge);
  assert.equal(access.inputs.size, 1);
  assert.equal(access.outputs.size, 1);
  assert.equal(access.inputs.get('usb-in').name, 'FM-1 IN');
  let received = null;
  access.inputs.get('usb-in').onmidimessage = event => { received = [...event.data]; };
  bridge.emit({ type: 'midi', portId: 'usb-in', bytes: [0x90, 60, 100], timestampUs: 123000 });
  assert.deepEqual(received, [0x90, 60, 100]);
  access.outputs.get('usb-out').send([0x80, 60, 0]);
  assert.deepEqual(bridge.sent[0].bytes, [0x80, 60, 0]);
  assert.equal(bridge.sent[0].portId, 'usb-out');
  access.close();
  assert.equal(access.inputs.size, 0);
});

test('updates port lists and notifies the WebPlayer on native hotplug', async () => {
  const bridge = fakeBridge();
  const access = await createFm1NativeMidiAccess(bridge);
  let changes = 0;
  access.onstatechange = () => { changes++; };
  bridge.setPorts({ inputs: [{ id: 'ble-in', name: 'FM-1 BLE' }], outputs: [] });
  bridge.emit({ type: 'portsChanged' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(access.inputs.has('usb-in'), false);
  assert.equal(access.inputs.get('ble-in').name, 'FM-1 BLE');
  assert.equal(access.outputs.size, 0);
  assert.equal(changes, 1);
});

test('rejects malformed ports and MIDI packets', async () => {
  const bridge = fakeBridge();
  bridge.setPorts({ inputs: [{ id: '', name: 'bad' }], outputs: [{ id: 'usb-out', name: 'FM-1 OUT' }] });
  await assert.rejects(() => createFm1NativeMidiAccess(bridge), /invalid port descriptor/);
  bridge.setPorts({ inputs: [{ id: 'usb-in', name: 'FM-1' }], outputs: [{ id: 'usb-out', name: 'FM-1 OUT' }] });
  const access = await createFm1NativeMidiAccess(bridge);
  let received = 0;
  access.inputs.get('usb-in').onmidimessage = () => { received++; };
  bridge.emit({ type: 'midi', portId: 'usb-in', bytes: [0x90, 60, 999] });
  assert.equal(received, 0);
  assert.throws(() => access.outputs.get('usb-out').send([0x90, 60, 999]), RangeError);
});
