import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FACTORY_PRESETS, SCALE_MASKS, SCALE_LABELS, USER_PRESET_COUNT, retuneFromMilliseconds } from '../fm1une-factory-presets.mjs';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const parity = read('docs/FEATURE_PARITY.md');
const pitch = read('dsp-core/src/fm1_pitch.c');
const pitchShifter = read('dsp-core/src/fm1_pitch_shifter.c');
const dynamics = read('dsp-core/src/fm1_dynamics.c');
const eq = read('dsp-core/src/fm1_eq.c');
const sequence = read('dsp-core/src/fm1_sequence.c');
const wasm = read('dsp-core/src/fm1_wasm.c');
const firmware = read('firmware/portable/fm1_firmware_runtime.c');
const worklet = read('web-player/worklet/fm1-media-processor.js');
const app = read('web-player/app.js');
const html = read('web-player/index.html');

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
    'Four-band EQ'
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
    'this.sharedDsp.sequenceStepSamples',
    'this.sharedDsp.sequenceNextIndex',
    'this.sharedDsp.sequenceResolveNote'
  ]) assert.ok(worklet.includes(call), 'AudioWorklet missing ' + call);
  assert.match(app, /loadSharedDspModule/);
  assert.match(app, /processorOptions:\{dspModule:sharedDspModule\}/);
});


test('FM Tune factory bank replaces only slots 1-8 and preserves 9-12 plus U1-U4', () => {
  assert.deepEqual(FACTORY_PRESETS.map((preset) => preset.name), [
    'Believe', 'Blue (Da Ba Dee)', 'One More Time', 'Boom Boom Pow',
    'California Love', '98 Heart Snappy', 'R&B Glide', '808 Dark Choir',
    'Octave Stack', 'Choir / Harmony', 'Robot / Vocoder', 'Telephone / Character'
  ]);
  assert.equal(FACTORY_PRESETS.length, 12);
  assert.equal(FACTORY_PRESETS[8].name, 'Octave Stack');
  assert.equal(FACTORY_PRESETS[9].name, 'Choir / Harmony');
  assert.equal(FACTORY_PRESETS[10].name, 'Robot / Vocoder');
  assert.equal(FACTORY_PRESETS[11].name, 'Telephone / Character');
  assert.equal(USER_PRESET_COUNT, 4, 'four user slots remain reserved by the existing WebPlayer contract');
});

test('minor pentatonic scale uses a valid relative 12-bit mask and remains local-only over legacy CC', () => {
  assert.equal(SCALE_MASKS[3], 0x4A9);
  assert.equal(SCALE_LABELS[3], 'MIN PENTA');
  assert.match(app, /if\(id==='scale'&&Number\(value\)>2\)return/);
  assert.match(html, /<option value="3">MINOR PENTA<\/option>/);
});

test('retune milliseconds are converted using the shared C pitch-slew curve', () => {
  assert.equal(retuneFromMilliseconds(0), 0);
  assert.equal(retuneFromMilliseconds(1), 0);
  assert.equal(retuneFromMilliseconds(3), 8);
  assert.equal(retuneFromMilliseconds(8), 20);
  assert.equal(retuneFromMilliseconds(10), 23);
  assert.equal(retuneFromMilliseconds(25), 39);
  assert.ok(FACTORY_PRESETS.slice(0, 8).every((preset) => Array.isArray(preset.limitations)));
});


const uiControllerHeader = read('firmware/portable/fm1_ui_controller.h');
const uiControllerTests = read('firmware/tests/test_fm1_ui_controller.c');
const uiRegistry = JSON.parse(read('schemas/fm1une-parameter-registry-candidate-2027-01-02.json'));
const uiControllerMap = JSON.parse(read('schemas/fm1-ui-controller-registry-map-draft-2027-01-02.json'));

function parseControllerParameterIds(source) {
  const block = source.match(/typedef enum \{([\s\S]*?)\} Fm1UiParameterId;/);
  assert.ok(block, 'portable controller parameter enum must exist');
  return new Map([...block[1].matchAll(/FM1_UI_PARAM_([A-Z0-9_]+)\s*=\s*(\d+)/g)]
    .map(([, name, value]) => [name, Number(value)]));
}

function parseControllerPageKnobs(source) {
  const block = source.match(/static const Fm1UiPageDescriptor pages\[\] = \{([\s\S]*?)\n\};/);
  assert.ok(block, 'C controller page/knob fixture must exist');
  return new Map([...block[1].matchAll(/\{FM1_UI_PAGE_([A-Z0-9_]+),\{([^}]+)\}\}/g)].map(([, page, slots]) => [
    page,
    [...slots.split(',').map(value => value.trim()).map(value => {
      if (value === 'N') return null;
      const match = value.match(/^FM1_UI_PARAM_([A-Z0-9_]+)$/);
      assert.ok(match, 'unknown C page binding: ' + value);
      return match[1];
    })]
  ]));
}

