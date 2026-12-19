import test from 'node:test';
import assert from 'node:assert/strict';
import {FM1_CONTROL_SURFACE,decodeFm1Encoder} from '../fm1-control-map.mjs';

test('FM1 surface uses project-owned names and compact pages',()=>{
 assert.equal(FM1_CONTROL_SURFACE.ALGORITHM.parameter,'pitch.profile');
 assert.deepEqual(FM1_CONTROL_SURFACE.GLO,['pitch.source_range','pitch.tracking','pitch.detune_cents','pitch.octave_link']);
 assert.deepEqual(FM1_CONTROL_SURFACE.FORM,['voice.transpose_st','voice.formant_shift_st','voice.tract_length_pct','voice.tone_link']);
 assert.equal(FM1_CONTROL_SURFACE.OCT_UP.parameter,'voice.transpose_st');
 assert.ok(FM1_CONTROL_SURFACE.HARM.includes('harmony.active_voices'));
 assert.ok(FM1_CONTROL_SURFACE.VIBE.includes('vibrato.keep_natural'));
 assert.deepEqual(FM1_CONTROL_SURFACE.FX,['engine.latency_mode']);
 assert.equal(decodeFm1Encoder('engine.latency_mode',127),'quality');
 assert.equal(decodeFm1Encoder('pitch.bypass_mask',127),4095);
});
test('encoder conversion is bounded and returns semantic values',()=>{
 assert.equal(decodeFm1Encoder('pitch.source_range',127),'instrument');
 assert.equal(decodeFm1Encoder('pitch.tracking',127),100);
 assert.equal(decodeFm1Encoder('pitch.detune_cents',0),-100);
 assert.equal(decodeFm1Encoder('voice.tract_length_pct',127),190);
 assert.equal(decodeFm1Encoder('pitch.octave_link',127),true);
});
