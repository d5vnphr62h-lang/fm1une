import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const registry = JSON.parse(read('docs/architecture/fm1-f1-feature-registry-2026-12-28.json'));
const html = read('web-player/index.html');
const app = read('web-player/app.js');
const sourceInventory = read('docs/architecture/F1_SOURCE_VERIFIED_INVENTORY_2026-12-28.md');

function gitBlobSha(content) {
  return createHash('sha1').update(`blob ${Buffer.byteLength(content)}\0`).update(content).digest('hex');
}
function objectLiteral(source, name) {
  const marker = `const ${name} = {`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `missing ${name}`);
  const bodyStart = start + marker.length;
  let depth = 1, quote = null, escaped = false;
  for (let i = bodyStart; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}' && --depth === 0) return source.slice(bodyStart, i);
  }
  assert.fail(`unterminated ${name}`);
}
function parseArrayProperty(block, key) {
  const match = block.match(new RegExp(`(?:^|,)\\s*${key}:\\[([^\\]]*)\\]`));
  assert.ok(match, `missing array property ${key}`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}
function htmlInput(id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`<input\\b(?=[^>]*\\bid="${escaped}")[^>]*>`, 'i'));
  return match?.[0] ?? null;
}

test('registry candidate source files match the inspected source baseline', () => {
  assert.equal(registry.candidate.repository, 'd5vnphr62h-lang/fm1une');
  assert.equal(registry.candidate.pull_request, 61);
  // These are Git blob IDs recorded during the source inspection. Documentation-only
  // commits may advance HEAD without changing the source candidate.
  const expected = {
    'web-player/index.html': '59e756ce7d608f3932aef5a2e54056fb1476e1f6',
    'web-player/app.js': '3506e33b70c00accc909001e3d4287ade687f1fd'
  };
  for (const [path, sha] of Object.entries(expected)) assert.equal(gitBlobSha(read(path)), sha, `${path} differs from inspected source baseline`);
});

test('all runtime page-to-knob mappings match the registry exactly', () => {
  const block = objectLiteral(app, 'PAGE_KNOBS');
  for (const page of registry.pages) {
    const actual = parseArrayProperty(block, page.id);
    assert.deepEqual(actual, page.knobs, `knob mapping differs for ${page.id}`);
  }
  assert.equal(Object.keys(registry.pages.reduce((o, p) => (o[p.id] = true, o), {})).length, 11);
});

test('every page button in HTML is represented by a registry page and button label', () => {
  const buttons = [...html.matchAll(/<button\b(?=[^>]*\bdata-page="([^"]+)")[^>]*>([^<]*)<\/button>/g)]
    .map((m) => ({ page: m[1], label: m[2].trim() }));
  const registered = registry.pages.filter((p) => p.button !== null).map((p) => ({ page: p.id, label: p.button }));
  const byPage = (items) => items.slice().sort((a, b) => a.page.localeCompare(b.page));
  assert.deepEqual(byPage(buttons), byPage(registered));
  for (const page of registry.pages) assert.ok(page.status, `page ${page.id} has no status`);
});

test('all numeric parameter ranges and defaults match hidden UI controls and runtime defaults', () => {
  for (const parameter of registry.parameters) {
    assert.ok(parameter.webplayer_status, `${parameter.id} has no WebPlayer status`);
    if (['root', 'scale'].includes(parameter.id)) {
      const select = html.match(new RegExp(`<select\\b(?=[^>]*\\bid="${parameter.id}")[^>]*>([\\s\\S]*?)<\\/select>`));
      assert.ok(select, `missing select for ${parameter.id}`);
      const values = [...select[1].matchAll(/<option\s+value="(\d+)"/g)].map((m) => Number(m[1]));
      assert.equal(Math.min(...values), parameter.min, `${parameter.id} minimum`);
      assert.equal(Math.max(...values), parameter.max, `${parameter.id} maximum`);
      assert.equal(values[0], parameter.default, `${parameter.id} default`);
    } else if (parameter.id === 'algorithm') {
      assert.match(app, /let algorithmIndex=0/);
      assert.equal(0, parameter.default);
    } else if (parameter.id === 'bypass' || parameter.id === 'monitorEnabled' || parameter.id === 'feedbackEnabled') {
      const stateBlock = objectLiteral(app, 'state');
      const stateMatch = stateBlock.match(new RegExp(`(?:^|,)\\s*${parameter.id}:(\\d+|false|true)`));
      assert.ok(stateMatch, `missing runtime default for ${parameter.id}`);
      assert.equal(Number(stateMatch[1] === 'true' ? 1 : stateMatch[1] === 'false' ? 0 : stateMatch[1]), parameter.default);
    } else {
      const input = htmlInput(parameter.id);
      assert.ok(input, `missing input for ${parameter.id}`);
      const attr = (name) => input.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1];
      assert.equal(Number(attr('min')), parameter.min, `${parameter.id} minimum`);
      assert.equal(Number(attr('max')), parameter.max, `${parameter.id} maximum`);
      assert.equal(Number(attr('value')), parameter.default, `${parameter.id} default`);
    }
  }
});