function parseWebPlayerPageKnobs(source) {
  const block = source.match(/const PAGE_KNOBS = \{([\s\S]*?)\n\};/);
  assert.ok(block, 'WebPlayer PAGE_KNOBS table must exist');
  return new Map([...block[1].matchAll(/^\s*([A-Z0-9_]+):\[([^\]]*)\],?$/gm)].map(([, page, slots]) => [
    page,
    [...slots.matchAll(/'([^']+)'/g)].map(([, id]) => id)
  ]));
}

test('portable controller parameter enum maps one-to-one to the pinned #78 registry candidate', () => {
  assert.equal(uiRegistry.registry_version, '0.1.0-draft');
  assert.equal(uiRegistry.status, 'source-derived-candidate-not-owner-approved');
  assert.equal(uiControllerMap.registry_source_commit, 'ee0d1620071d2a386b037b17da2690dccecb0090');
  const enumIds = parseControllerParameterIds(uiControllerHeader);
  const registryIds = new Set(uiRegistry.parameters.map(parameter => parameter.id));
  const map = new Map(uiControllerMap.controller_parameter_map.map(item => [item.controller_enum, item.registry_id]));
  assert.equal(enumIds.size, 20, 'controller enum count changed; review mapping explicitly');
  assert.deepEqual([...enumIds.values()], Array.from({ length: 20 }, (_, index) => index + 1), 'controller enum numeric IDs must remain stable and contiguous');
  assert.equal(map.size, enumIds.size, 'every controller enum must have one mapping');
  assert.deepEqual([...map.keys()].sort(), [...enumIds.keys()].sort());
  for (const [controllerId, registryId] of map) {
    assert.ok(enumIds.has(controllerId), 'unknown controller enum ' + controllerId);
    assert.ok(registryIds.has(registryId), 'registry ID does not exist: ' + registryId);
  }
  assert.equal(new Set(map.values()).size, map.size, 'registry IDs must not be multiply claimed');
});

test('all 11 controller page/knob slots match WebPlayer and resolve through the registry map', () => {
  const controllerPages = parseControllerPageKnobs(uiControllerTests);
  const webPages = parseWebPlayerPageKnobs(app);
  const parameterMap = new Map(uiControllerMap.controller_parameter_map.map(item => [item.controller_enum, item.registry_id]));
  assert.equal(controllerPages.size, 11);
  assert.deepEqual([...controllerPages.keys()], [...webPages.keys()]);
  for (const [page, controllerSlots] of controllerPages) {
    const webSlots = webPages.get(page);
    assert.equal(controllerSlots.length, 4, page + ' must have four controller knob slots');
    assert.equal(webSlots.length, 4, page + ' must have four WebPlayer knob slots');
    for (let index = 0; index < 4; index++) {
      const controllerEnum = controllerSlots[index];
      if (controllerEnum === null) {
        const explicit = uiControllerMap.unimplemented_page_knobs.find(
          item => item.page === page && item.knob === index + 1
        );
        assert.ok(explicit, page + ' K' + (index + 1) + ' needs an explicit NOT_IMPLEMENTED disposition');
        assert.equal(explicit.status, 'NOT_IMPLEMENTED');
        assert.equal(explicit.webplayer_registry_id, webSlots[index],
          page + ' K' + (index + 1) + ' unimplemented disposition must preserve the WebPlayer source binding');
        assert.ok(uiRegistry.parameters.some(parameter => parameter.id === explicit.webplayer_registry_id),
          page + ' K' + (index + 1) + ' WebPlayer source binding must resolve to registry');
      } else {
        assert.equal(parameterMap.get(controllerEnum), webSlots[index],
          page + ' K' + (index + 1) + ' controller/WebPlayer registry mismatch');
        assert.ok(uiRegistry.parameters.some(parameter => parameter.id === parameterMap.get(controllerEnum)),
          page + ' K' + (index + 1) + ' does not resolve to a registry entry');
      }
    }
  }
});

test('portable controller tests cover stale token, stale sequence, reconnect generation and musical-key isolation', () => {
  assert.match(uiControllerTests, /token\+1u/);
  assert.match(uiControllerTests, /stale\.sequence=seq-1u/);
  assert.match(uiControllerTests, /gen\+1u/);
  assert.match(uiControllerTests, /FM1_UI_EVENT_MUSICAL_KEY/);
  assert.match(uiControllerTests, /a\.kind==FM1_UI_ACTION_NONE/);
});
