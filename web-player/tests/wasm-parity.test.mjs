import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const nativeVectorTool = fileURLToPath(new URL('../../build/print_fm1_wasm_vectors', import.meta.url));
const nativeVectors = JSON.parse(execFileSync(nativeVectorTool, { encoding: 'utf8' }));
const wasmBytes = readFileSync(new URL('../fm1-dsp.wasm', import.meta.url));
const wasmModule = new WebAssembly.Module(wasmBytes);
assert.deepEqual(WebAssembly.Module.imports(wasmModule), [],
  'shared DSP WASM should be self-contained with no host imports');
const instance = new WebAssembly.Instance(wasmModule, {});
instance.exports._initialize?.();

function exported(name) {
  return instance.exports[name] ?? instance.exports['_' + name];
}

const quantize = exported('fm1_wasm_quantize_midi');
const guardReset = exported('fm1_wasm_pitch_guard_reset');
const guardUpdate = exported('fm1_wasm_pitch_guard_update');
const resetPitch = exported('fm1_wasm_pitch_ratio_reset');
const pitchRatio = exported('fm1_wasm_pitch_ratio_update');
const pitchShifterInit = exported('fm1_wasm_pitch_shifter_init');
const pitchShifterReset = exported('fm1_wasm_pitch_shifter_reset');
const pitchShifterProcess = exported('fm1_wasm_pitch_shifter_process');
const dynamicsConfigure = exported('fm1_wasm_dynamics_configure');
const dynamicsReset = exported('fm1_wasm_dynamics_reset');
const dynamicsProcess = exported('fm1_wasm_dynamics_process');
const eqConfigure = exported('fm1_wasm_eq_configure');
const eqReset = exported('fm1_wasm_eq_reset');
const eqProcess = exported('fm1_wasm_eq_process');
const deesserConfigure = exported('fm1_wasm_deesser_configure');
const deesserReset = exported('fm1_wasm_deesser_reset');
const deesserProcess = exported('fm1_wasm_deesser_process');
const pitchDetectorInit = exported('fm1_wasm_pitch_detector_init');
const pitchDetectorReset = exported('fm1_wasm_pitch_detector_reset');
const pitchDetectorPush = exported('fm1_wasm_pitch_detector_push');
const pitchDetectorEstimate = exported('fm1_wasm_pitch_detector_estimate');
const pitchDetectorConfidence = exported('fm1_wasm_pitch_detector_confidence');
const characterConfigure = exported('fm1_wasm_character_configure');
const characterReset = exported('fm1_wasm_character_reset');
const characterProcess = exported('fm1_wasm_character_process');
const stepSamples = exported('fm1_wasm_sequence_step_samples');
const resolveNote = exported('fm1_wasm_sequence_resolve_note');
const nextIndex = exported('fm1_wasm_sequence_next_index');

test('WASM exports the complete shared DSP ABI', () => {
  for (const [name, fn] of Object.entries({
    quantize, guardReset, guardUpdate, resetPitch, pitchRatio, pitchShifterInit, pitchShifterReset, pitchShifterProcess, dynamicsConfigure, dynamicsReset, dynamicsProcess, eqConfigure, eqReset, eqProcess, deesserConfigure, deesserReset, deesserProcess, pitchDetectorInit, pitchDetectorReset, pitchDetectorPush, pitchDetectorEstimate, pitchDetectorConfidence, characterConfigure, characterReset, characterProcess, stepSamples, nextIndex, resolveNote
  })) assert.equal(typeof fn, 'function', name + ' export missing');
});

test('WASM voiced hysteresis and octave-jump guard match native C vectors', () => {
  guardReset();
  assert.equal(guardUpdate(220, 0.60), 0);
  assert.ok(Math.abs(guardUpdate(220, 0.80) - nativeVectors.guard_enter) < 1e-5);
  assert.ok(Math.abs(guardUpdate(440, 0.95) - nativeVectors.guard_transient) < 1e-5);
  assert.ok(Math.abs(guardUpdate(440, 0.95) - nativeVectors.guard_transient) < 1e-5);
  assert.ok(Math.abs(guardUpdate(441, 0.95) - nativeVectors.guard_confirm) < 1e-5);
  assert.ok(Math.abs(guardUpdate(439.5, 0.95) - nativeVectors.guard_follow) < 1e-5);
  assert.equal(guardUpdate(440, 0.50), 0);
});

