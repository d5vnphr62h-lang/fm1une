import test from 'node:test';
import assert from 'node:assert/strict';
import {sanitizePitchProfileParams,setPitchNoteBypassed,isPitchNoteBypassed} from '../pitch-profile-controls.mjs';
import {buildVoiceHostPlan} from '../voice-host-plan.mjs';

test('pitch profile sanitizer clamps values and preserves four harmony slots',()=>{
 const p=sanitizePitchProfileParams({'pitch.profile':'edge','pitch.tracking':120,'pitch.detune_cents':-150,'voice.transpose_st':99,'harmony.active_voices':4,'harmony.voices':[{enabled:true,interval_st:7,level:0.8,pan:-0.5}]});
 assert.equal(p['pitch.profile'],'edge'); assert.equal(p['pitch.tracking'],100);
 assert.equal(p['pitch.detune_cents'],-100); assert.equal(p['voice.transpose_st'],12);
 assert.equal(p['harmony.voices'].length,4); assert.equal(p['harmony.voices'][0].interval_st,7);
});
test('edge profile disables host tone shift, transpose and harmony planning',()=>{
 const p=buildVoiceHostPlan({'pitch.profile':'edge','voice.formant_shift_st':8,'voice.tract_length_pct':150,'voice.transpose_st':5,'harmony.active_voices':4,'harmony.voices':[{enabled:true,interval_st:7,level:0.5,pan:0}]});
 assert.equal(p.spectralTiltDb,0); assert.equal(p.transposeSemitones,0);
 assert.equal(p.harmonyBuses[0].enabled,false); assert.equal(p.formantLink,false);
});
test('smooth host plan limits harmony by latency profile and calculates equal-power pan',()=>{
 const p=buildVoiceHostPlan({'engine.latency_mode':'low','harmony.active_voices':4,'harmony.voices':[{enabled:true,interval_st:7,level:0.8,pan:0}]});
 assert.equal(p.harmonyBuses[0].enabled,true); assert.equal(p.harmonyBuses[1].enabled,false);
 assert.ok(Math.abs(p.harmonyBuses[0].gainL-0.8/Math.sqrt(2))<1e-9);
 assert.ok(Math.abs(p.harmonyBuses[0].gainR-0.8/Math.sqrt(2))<1e-9);
});

test('note bypass helper switches between pitch-class and individual-note masks',()=>{
 const linked={'pitch.octave_link':true};
 const classBypass=setPitchNoteBypassed(linked,61,true);
 assert.equal(classBypass['pitch.bypass_mask'],1<<1);
 assert.equal(isPitchNoteBypassed(classBypass,73),true);

 const individual={'pitch.octave_link':false};
 const oneNote=setPitchNoteBypassed(individual,61,true);
 assert.equal(oneNote['pitch.note_bypass_mask'][7],1<<5);
 assert.equal(isPitchNoteBypassed(oneNote,61),true);
 assert.equal(isPitchNoteBypassed(oneNote,73),false);
 assert.equal(isPitchNoteBypassed(oneNote,128),false);
});
