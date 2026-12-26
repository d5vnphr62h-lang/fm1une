import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatAudioBusSnapshot, inspectWorkletResponse, validatePresetBank } from '../fm1-diag-console.js';

const makePreset = (slot_id) => ({
  slot_id,
  name: 'Diagnostic preset',
  read_only: true,
  profile_scope: 'shared_c11',
  params: {
    'input.gain': 1,
    'input.gate.threshold_db': -50,
    'pitch.enabled': false,
    'pitch.retune_ms': 40,
    'pitch.flex': 0.5,
    'pitch.humanize': 0.3,
    'eq.hp_hz': 95,
    'dynamics.comp.ratio': 4,
    'deesser.amount': 0.3,
    'character.drive': 0.1,
    'fx.mix': 0.05,
    'output.gain': 0
  }
});

test('accepts a complete read-only X01-X08 bank', () => {
  const slots = ['X01','X02','X03','X04','X05','X06','X07','X08'];
  const result = validatePresetBank({ schema_version: '1.0.0', contract_version: 1, bank_id: 'X01-X08', presets: slots.map(makePreset) }, slots, 'X01-X08');
  assert.equal(result.valid, true);
  assert.equal(result.count, 8);
});

test('rejects duplicate, missing, mutable or malformed preset entries', () => {
  const slots = ['H01','H02'];
  const valid = { schema_version: '1.0.0', contract_version: 1, bank_id: 'H01-H06', presets: slots.map(makePreset) };
  assert.equal(validatePresetBank(valid, slots, 'H01-H06').valid, true);
  assert.equal(validatePresetBank(valid, slots, 'X01-X08').valid, false);
  assert.equal(validatePresetBank({ ...valid, presets: [makePreset('H01'), makePreset('H01')] }, slots, 'H01-H06').valid, false);
  const mutable = makePreset('H01'); mutable.read_only = false;
  assert.equal(validatePresetBank({ ...valid, presets: [mutable, makePreset('H02')] }, slots, 'H01-H06').valid, false);
  const broken = makePreset('H01'); delete broken.params['input.gain'];
  assert.equal(validatePresetBank({ ...valid, presets: [broken, makePreset('H02')] }, slots, 'H01-H06').valid, false);
});

test('accepts JavaScript worklet response and rejects HTML or wrong MIME', () => {
  const body = 'registerProcessor("fm1-media-processor", class extends AudioWorkletProcessor {});';
  assert.equal(inspectWorkletResponse({ ok: true, contentType: 'text/javascript', body }).valid, true);
  assert.equal(inspectWorkletResponse({ ok: true, contentType: 'text/html', body }).valid, false);
  assert.equal(inspectWorkletResponse({ ok: true, contentType: 'text/javascript', body: '<!doctype html>' }).valid, false);
  assert.equal(inspectWorkletResponse({ ok: false, contentType: 'text/javascript', body }).valid, false);
});

test('validates the imported X01-X08 and H01-H06 JSON assets', () => {
  const x = JSON.parse(readFileSync(new URL('../../schemas/fm1une-presets-extended-X01-X08.json', import.meta.url), 'utf8'));
  const h = JSON.parse(readFileSync(new URL('../../schemas/fm1une-presets-historical-H01-H06.json', import.meta.url), 'utf8'));
  const xSlots = ['X01','X02','X03','X04','X05','X06','X07','X08'];
  const hSlots = ['H01','H02','H03','H04','H05','H06'];
  assert.equal(validatePresetBank(x, xSlots, 'X01-X08').valid, true);
  assert.equal(validatePresetBank(h, hSlots, 'H01-H06').valid, true);
});


test('formats separate post-dynamics, processed-output and speaker-monitor RMS buses', () => {
  const line = formatAudioBusSnapshot({
    running: true,
    audioContextState: 'running',
    workletConnected: true,
    sampleRate: 48000,
    monitorEnabled: true,
    outputLevel: 96,
    rms: 0.12,
    recordRms: 0.08,
    monitorRms: 0.08,
    peak: 0.7,
    pitch: { f0Hz: 220, confidence: 0.91, correctionRatio: 0.9439 },
    meterEventCount: 14,
    lastMeterAgeMs: 8,
    inputTrackSettings: { sampleRate: 48000, channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    destinationMaxChannels: 2,
    outputRoute: 'ios-system-managed'
  });
  assert.match(line, /running=true ctx=running sr=48000 worklet=true/);
  assert.match(line, /postDynamicsInputRms=0\.12000/);
  assert.match(line, /processedOutputRms=0\.08000/);
  assert.match(line, /audioWorkletOutputRms=0\.08000/);
  assert.doesNotMatch(line, /speakerMonitorRms/);
  assert.match(line, /monitor=on outputLevel=96\/127/);
  assert.match(line, /pitchHz=220\.00000 confidence=0\.91000 correctionRatio=0\.94390/);
  assert.match(line, /meterEvents=14 lastMeterAge=8ms/);
  assert.match(line, /echoCancel=false noiseSuppress=false autoGain=false/);
});

test('formats missing audio bus measurements without inventing values', () => {
  const line = formatAudioBusSnapshot({});
  assert.match(line, /postDynamicsInputRms=n\/a processedOutputRms=n\/a audioWorkletOutputRms=n\/a/);
  assert.match(line, /monitor=off outputLevel=n\/a/);
});