test('WASM scale quantization matches native C vectors', () => {
  const cMajor = 0x0AB5;
  assert.equal(quantize(61, 0, cMajor), nativeVectors.quantize_61);
  assert.equal(quantize(63, 0, cMajor), nativeVectors.quantize_63);
  assert.equal(quantize(61, 0, cMajor), 60);
  assert.equal(quantize(63, 0, cMajor), 62);
  assert.equal(quantize(67, 0, cMajor), 67);
  assert.equal(quantize(61, 0, 0), 61);
  assert.equal(quantize(-1, 0, cMajor), -1);
});

test('WASM pitch shifter is sample-identical to native C vectors', () => {
  assert.equal(pitchShifterInit(48000), 1);
  let middle = 0;
  let tail = 0;
  for (let i = 0; i < 15000; i++) {
    const input = Math.fround((((i * 37) % 101) - 50) / 50);
    const output = pitchShifterProcess(input, 1.5);
    if (i === 7000) middle = output;
    if (i === 14999) tail = output;
  }
  assert.ok(Math.abs(middle - nativeVectors.pitch_shift_mid) < 1e-5);
  assert.ok(Math.abs(tail - nativeVectors.pitch_shift_tail) < 1e-5);
  pitchShifterReset();
  assert.equal(pitchShifterProcess(0.25, 1), 0.25);
  assert.equal(pitchShifterInit(96000), 0);
});

test('WASM input dynamics are sample-identical to native C vectors', () => {
  assert.equal(dynamicsConfigure(48000, 110, 30, 80, 100, 12, 1), 1);
  let middle = 0;
  let tail = 0;
  for (let i = 0; i < 8192; i++) {
    const input = Math.fround((((i * 13) % 127) - 63) / 80);
    const output = dynamicsProcess(input);
    if (i === 3000) middle = output;
    if (i === 8191) tail = output;
  }
  assert.ok(Math.abs(middle - nativeVectors.dynamics_mid) < 1e-5);
  assert.ok(Math.abs(tail - nativeVectors.dynamics_tail) < 1e-5);
  dynamicsReset();
});

test('WASM four-band EQ is sample-identical to native C vectors', () => {
  assert.equal(eqConfigure(48000, 90, 100, 80, 100), 1);
  let middle = 0;
  let tail = 0;
  for (let i = 0; i < 8192; i++) {
    const input = Math.fround((((i * 19) % 127) - 63) / 90);
    const output = eqProcess(input);
    if (i === 3000) middle = output;
    if (i === 8191) tail = output;
  }
  assert.ok(Math.abs(middle - nativeVectors.eq_mid) < 1e-5);
  assert.ok(Math.abs(tail - nativeVectors.eq_tail) < 1e-5);
  eqReset();
});

test('WASM robot and telephone character modes match native C vectors', () => {
  for (const [mode, midKey, tailKey] of [
    [1, 'character_robot_mid', 'character_robot_tail'],
    [2, 'character_telephone_mid', 'character_telephone_tail']
  ]) {
    assert.equal(characterConfigure(48000, mode), 1);
    let middle = 0, tail = 0;
    for (let i = 0; i < 8192; i++) {
      const input = Math.fround((((i * 17) % 127) - 63) / 90);
      const output = characterProcess(input);
      if (i === 3000) middle = output;
      if (i === 8191) tail = output;
    }
    assert.ok(Math.abs(middle - nativeVectors[midKey]) < 1e-5);
    assert.ok(Math.abs(tail - nativeVectors[tailKey]) < 1e-5);
    characterReset();
  }
  assert.equal(characterConfigure(7999, 0), 0);
});

