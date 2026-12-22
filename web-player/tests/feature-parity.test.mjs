import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const parity = read('docs/FEATURE_PARITY.md');
const pitch = read('dsp-core/src/fm1_pitch.c');
const pitchShifter = read('dsp-core/src/fm1_pitch_shifter.c');
const dynamics = read('dsp-core/src/fm1_dynamics.c');
const eq = read('dsp-core/src/fm1_eq.c');
const output = read('dsp-core/src/fm1_output.c');
const effects = read('dsp-core/src/fm1_effects.c');
const sequence = read('dsp-core/src/fm1_sequence.c');
const wasm = read('dsp-core/src/fm1_wasm.c');
const firmware = read('firmware/portable/fm1_firmware_runtime.c');
const worklet = read('web-player/worklet/fm1-media-processor.js');
const app = read('web-player/app.js');

test('every feature labelled shared has a canonical portable C implementation', () => {
  for (const label of [
    'Scale/key MIDI quantization',
    'Absolute target-note pitch slew / retune',
    'Sequence BPM/swing step timing',
    'Sequence advance / loop handling',
    'Sequence tie/rest semantics',
    'Voiced-confidence hysteresis and octave-jump guard',
    'Dual-head time-domain pitch shifter',
    'Input gain, 70 Hz high-pass, gate/expander and compressor',
    'Four-band EQ',
    'Output trim and hard peak ceiling',
    'Robot / telephone / feedback effects'
  ]) {
    const row = parity.split('\n').find((line) => line.startsWith('| ' + label + ' |'));
    assert.ok(row, 'missing parity row: ' + label);
    assert.match(row, /Shared and tested/);
  }
  assert.match(pitch, /int fm1_quantize_midi_note\(/);
  assert.match(pitch, /float fm1_pitch_slew_note_ratio\(/);
  assert.match(pitch, /int fm1_pitch_guard_filter\(/);
  assert.match(pitchShifter, /float fm1_pitch_shifter_process\(/);
  assert.match(dynamics, /float fm1_dynamics_process\(/);
  assert.match(eq, /float fm1_eq_process\(/);
  assert.match(output, /float fm1_output_apply_gain\(/);
  assert.match(output, /float fm1_output_apply_ceiling\(/);
  assert.match(effects, /float fm1_effects_process\\(/);
  assert.match(sequence, /uint32_t fm1_sequence_step_samples\(/);
  assert.match(sequence, /int fm1_sequence_next_index\(/);
  assert.match(sequence, /int16_t fm1_sequence_resolve_note\(/);
});

test('WebAssembly and firmware adapters call the canonical C functions', () => {
  for (const symbol of [
    'fm1_quantize_midi_note',
    'fm1_pitch_slew_note_ratio',
    'fm1_pitch_guard_filter',
    'fm1_pitch_shifter_process',
    'fm1_dynamics_process',
    'fm1_eq_process',
    'fm1_output_apply_gain',
    'fm1_output_apply_ceiling',
    'fm1_effects_process',
    'fm1_sequence_step_samples',
    'fm1_sequence_next_index',
    'fm1_sequence_resolve_note'
  ]) {
    assert.ok(wasm.includes(symbol), 'WASM adapter missing ' + symbol);
    assert.ok(firmware.includes(symbol), 'firmware adapter missing ' + symbol);
  }
});

test('WebPlayer uses WASM for every feature currently marked shared', () => {
  for (const call of [
    'this.sharedDsp.quantizeMidi',
    'this.sharedDsp.pitchRatio',
    'this.sharedDsp.pitchGuardUpdate',
    'this.sharedDsp.pitchShifterProcess',
    'this.sharedDsp.dynamicsProcess',
    'this.sharedDsp.dynamicsConfigure',
    'this.sharedDsp.eqProcess',
    'this.sharedDsp.eqConfigure',
    'this.sharedDsp.outputGain',
    'this.sharedDsp.outputCeiling',
    'this.sharedDsp.effectsProcess',
    'this.sharedDsp.sequenceStepSamples',
    'this.sharedDsp.sequenceNextIndex',
    'this.sharedDsp.sequenceResolveNote'
  ]) assert.ok(worklet.includes(call), 'AudioWorklet missing ' + call);
  assert.match(app, /loadSharedDspModule/);
  assert.match(app, /processorOptions:\{dspModule:sharedDspModule\}/);
  assert.doesNotMatch(worklet, /this\\.(feedbackBuffer|robotPhase|telephoneHigh|telephoneLow)/);
});
