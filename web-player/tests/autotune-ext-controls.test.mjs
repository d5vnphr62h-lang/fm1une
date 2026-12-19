import test from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeExtendedVoiceParams} from '../autotune-ext-controls.mjs';
import {buildHostVoiceGraphPlan} from '../harmony-formant-host.mjs';

test('extended controls sanitize all scalar fields and exactly four harmony voices',()=>{
 const p=sanitizeExtendedVoiceParams({'pitch.mode':'classic','pitch.tracking':120,'pitch.detune_cents':-150,'voice.transpose_st':99,'harmony.active_voices':4,'harmony.voices':[{enabled:true,interval_st:7,level:0.8,pan:-0.5}]});
 assert.equal(p['pitch.mode'],'classic'); assert.equal(p['pitch.tracking'],100);
 assert.equal(p['pitch.detune_cents'],-100); assert.equal(p['voice.transpose_st'],12);
 assert.equal(p['harmony.voices'].length,4); assert.equal(p['harmony.voices'][0].interval_st,7);
});
test('classic plan disables host formant, transpose and harmony processing',()=>{
 const p=buildHostVoiceGraphPlan({'pitch.mode':'classic','voice.formant_st':8,'voice.throat_pct':150,'voice.transpose_st':5,'harmony.active_voices':4,'harmony.voices':[{enabled:true,interval_st:7,level:0.5,pan:0}]});
 assert.equal(p.spectralTiltDb,0); assert.equal(p.transposeSemitones,0);
 assert.equal(p.harmonyBuses[0].enabled,false); assert.equal(p.formantLink,false);
});
test('modern host plan limits harmony by latency profile and calculates equal-power pan',()=>{
 const p=buildHostVoiceGraphPlan({'engine.latency_mode':'low','harmony.active_voices':4,'harmony.voices':[{enabled:true,interval_st:7,level:0.8,pan:0}]});
 assert.equal(p.harmonyBuses[0].enabled,true); assert.equal(p.harmonyBuses[1].enabled,false);
 assert.ok(Math.abs(p.harmonyBuses[0].gainL-0.8/Math.sqrt(2))<1e-9);
 assert.ok(Math.abs(p.harmonyBuses[0].gainR-0.8/Math.sqrt(2))<1e-9);
});