test('WASM YIN F0 detector matches native C reference vector', () => {
  assert.equal(pitchDetectorInit(48000), 1);
  for (let i = 0; i < 2048; i++) {
    pitchDetectorPush(Math.fround(0.25 * Math.sin(2 * Math.PI * 220 * i / 48000)));
  }
  assert.ok(Math.abs(pitchDetectorEstimate() - nativeVectors.detector_hz) < 1e-4);
  assert.ok(Math.abs(pitchDetectorConfidence() - nativeVectors.detector_confidence) < 1e-4);
  assert.ok(Math.abs(pitchDetectorEstimate() - 220) < 4);
  pitchDetectorReset();
  assert.equal(pitchDetectorEstimate(), 0);
  assert.equal(pitchDetectorInit(7999), 0);
});

test('WASM de-esser is sample-identical to native C vectors', () => {
  assert.equal(deesserConfigure(48000, 64, 64, 100, 1), 1);
  let middle = 0;
  let tail = 0;
  for (let i = 0; i < 8192; i++) {
    const input = Math.fround((((i * 23) % 127) - 63) / 90);
    const output = deesserProcess(input);
    if (i === 3000) middle = output;
    if (i === 8191) tail = output;
  }
  assert.ok(Math.abs(middle - nativeVectors.deesser_mid) < 1e-5);
  assert.ok(Math.abs(tail - nativeVectors.deesser_tail) < 1e-5);
  deesserReset();
});

test('WASM absolute-note pitch slew matches native C vectors', () => {
  resetPitch();
  const firstRamp = pitchRatio(69, 72, 127, 0.005, 0);
  assert.ok(Math.abs(firstRamp - nativeVectors.pitch_ramp_first) < 1e-5);
  assert.ok(firstRamp > 1 && firstRamp < Math.pow(2, 3 / 12));
  resetPitch();
  let ratio = 1;
  for (let i = 0; i < 300; i++) ratio = pitchRatio(69, 72, 0, 0.005, 0);
  assert.ok(Math.abs(ratio - nativeVectors.pitch_up) < 1e-5);
  assert.ok(Math.abs(ratio - Math.pow(2, 3 / 12)) < 0.001);

  resetPitch();
  for (let i = 0; i < 300; i++) ratio = pitchRatio(69, 48, 0, 0.005, 0);
  assert.ok(Math.abs(ratio - nativeVectors.pitch_down) < 1e-5);
  assert.ok(Math.abs(ratio - Math.pow(2, -21 / 12)) < 0.001);

  resetPitch();
  assert.equal(pitchRatio(69, 72, 0, 0.005, NaN), 1);
});

test('WASM sequence timing and advance match native C vectors', () => {
  assert.equal(resolveNote(60, 67, 1), nativeVectors.tie_hold);
  assert.equal(resolveNote(60, -1, 0), nativeVectors.rest_clear);
  assert.equal(resolveNote(60, 67, 1), 60);
  assert.equal(resolveNote(60, -1, 0), -1);
  assert.equal(stepSamples(120, 0, 16, 0, 48000), nativeVectors.step_straight);
  assert.equal(stepSamples(120, 0.5, 16, 0, 48000), nativeVectors.step_swing_even);
  assert.equal(stepSamples(120, 0.5, 16, 1, 48000), nativeVectors.step_swing_odd);
  assert.equal(stepSamples(120, 0, 16, 0, 48000), 6000);
  assert.equal(stepSamples(120, 0.5, 16, 0, 48000), 7500);
  assert.equal(stepSamples(120, 0.5, 16, 1, 48000), 4500);
  assert.equal(stepSamples(NaN, 0, 16, 0, 48000), 0);
  assert.equal(nextIndex(16, 1, 14), 15);
  assert.equal(nextIndex(16, 1, 15), nativeVectors.next_loop);
  assert.equal(nextIndex(16, 0, 15), nativeVectors.next_end);
  assert.equal(nextIndex(16, 1, 15), 0);
  assert.equal(nextIndex(16, 0, 15), -1);
});
