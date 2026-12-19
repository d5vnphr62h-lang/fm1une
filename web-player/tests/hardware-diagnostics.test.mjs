import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Fm1DiagnosticConsole,
  inspectHardwareCapabilities,
  summarizeMidiMessage,
  summarizeAudioDevices,
  buildAudioInputConstraints
} from '../fm1-diag-console.js';

test('reports browser transport APIs independently without implying device connectivity', () => {
  assert.deepEqual(inspectHardwareCapabilities({
    secureContext: true, midi: false, usb: true, bluetooth: false
  }), {
    secureContext: true,
    webMidiAvailable: false,
    webUsbAvailable: true,
    webBluetoothAvailable: false
  });
});

test('classifies MIDI note on, velocity-zero note off, CC and channel correctly', () => {
  assert.deepEqual(summarizeMidiMessage([0x90, 60, 100]), {
    type: 'note-on', status: 0x90, channel: 1, data1: 60, data2: 100
  });
  assert.deepEqual(summarizeMidiMessage([0x90, 60, 0]), {
    type: 'note-off', status: 0x90, channel: 1, data1: 60, data2: 0
  });
  assert.deepEqual(summarizeMidiMessage([0xB2, 74, 99]), {
    type: 'cc', status: 0xB2, channel: 3, data1: 74, data2: 99
  });
  assert.deepEqual(summarizeMidiMessage([0xE0, 0, 64]), {
    type: 'pitch-bend', status: 0xE0, channel: 1, data1: 0, data2: 64
  });
});

test('10-second monitor counts incoming events and retains only a bounded sample', async () => {
  const diagnostics = new Fm1DiagnosticConsole({
    container: {},
    controller: {
      getMidiSnapshot: () => ({
        supported: true, state: 'connected',
        inputs: [{ name: 'FM-1 MIDI IN' }], outputs: [{ name: 'FM-1 MIDI OUT' }]
      })
    }
  });

  assert.equal(diagnostics.startMidiMonitor(20), true);
  for (let index = 0; index < 15; index += 1) {
    diagnostics.observeMidiMessage({
      data: new Uint8Array([0xB0, 20 + index, index]),
      target: { name: 'FM-1 MIDI IN' }
    });
  }
  await new Promise((resolve) => setTimeout(resolve, 50));

  assert.equal(diagnostics.monitorActive, false);
  assert.equal(diagnostics.monitorTimer, null);
  assert.equal(diagnostics.monitorCounts.total, 15);
  assert.equal(diagnostics.monitorCounts.cc, 15);
  assert.equal(diagnostics.monitorSamples.length, 12);
  assert.ok(diagnostics.logs.some((line) => line.includes('15 events')));
});

test('monitor can be stopped manually and reports no-port or unsupported states safely', () => {
  const noPorts = new Fm1DiagnosticConsole({
    container: {},
    controller: { getMidiSnapshot: () => ({ supported: true, state: 'connected', inputs: [], outputs: [] }) }
  });
  assert.equal(noPorts.startMidiMonitor(), false);

  const unsupported = new Fm1DiagnosticConsole({
    container: {},
    controller: { getMidiSnapshot: () => ({ supported: false, state: 'unsupported', inputs: [], outputs: [] }) }
  });
  assert.equal(unsupported.startMidiMonitor(), false);

  const connected = new Fm1DiagnosticConsole({
    container: {},
    controller: { getMidiSnapshot: () => ({ supported: true, state: 'connected', inputs: [{ name: 'FM-1' }], outputs: [] }) }
  });
  assert.equal(connected.startMidiMonitor(10000), true);
  assert.equal(connected.stopMidiMonitor('manual'), true);
  assert.equal(connected.monitorActive, false);
  assert.equal(connected.monitorTimer, null);
  assert.ok(connected.logs.some((line) => line.includes('manual')));
});

test('lists audio inputs and outputs without exposing device identifiers', () => {
  assert.deepEqual(summarizeAudioDevices([
    { kind: 'audioinput', label: 'FM-1 USB Audio', deviceId: 'private-input-id' },
    { kind: 'audioinput', label: '', deviceId: 'private-default-id' },
    { kind: 'audiooutput', label: 'iPhone Speaker', deviceId: 'private-output-id' },
    { kind: 'videoinput', label: 'Camera' }
  ]), {
    inputs: ['FM-1 USB Audio', 'INPUT 2'],
    outputs: ['iPhone Speaker']
  });
});

test('selected FM-1 audio input is requested by exact device ID; default stays system-routed', () => {
  assert.deepEqual(buildAudioInputConstraints('fm1-usb-input'), {
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      deviceId: { exact: 'fm1-usb-input' }
    }
  });
  assert.deepEqual(buildAudioInputConstraints(null), {
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1
    }
  });
});