test('MIDI CC map matches registry and runtime implementation', () => {
  const match = app.match(/const CC = \{([^}]+)\};/);
  assert.ok(match, 'missing runtime CC map');
  const actual = Object.fromEntries([...match[1].matchAll(/(\w+):(\d+)/g)].map((m) => [m[1], Number(m[2])]));
  assert.deepEqual(actual, registry.midi.cc);
  assert.match(app, /if\(channel!==MIDI_CHANNEL\)return/);
  assert.match(app, /midiOutput=outputs\[0\]\|\|null/);
});

test('physical layout reference preserves the owner-confirmed encoder and octave-button positions', () => {
  assert.deepEqual(registry.physical_layout, {
    source: 'Owner-confirmed FM-1 chassis layout reference',
    left_encoder_cluster: '2x2: MASTER upper-left, SELECT upper-right, PRESETS lower-left, ALGORITHM lower-right',
    octave_buttons: 'OCT− is directly below PRESETS; OCT+ is directly below ALGORITHM. Neither octave button is under the display.',
    evidence_boundary: 'This records physical control placement only. Event IDs, event delivery, and functional mapping on the physical FM-1 remain HARDWARE_PENDING.'
  });
});

test('physical control registry covers every visible hardware control and all 27 keys', () => {
  const controls = new Map(registry.controls.map((control) => [control.id, control]));
  assert.equal(controls.size, registry.controls.length, 'duplicate control IDs');
  const required = [
    'encoder.master', 'encoder.select', 'encoder.presets', 'encoder.algorithm',
    'button.oct_down', 'button.oct_up', 'button.save', 'button.play_stop',
    'button.rec', 'button.midi', 'button.bypass', 'button.monitor', 'button.feedback',
    'keys.27'
  ];
  for (const id of required) assert.ok(controls.has(id), `unregistered control ${id}`);
  for (const id of ['FX','SEL','ENV','LFO','EDIT','GLO','HOME','ARP','SEQ']) {
    assert.ok([...controls.values()].some((c) => c.browser_mapping === (id === 'SEL' ? 'PITCH' : id === 'LFO' ? 'ECHO' : id === 'EDIT' ? 'EQ' : id === 'GLO' ? 'MIDI' : id)), `missing page control mapping ${id}`);
  }
  assert.equal((app.match(/const WHITE = \[/)?.[0] ? [...app.match(/const WHITE = \[(.*?)\];/s)[1].matchAll(/\d+/g)].length : 0), 16);
  assert.equal([...app.match(/const BLACK = \[(.*?)\];/s)[1].matchAll(/\[\d+,/g)].length, 11);
  for (const control of controls.values()) {
    assert.ok(control.status, `${control.id} has no status`);
    assert.ok(['FM1_CHASSIS_SURFACE', 'WEBPLAYER_MEDIA_STRIP'].includes(control.control_origin), `${control.id} has no control origin`);
    if (control.control_origin === 'FM1_CHASSIS_SURFACE') {
      assert.equal(control.physical_mapping, 'HARDWARE_PENDING', `${control.id} physical evidence must remain pending`);
    } else {
      assert.equal(control.physical_mapping, 'NOT_A_PHYSICAL_FM1_CONTROL', `${control.id} must not count as a physical FM-1 control`);
    }
  }
  assert.equal(registry.verification.physical_control_count, 19);
  assert.equal(registry.verification.webplayer_media_control_count, 4);
});

test('known host-only and incomplete behaviors remain explicit in source and registry', () => {
  assert.match(app, /ARP · NOT IMPLEMENTED YET/);
  assert.equal(registry.pages.find((p) => p.id === 'ARP').status, 'NOT_IMPLEMENTED');
  assert.match(app, /const index=selectedPreset>=12\?selectedPreset-12:selectedSlot/);
  assert.match(app, /midiOutput=outputs\[0\]\|\|null/);
  assert.match(app, /OUTPUT ROUTED BY IOS \/ BROWSER/);
  assert.match(app, /SELECT SPEAKER IN IOS OUTPUT ROUTER/);
  assert.match(registry.audio.output_route_selector, /selection updates status text only/);
  assert.equal(registry.verification.F0, 'NOT_RUN');
  assert.equal(registry.verification.F1, 'IN_PROGRESS_NOT_PASSED');
  assert.equal(registry.verification.F2, 'BLOCKED_BY_F0_F1');
});

test('INPUT page explicitly documents its duplicated two-parameter mapping', () => {
  const page = registry.pages.find((entry) => entry.id === 'INPUT');
  assert.ok(page, 'missing INPUT page');
  assert.equal(page.unique_knob_parameters, 2);
  assert.deepEqual([...new Set(page.knobs)], ['inputGain', 'outputLevel']);
  assert.match(page.knob_mapping_note, /Four physical\/browser knob positions repeat two parameter bindings/);
  assert.match(page.knob_mapping_note, /not four independent parameters/);
});

test('media-strip controls are excluded from physical FM-1 control coverage', () => {
  for (const id of ['button.midi','button.bypass','button.monitor','button.feedback']) {
    const control = registry.controls.find((entry) => entry.id === id);
    assert.ok(control, `missing media-strip control ${id}`);
    assert.equal(control.control_origin, 'WEBPLAYER_MEDIA_STRIP');
    assert.equal(control.physical_mapping, 'NOT_A_PHYSICAL_FM1_CONTROL');
  }
  for (const id of ['encoder.master','encoder.select','encoder.presets','encoder.algorithm','button.oct_down','button.oct_up','keys.27']) {
    const control = registry.controls.find((entry) => entry.id === id);
    assert.ok(control, `missing chassis control ${id}`);
    assert.equal(control.control_origin, 'FM1_CHASSIS_SURFACE');
  }
});

test('registered browser controls resolve to concrete DOM bindings and handlers', () => {
  const ids = [
    ['button.oct_down', 'oct-down'],
    ['button.oct_up', 'oct-up'],
    ['button.save', 'save-button'],
    ['button.play_stop', 'start-button'],
    ['button.rec', 'record-button'],
    ['button.midi', 'midi-connect'],
    ['button.bypass', 'bypass-button'],
    ['button.monitor', 'monitor-button'],
    ['button.feedback', 'feedback-button']
  ];
  for (const [controlId, domId] of ids) {
    assert.ok(registry.controls.some((control) => control.id === controlId), `missing registry control ${controlId}`);
    assert.match(html, new RegExp(`\\bid="${domId}"`), `missing DOM element ${domId}`);
    assert.match(app, new RegExp(`\\$\\('${domId}'\\)\\.addEventListener\\('`), `missing event handler for ${domId}`);
  }
  for (const [button, page] of [['FX','FX'],['SEL','PITCH'],['ENV','ENV'],['LFO','ECHO'],['EDIT','EQ'],['GLO','MIDI'],['HOME','HOME'],['ARP','ARP'],['SEQ','SEQ']]) {
    assert.match(html, new RegExp(`data-page="${page}"`), `missing page button ${button}`);
    assert.match(app, /document\.querySelectorAll\('\[data-page\]'\)\.forEach/);
  }
  assert.match(app, /function bindUtilityKnobs\(\)/);
  assert.match(app, /if\(id==='presets'\)loadPreset\(selectedPreset\+d\)/);
  assert.match(app, /else if\(id==='select'\)\{selectedParameter=/);
  assert.match(app, /else if\(id==='algorithm'\)\{algorithmIndex=/);
  assert.match(app, /else if\(id==='master'\)adjustControl\('outputLevel',d\)/);
  assert.match(app, /function bindKnobs\(\)/);
  assert.match(app, /knob\.dataset\.control\|\|knob\.dataset\.knob/);
});

test('27-key browser keyboard has explicit Note On and all pointer-release paths', () => {
  assert.match(app, /WHITE\.forEach\(note=>/);
  assert.match(app, /BLACK\.forEach\(\(\[note,pos,label\]\)=>/);
  assert.match(app, /holdNote\('ui:'\+e\.pointerId,baseNote\+state\.octaveShift\*12,'ui'\)/);
  assert.match(app, /button\.addEventListener\('pointerup',end\)/);
  assert.match(app, /button\.addEventListener\('pointercancel',end\)/);
  assert.match(app, /button\.addEventListener\('lostpointercapture',end\)/);
  assert.match(app, /if\(entry\.source==='ui'&&midiOutput\)midiOutput\.send\(\[0x80\|MIDI_CHANNEL,entry\.note,0\]\)/);
  assert.match(app, /window\.addEventListener\('blur',releaseAllNotes\)/);
});


test('chassis control actions have source-backed behavior beyond handler presence', () => {
  // Encoders: pointer gestures have distinct semantic paths.
  assert.match(app, /if\(id==='presets'\)loadPreset\(selectedPreset\+d\)/);
  assert.match(app, /adjustControl\(ids\[selectedParameter\],1\)/);
  assert.match(app, /algorithmIndex=\(algorithmIndex\+d\+ALGORITHM_LABELS\.length\)%ALGORITHM_LABELS\.length/);
  assert.match(app, /adjustControl\('outputLevel',d\)/);
  assert.match(app, /dataset\.control=id/);

  // OCT buttons change octave state within the documented bounds.
  assert.match(app, /octaveShift=Math\.max\(-2,state\.octaveShift-1\)/);
  assert.match(app, /octaveShift=Math\.min\(2,state\.octaveShift\+1\)/);

  // Page controls navigate, but ARP remains explicitly unavailable.
  assert.match(app, /setPage\(b\.dataset\.page\)/);
  assert.match(app, /page==='ARP'\?'ARP · NOT IMPLEMENTED YET'/);

  // SAVE is browser-local and has no explicit confirmation path.
  assert.match(app, /localStorage\.setItem\('fm1une\.userPresets\.v1'/);
  assert.match(app, /selectedPreset>=12\?selectedPreset-12:selectedSlot/);

  // PLAY/STOP has audio and sequence branches; REC uses MediaRecorder path.
  assert.match(app, /if\(state\.page==='SEQ'\)\{toggleSequence\(\);return;\}/);
  assert.match(app, /state\.running\?stopAudio\(\):startAudio\(\)/);
  assert.match(app, /record-button'\)\.addEventListener\('click',\(\)=>state\.recording\?stopRecording\(\):startRecording\(\)/);
  assert.match(app, /new MediaRecorder\(/);

  // Keys release notes on every explicit pointer cancellation path and blur.
  assert.match(app, /button\.addEventListener\('pointerup',end\)/);
  assert.match(app, /button\.addEventListener\('pointercancel',end\)/);
  assert.match(app, /button\.addEventListener\('lostpointercapture',end\)/);
  assert.match(app, /window\.addEventListener\('blur',releaseAllNotes\)/);
});

test('source inventory is pinned to the source-inspection commit and separates media-strip controls', () => {
  assert.match(sourceInventory, /source-verified snapshot pinned to inspection commit `1f56d2be730931fbf9705902afa5e2cde8feecd7`/);
  assert.match(sourceInventory, /MIDI, BYPASS, MONITOR and FB buttons in the WebPlayer media strip are separate browser host controls/);
  assert.match(sourceInventory, /19 chassis control groups from four media-strip controls/);
});

test('registry IDs are unique and physical versus host control counts remain explicit', () => {
  for (const [kind, items] of Object.entries({
    pages: registry.pages,
    parameters: registry.parameters,
    controls: registry.controls
  })) {
    const ids = items.map((item) => item.id);
    assert.ok(ids.every((id) => typeof id === 'string' && id.length > 0), `${kind} entries require stable IDs`);
    assert.equal(new Set(ids).size, ids.length, `${kind} IDs must be unique`);
  }

  const physical = registry.controls.filter((item) => item.control_origin === 'FM1_CHASSIS_SURFACE');
  const media = registry.controls.filter((item) => item.control_origin === 'WEBPLAYER_MEDIA_STRIP');
  assert.equal(registry.pages.length, 11);
  assert.equal(registry.parameters.length, 24);
  assert.equal(registry.controls.length, 23);
  assert.equal(physical.length, 19);
  assert.equal(media.length, 4);
  assert.ok(physical.every((item) => item.physical_mapping === 'HARDWARE_PENDING'));
  assert.ok(media.every((item) => item.physical_mapping === 'NOT_A_PHYSICAL_FM1_CONTROL'));
  assert.equal(registry.verification.physical_control_count, physical.length);
  assert.equal(registry.verification.webplayer_media_control_count, media.length);
  const expectedPhysicalIds = [
    'encoder.master', 'encoder.select', 'encoder.presets', 'encoder.algorithm',
    'button.oct_down', 'button.oct_up',
    'button.page.fx', 'button.page.sel', 'button.page.env', 'button.page.lfo',
    'button.page.edit', 'button.page.glo', 'button.page.home', 'button.page.arp',
    'button.page.seq', 'button.save', 'button.play_stop', 'button.rec', 'keys.27'
  ].sort();
  const actualPhysicalIds = physical.map((item) => item.id).sort();
  assert.deepEqual(actualPhysicalIds, expectedPhysicalIds, 'physical control group inventory changed; require explicit review');
  const expectedMediaIds = ['button.midi', 'button.bypass', 'button.monitor', 'button.feedback'].sort();
  assert.deepEqual(media.map((item) => item.id).sort(), expectedMediaIds, 'media-strip inventory changed; require explicit review');
});
