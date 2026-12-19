import test from 'node:test';
import assert from 'node:assert/strict';
import {FM1_AUTOTUNE_SURFACE,decodeFm1Encoder} from '../finetune-controls.mjs';

test('FM1 surface assigns the extended controls to compact pages',()=>{
 assert.equal(FM1_AUTOTUNE_SURFACE.ALGORITHM.parameter,'pitch.mode');
 assert.deepEqual(FM1_AUTOTUNE_SURFACE.GLO,['pitch.input_type','pitch.tracking','pitch.detune_cents','pitch.octave_sync']);
 assert.deepEqual(FM1_AUTOTUNE_SURFACE.FORM,['voice.transpose_st','voice.formant_st','voice.throat_pct','voice.formant_link']);
 assert.equal(FM1_AUTOTUNE_SURFACE.OCT_UP.parameter,'voice.transpose_st');
});
test('encoder conversion is bounded and returns semantic values',()=>{
 assert.equal(decodeFm1Encoder('pitch.input_type',127),'instrument');
 assert.equal(decodeFm1Encoder('pitch.tracking',127),100);
 assert.equal(decodeFm1Encoder('pitch.detune_cents',0),-102);
 assert.equal(decodeFm1Encoder('voice.throat_pct',127),190);
 assert.equal(decodeFm1Encoder('pitch.octave_sync',127),true);
});
