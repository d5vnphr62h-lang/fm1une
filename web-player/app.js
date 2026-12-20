import { Fm1ChainScheduler, detectFm1Platform } from './fm1-chain-planner.mjs';
import { Fm1LiveVoiceController, inspectAudioInputTrack } from './live-voice-controller.mjs';
import { sanitizePitchProfileParams, setPitchNoteBypassed, isPitchNoteBypassed } from './pitch-profile-controls.mjs';
import { buildVoiceHostPlan } from './voice-host-plan.mjs';
import { decodeFm1Encoder } from './fm1-control-map.mjs';
import { listOutputDevices, resolveOutputId, sinkSupport, applySink } from './output-device-select.mjs';
import { createRemoteFm1DecoderState, resetRemoteFm1DecoderState, decodeRemoteFm1Message, getRemoteFm1TransportIntent, REMOTEFM1_BUTTON_ACTIONS } from './fm1-remote-profile.mjs';
import { createFm1NativeMidiAccess, isFm1NativeMidiBridge } from './fm1-native-midi-bridge.mjs';
const WHITE = [48,50,52,53,55,57,59,60,62,64,65,67,69,71,72,74];
const BLACK = [[49,6.25,'OP1'],[51,12.5,'OP2'],[54,18.75,'OP3'],[56,31.25,'OP4'],[58,37.5,'OP5'],[61,50,'OP6'],[63,56.25,'PIT'],[66,62.5,'GLD'],[68,75,'MONO'],[70,81.25,'POLY'],[73,93.75,'']];

const FACTORY_PRESETS = [
  {name:'Studio Clean',root:0,scale:0,retune:18,flex:70,humanize:42,vibrato:12,inputGain:92,outputLevel:96,feedbackEnabled:false},
  {name:'Natural Tune',root:0,scale:0,retune:28,flex:82,humanize:68,vibrato:18,inputGain:94,outputLevel:96,feedbackEnabled:false},
  {name:'Hard Tune',root:0,scale:0,retune:0,flex:0,humanize:0,vibrato:0,inputGain:96,outputLevel:92,feedbackEnabled:false},
  {name:'Modern Rap',root:0,scale:1,retune:2,flex:8,humanize:4,vibrato:0,inputGain:98,outputLevel:94,feedbackEnabled:true},
  {name:'Pop Lead',root:0,scale:0,retune:14,flex:48,humanize:26,vibrato:8,inputGain:94,outputLevel:100,feedbackEnabled:true},
  {name:'Ballad',root:0,scale:0,retune:38,flex:90,humanize:76,vibrato:24,inputGain:90,outputLevel:96,feedbackEnabled:true},
  {name:'Radio Voice',root:0,scale:2,retune:48,flex:110,humanize:90,vibrato:0,inputGain:88,outputLevel:92,feedbackEnabled:false},
  {name:'Vocal Double',root:0,scale:0,retune:24,flex:48,humanize:20,vibrato:10,inputGain:94,outputLevel:94,feedbackEnabled:true},
  {name:'Octave Stack',root:0,scale:2,retune:12,flex:24,humanize:8,vibrato:0,inputGain:96,outputLevel:88,feedbackEnabled:false},
  {name:'Choir / Harmony',root:0,scale:0,retune:24,flex:50,humanize:36,vibrato:12,inputGain:92,outputLevel:90,feedbackEnabled:false},
  {name:'Robot / Vocoder',root:0,scale:2,retune:0,flex:0,humanize:0,vibrato:0,inputGain:100,outputLevel:84,feedbackEnabled:false,algorithm:1},
  {name:'Telephone / Character',root:0,scale:2,retune:42,flex:100,humanize:80,vibrato:0,inputGain:90,outputLevel:88,feedbackEnabled:false,algorithm:2}
];
const USER_PRESET_COUNT = 4;
const PAGE_KNOBS = {
  HOME:['inputGain','outputLevel','retune','flex'],
  PITCH:['retune','flex','humanize','vibrato'],
  NOTES:['pitchBypassMask','pitchMidiTarget','pitchOctaveLink','pitchTracking'],
  GLO:['pitchInputType','pitchTracking','pitchDetuneCents','pitchOctaveLink'],
  FORM:['voiceTranspose','voiceFormantShift','voiceThroat','voiceToneLink'],
  VIBE:['vibratoDepth','vibratoDelay','vibratoRate','vibratoKeepNatural'],
  HARM:['harmonyActiveVoices','harmonyInterval0','harmonyLevel0','harmonyPan0'],
  INPUT:['inputGain','outputLevel','inputGain','outputLevel'],
  ENV:['gateThreshold','compThreshold','compRatio','compMakeup'],
  EQ:['eqHighpass','eqLowMid','eqPresence','eqAir'],
  FX:['algorithmEffect','outputLevel','vibrato','latencyModeIndex'],
  ECHO:['outputLevel','vibrato','humanize','retune'],
  SCALE:['root','scale','retune','flex'],
  MIDI:['inputGain','outputLevel','retune','vibrato'],
  ARP:['retune','flex','humanize','vibrato'],
  SEQ:['seqBpm','seqSwing','seqLength','seqLoop']
};
let selectedPreset=0;
let selectedSlot=0;
let selectedParameter=0;
let algorithmIndex=0;
const ALGORITHM_LABELS=['CLEAN VOICE','ROBOT RING MOD','TELEPHONE'];
const PITCH_MODE_LABELS=['SMOOTH','EDGE'];
const EXT_CONTROL_IDS=['algorithmEffect','latencyModeIndex','pitchInputType','pitchTracking','pitchDetuneCents','pitchOctaveLink','voiceTranspose','voiceFormantShift','voiceThroat','voiceToneLink','vibratoDepth','vibratoDelay','vibratoRate','vibratoKeepNatural','pitchBypassMask','pitchMidiTarget','harmonyActiveVoices',...Array.from({length:4},(_,i)=>['harmonyInterval'+i,'harmonyLevel'+i,'harmonyPan'+i]).flat()];
const EXT_CONTROL_CC={algorithmEffect:60,latencyModeIndex:59,pitchInputType:40,pitchTracking:41,pitchDetuneCents:42,pitchOctaveLink:43,voiceTranspose:44,voiceFormantShift:45,voiceThroat:46,voiceToneLink:47,vibratoDepth:48,vibratoDelay:49,vibratoRate:50,vibratoKeepNatural:51,pitchBypassMask:52,pitchMidiTarget:53,harmonyActiveVoices:54};
for(let i=0;i<4;i++){EXT_CONTROL_CC['harmonyInterval'+i]=55;EXT_CONTROL_CC['harmonyLevel'+i]=56;EXT_CONTROL_CC['harmonyPan'+i]=57;}
const EXT_DEFAULTS={algorithmEffect:0,latencyModeIndex:1,pitchInputType:1,pitchTracking:50,pitchDetuneCents:0,pitchOctaveLink:1,pitchNoteBypassMask:Array(16).fill(0),pendingBypassNote:null,voiceTranspose:0,voiceFormantShift:0,voiceThroat:100,voiceToneLink:0,vibratoDepth:0,vibratoDelay:0,vibratoRate:250,vibratoKeepNatural:0,pitchBypassMask:0,pitchMidiTarget:1,harmonyActiveVoices:0,harmonyInterval0:7,harmonyLevel0:80,harmonyPan0:0,harmonyInterval1:4,harmonyLevel1:70,harmonyPan1:-24,harmonyInterval2:-5,harmonyLevel2:70,harmonyPan2:24,harmonyInterval3:-12,harmonyLevel3:60,harmonyPan3:0};
const EXT_PARAM_BY_ID={latencyModeIndex:'engine.latency_mode',pitchInputType:'pitch.source_range',pitchTracking:'pitch.tracking',pitchDetuneCents:'pitch.detune_cents',pitchOctaveLink:'pitch.octave_link',voiceTranspose:'voice.transpose_st',voiceFormantShift:'voice.formant_shift_st',voiceThroat:'voice.tract_length_pct',voiceToneLink:'voice.tone_link',vibratoDepth:'vibrato.depth_st',vibratoDelay:'vibrato.onset_delay_ms',vibratoRate:'vibrato.onset_rate_ms',vibratoKeepNatural:'vibrato.keep_natural',pitchBypassMask:'pitch.bypass_mask',pitchMidiTarget:'pitch.midi_target'};
function presetSnapshot(p){return {name:String(p.name||'User').slice(0,24),root:Number(p.root),scale:Number(p.scale),retune:Number(p.retune),flex:Number(p.flex),humanize:Number(p.humanize),vibrato:Number(p.vibrato),inputGain:Number(p.inputGain),outputLevel:Number(p.outputLevel),gateThreshold:Number(p.gateThreshold??24),compThreshold:Number(p.compThreshold??76),compRatio:Number(p.compRatio??24),compMakeup:Number(p.compMakeup??0),eqHighpass:Number(p.eqHighpass??24),eqLowMid:Number(p.eqLowMid??64),eqPresence:Number(p.eqPresence??64),eqAir:Number(p.eqAir??0),feedbackEnabled:Boolean(p.feedbackEnabled),algorithm:Number(state.algorithmEffect??p.algorithm??0),pitchMode:state.pitchMode,...Object.fromEntries(EXT_CONTROL_IDS.map(id=>[id,Number(state[id])]))};}
function showPreset(){
  const p=selectedPreset<12?FACTORY_PRESETS[selectedPreset]:loadUserPreset(selectedPreset-12);
  const presetOutput=document.querySelector('[data-knob="presets"]')?.closest('.knob-unit')?.querySelector('output');
  if(presetOutput)presetOutput.textContent=selectedPreset<12?String(selectedPreset+1).padStart(2,'0')+' '+p.name:'U'+(selectedPreset-11)+' '+(p?.name||'EMPTY');
  $('engine-status').textContent='PRESET '+String(selectedPreset+1).padStart(2,'0')+' / '+(p?.name||'EMPTY USER SLOT')+' · '+(selectedPreset<12?'FACTORY':'USER');
}
function loadUserPreset(index){try{const all=JSON.parse(localStorage.getItem('fm1une.userPresets.v1')||'[]');return all[index]||null;}catch{return null;}}
function loadPreset(index){selectedPreset=(index+16)%16;const p=selectedPreset<12?FACTORY_PRESETS[selectedPreset]:loadUserPreset(selectedPreset-12);if(!p){showPreset();return false;}
  for(const id of ['root','scale','retune','flex','humanize','vibrato','inputGain','outputLevel','gateThreshold','compThreshold','compRatio','compMakeup','eqHighpass','eqLowMid','eqPresence','eqAir',...EXT_CONTROL_IDS]){if($(id))$(id).value=String(Number.isFinite(p[id])?p[id]:(EXT_DEFAULTS[id]??({gateThreshold:24,compThreshold:76,compRatio:24,compMakeup:0,eqHighpass:24,eqLowMid:64,eqPresence:64,eqAir:0}[id]??0)));}
  algorithmIndex=Number.isInteger(p.algorithm)&&p.algorithm>=0&&p.algorithm<=2?p.algorithm:0;
  state.algorithmEffect=algorithmIndex;$('algorithmEffect').value=String(algorithmIndex);
  state.pitchMode=p.pitchMode==='edge'?'edge':'smooth';
  const algorithmOutput=document.querySelector('[data-knob="algorithm"]')?.closest('.knob-unit')?.querySelector('output');
  if(algorithmOutput)algorithmOutput.textContent=PITCH_MODE_LABELS[state.pitchMode==='smooth'?0:1];
  syncControls();setFeedback(Boolean(p.feedbackEnabled));showPreset();drawTft();return true;
}
function saveUserPreset(){const index=selectedPreset>=12?selectedPreset-12:selectedSlot;let all;try{all=JSON.parse(localStorage.getItem('fm1une.userPresets.v1')||'[]');}catch{all=[];}
  all=Array.isArray(all)?all:[];all[index]=presetSnapshot({...state,algorithm:algorithmIndex,name:'USER '+(index+1)});try{localStorage.setItem('fm1une.userPresets.v1',JSON.stringify(all));selectedPreset=12+index;$('engine-status').textContent='SAVED USER SLOT '+(index+1)+' · LOCAL DEVICE STORAGE';}catch{$('engine-status').textContent='SAVE FAILED · BROWSER STORAGE UNAVAILABLE';}
}
function setPage(page){
  state.page=page;
  document.querySelectorAll('[data-page]').forEach(x=>x.classList.toggle('active',x.dataset.page===page));
  const ids=page==='HARM'?['harmonyActiveVoices','harmonyInterval'+state.harmonySelectedVoice,'harmonyLevel'+state.harmonySelectedVoice,'harmonyPan'+state.harmonySelectedVoice]:(PAGE_KNOBS[page]||PAGE_KNOBS.HOME);
  const labels={inputGain:'INPUT GAIN',outputLevel:'OUTPUT LEVEL',retune:'RETUNE',flex:'PITCH WINDOW',humanize:'SUSTAIN',vibrato:'VIBRATO',root:'KEY ROOT',scale:'SCALE',gateThreshold:'GATE THRESH',compThreshold:'COMP THRESH',compRatio:'COMP RATIO',compMakeup:'MAKEUP GAIN',eqHighpass:'HIGH-PASS',eqLowMid:'LOW-MID',eqPresence:'PRESENCE',eqAir:'AIR',seqBpm:'SEQ BPM',seqSwing:'SEQ SWING',seqLength:'SEQ LENGTH',seqLoop:'SEQ LOOP',algorithmEffect:'VOICE EFFECT',latencyModeIndex:'LATENCY PROFILE',pitchInputType:'SOURCE RANGE',pitchTracking:'PITCH TRACKING',pitchDetuneCents:'DETUNE CENTS',pitchOctaveLink:'OCTAVE LINK',voiceTranspose:'TRANSPOSE',voiceFormantShift:'FORMANT SHIFT',voiceThroat:'VOCAL TRACT',voiceToneLink:'TONE LINK',vibratoDepth:'VIBRATO DEPTH',vibratoDelay:'VIBRATO DELAY',vibratoRate:'VIBRATO ATTACK',vibratoKeepNatural:'KEEP NATURAL',pitchBypassMask:'BYPASS MASK',pitchMidiTarget:'MIDI TARGET',harmonyActiveVoices:'HARMONY VOICES',harmonyInterval0:'VOICE INTERVAL',harmonyLevel0:'VOICE LEVEL',harmonyPan0:'VOICE PAN'};
  if(page==='HARM'){labels['harmonyInterval'+state.harmonySelectedVoice]='VOICE '+(state.harmonySelectedVoice+1)+' INTERVAL';labels['harmonyLevel'+state.harmonySelectedVoice]='VOICE '+(state.harmonySelectedVoice+1)+' LEVEL';labels['harmonyPan'+state.harmonySelectedVoice]='VOICE '+(state.harmonySelectedVoice+1)+' PAN';}
  document.querySelectorAll('.right-knob-row [data-knob]').forEach((el,i)=>{
    const id=ids[i];
    el.dataset.control=id;
    el.setAttribute('aria-label','KNOB'+(i+1)+' '+(labels[id]||id));
    const unit=el.closest('.knob-unit');
    const label=unit?.querySelector('.knob-label');
    const output=unit?.querySelector('output');
    if(label)label.textContent='KNOB'+(i+1)+' · '+(labels[id]||id).toUpperCase();
    if(output)output.textContent=$(id)?formatControlValue(id,$(id).value):String(state[id]??'—');
  });
  if(page==='FORM'||page==='VIBE'||page==='HARM'||page==='GLO'||page==='NOTES'){
    updateVoiceExtensionPlan();
    $('engine-status').textContent=page==='HARM'?'HARMONY STACK · VOICE '+(state.harmonySelectedVoice+1)+' / 4 · HOST DSP PLAN ONLY':page+' · FM1UNE CONTROL MAP · '+(page==='FORM'?'HOST DSP PLAN · AUDIO PROCESSING NOT YET ACTIVE':'PITCH CONTROL PARAMETERS');
  }else if(page==='SEQ'){
    $('engine-status').textContent='SEQ · '+Math.round(40+state.seqBpm*(200/127))+' BPM · '+Math.round(state.seqSwing*(75/127))+'% SWING · '+(1+Math.round(state.seqLength*15/127))+' STEPS';
  }else{
    if(state.sequencePlaying)stopSequence();
    $('engine-status').textContent=page==='ARP'?'ARP · NOT IMPLEMENTED YET':page+' PAGE · KNOBS 1–4 ASSIGNED';
  }
}
function adjustControl(id,delta){if(id==='feedbackEnabled'){setFeedback(delta>0?!state.feedbackEnabled:!state.feedbackEnabled);return;}
  if(id==='root'||id==='scale'){const el=$(id);const max=id==='root'?11:2;el.value=String(((Number(el.value)+Math.trunc(delta))%(max+1)+(max+1))%(max+1));syncControls();sendCc(id,el.value);return;}
  const el=$(id);if(!el)return;const min=Number(el.min||0),max=Number(el.max||127);const value=Math.max(min,Math.min(max,Number(el.value)+delta));el.value=String(value);syncControls();sendCc(id,value);
}
function bindUtilityKnobs(){document.querySelectorAll('[data-knob]').forEach(knob=>{
  const id=knob.dataset.knob;if(['algorithmEffect','retune','flex','humanize','vibrato','inputGain','outputLevel'].includes(id))return;
  let y=0,step=0;knob.addEventListener('pointerdown',e=>{y=e.clientY;step=0;knob.setPointerCapture(e.pointerId);});
  knob.addEventListener('pointermove',e=>{if(!knob.hasPointerCapture(e.pointerId))return;const next=Math.trunc((y-e.clientY)/3);if(next!==step){const d=next-step;step=next;if(id==='presets')loadPreset(selectedPreset+d);else if(id==='select'){if(state.page==='NOTES'){toggleSelectedNoteBypass();}else if(state.page==='HARM'){state.harmonySelectedVoice=(state.harmonySelectedVoice+d+4)%4;setPage('HARM');}else{selectedParameter=(selectedParameter+d+4)%4;const out=knob.closest('.knob-unit')?.querySelector('output');if(out)out.textContent='KNOB '+(selectedParameter+1);$('engine-status').textContent='SELECTED KNOB '+(selectedParameter+1);}}else if(id==='algorithm'){state.pitchMode=state.pitchMode==='smooth'?'edge':'smooth';const out=knob.closest('.knob-unit')?.querySelector('output');if(out)out.textContent=PITCH_MODE_LABELS[state.pitchMode==='smooth'?0:1];$('engine-status').textContent='CORRECTION MODE · '+state.pitchMode.toUpperCase()+' · CONTROL PROFILE';syncWorkletParams();sendCc('pitchMode',state.pitchMode);drawTft();}else if(id==='master')adjustControl('outputLevel',d);}});
  knob.addEventListener('click',()=>{if(id==='presets')loadPreset(selectedPreset);else if(id==='select'){if(state.page==='HARM'){state.harmonySelectedVoice=(state.harmonySelectedVoice+1)%4;setPage('HARM');}else{const ids=PAGE_KNOBS[state.page]||PAGE_KNOBS.HOME;adjustControl(ids[selectedParameter],1);}}else if(id==='algorithm'){state.pitchMode=state.pitchMode==='smooth'?'edge':'smooth';const out=knob.closest('.knob-unit')?.querySelector('output');if(out)out.textContent=PITCH_MODE_LABELS[state.pitchMode==='smooth'?0:1];syncWorkletParams();sendCc('pitchMode',state.pitchMode);drawTft();}});
});}

const NOTE_NAMES = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const MIDI_CHANNEL = 0;
const DEFAULT_SEQUENCE_STEPS = [
  {note:60,tie:false,retune_ms:12,fx_punch:'none'},
  {note:60,tie:true,retune_ms:12,fx_punch:'none'},
  {note:64,tie:false,retune_ms:15,fx_punch:'none'},
  {note:-1,tie:false,retune_ms:40,fx_punch:'none'},
  {note:67,tie:false,retune_ms:10,fx_punch:'delay_throw'},
  {note:67,tie:true,retune_ms:10,fx_punch:'none'},
  {note:65,tie:false,retune_ms:20,fx_punch:'none'},
  {note:64,tie:false,retune_ms:20,fx_punch:'none'},
  {note:62,tie:false,retune_ms:18,fx_punch:'none'},
  {note:-1,tie:false,retune_ms:40,fx_punch:'none'},
  {note:60,tie:false,retune_ms:8,fx_punch:'oct_down'},
  {note:60,tie:true,retune_ms:8,fx_punch:'none'},
  {note:64,tie:false,retune_ms:15,fx_punch:'none'},
  {note:67,tie:false,retune_ms:12,fx_punch:'none'},
  {note:72,tie:false,retune_ms:6,fx_punch:'delay_throw'},
  {note:-1,tie:false,retune_ms:40,fx_punch:'none'}
];
const CC = {root:20,scale:21,retune:22,flex:23,humanize:24,vibrato:25,inputGain:27,outputLevel:28,bypass:29,eqHighpass:30,eqLowMid:31,eqPresence:32,eqAir:33,seqBpm:34,seqSwing:35,seqLength:36,seqLoop:37,...EXT_CONTROL_CC};
const SCALE_MASKS = {0:0xAB5,1:0x5AD,2:0xFFF};
const $ = (id) => document.getElementById(id);
const diagEvent=(tag,ok=true,detail='')=>{const entry={tag,ok,detail:String(detail).slice(0,240)};if(window.fm1DiagConsole)window.fm1DiagConsole.event(tag,ok,entry.detail);else{window.fm1DiagPending=window.fm1DiagPending||[];window.fm1DiagPending.push(entry);if(window.fm1DiagPending.length>80)window.fm1DiagPending.shift();}};
const platformCapabilities = detectFm1Platform(navigator, window);
function applyPlatformCapabilities(){
  document.documentElement.dataset.fm1Platform=platformCapabilities.browserFamily;
  const nativeBridgeAvailable=isFm1NativeMidiBridge(window.fm1NativeBridge);
  const midiAvailable=platformCapabilities.hasWebMidi||nativeBridgeAvailable;
  $('midi-connect').disabled=!midiAvailable;
  $('midi-port-toggle').disabled=!midiAvailable;
  $('midi-status').textContent=nativeBridgeAvailable?'NATIVE MIDI OFFLINE':midiAvailable?'MIDI OFFLINE':platformCapabilities.isIosWebKit?'IOS · WEB MIDI N/A':'WEB MIDI N/A';
  $('midi-led').classList.remove('on');
  $('midi-port-hint').textContent=nativeBridgeAvailable
    ?'Native iOS bridge detected. Connect, then choose the FM-1 input and output explicitly.'
    :midiAvailable
    ?'Connect MIDI, then choose the FM-1 input and output explicitly.'
    :platformCapabilities.isIosWebKit
      ?'iPhone Safari/Chrome: Web MIDI is not exposed by iOS. Audio and virtual keys remain available.'
      :'This browser does not expose Web MIDI. Audio and virtual keys remain available.';
  if(!platformCapabilities.audioCaptureAvailable){
    $('engine-status').textContent=!platformCapabilities.isSecureContext
      ?'HTTPS REQUIRED FOR MICROPHONE ACCESS'
      :!platformCapabilities.hasAudioContext
        ?'WEB AUDIO UNAVAILABLE IN THIS BROWSER'
        :'MICROPHONE CAPTURE UNAVAILABLE IN THIS BROWSER';
  }else if(platformCapabilities.isIosWebKit){
    $('engine-status').textContent=nativeBridgeAvailable?'IPHONE MODE · WEB AUDIO READY · NATIVE MIDI BRIDGE READY':'IPHONE MODE · WEB AUDIO READY · PHYSICAL MIDI NEEDS NATIVE BRIDGE';
  }else if(platformCapabilities.isAndroid){
    $('engine-status').textContent='ANDROID MODE · WEB AUDIO '+(platformCapabilities.hasAudioWorklet?'READY':'WORKLET UNAVAILABLE')+' · WEB MIDI '+(midiAvailable?'READY':'UNAVAILABLE');
  }else{
    $('engine-status').textContent='WEB MODE · AUDIO '+(platformCapabilities.audioCaptureAvailable?'READY':'LIMITED')+' · MIDI '+(midiAvailable?'AVAILABLE':'UNAVAILABLE');
  }
}
const state = {
  sourceMode:'mic',deviceId:'',running:false,starting:false,fmControlSource:'virtual',wiredHeadphonesConfirmed:false,inputTrackDiagnostics:null,octaveShift:0,targetNote:null,
  pitchMode:'smooth',algorithmEffect:0,latencyModeIndex:1,pitchInputType:1,pitchTracking:50,pitchDetuneCents:0,pitchOctaveLink:1,voiceTranspose:0,voiceFormantShift:0,voiceThroat:100,voiceToneLink:0,vibratoDepth:0,vibratoDelay:0,vibratoRate:250,vibratoKeepNatural:0,pitchBypassMask:0,pitchMidiTarget:1,harmonyActiveVoices:0,harmonySelectedVoice:0,harmonyInterval0:7,harmonyLevel0:80,harmonyPan0:0,harmonyInterval1:4,harmonyLevel1:70,harmonyPan1:-24,harmonyInterval2:-5,harmonyLevel2:70,harmonyPan2:24,harmonyInterval3:-12,harmonyLevel3:60,harmonyPan3:0,latencyMode:'low',voiceExtensionPlan:null,
  retune:24,flex:48,humanize:12,vibrato:0,inputGain:96,outputLevel:100,
  gateThreshold:24,compThreshold:76,compRatio:24,compMakeup:0,eqHighpass:24,eqLowMid:64,eqPresence:64,eqAir:0,
  root:0,scale:0,bypass:false,monitorEnabled:false,feedbackEnabled:false,recording:false,rms:0,peak:0,clipped:false,f0Hz:0,detectedMidi:null,pitchConfidence:0,pitchTargetMidi:null,pitchCents:0,correctionRatio:1,
  seqBpm:50,seqSwing:14,seqLength:127,seqLoop:127,sequencePlaying:false,
  status:'STOPPED',page:'HOME',master:100,dspMode:'inactive'
};
let audioContext=null,workletNode=null,sourceNode=null,mediaStream=null,fileAudio=null,fileObjectUrl=null,recordDestination=null,mediaRecorder=null,recordChunks=[];
let midiAccess=null,midiOutput=null,midiInput=null,midiInputs=[],meterFrame=0,startGeneration=0,audioStartPromise=null;
const recentMidiTx=new Map();
let midiTxLogged=0;
let selectedMidiInputId='',selectedMidiOutputId='';
try{
  selectedMidiInputId=localStorage.getItem('fm1une.midi.input.v1')||'';
  selectedMidiOutputId=localStorage.getItem('fm1une.midi.output.v1')||'';
}catch{}
const keyElements=new Map();
const heldNotes=new Map();

const liveVoiceController=new Fm1LiveVoiceController({
  getState:()=>({running:state.running,starting:state.starting}),
  applyParams:(params)=>{
    for(const [key,value] of Object.entries(params)){
      if(!(key in state))continue;
      state[key]=value;
      const control=$(key);
      if(control)control.value=String(value);
      const output=$(key+'-value');
      if(output)output.textContent=String(value);
    }
    drawTft();
  },
  startAudio:({deviceId})=>startAudio({deviceId,forceRestart:false}),
  stopAudio,
  syncWorkletParams,
  setDeviceId:(id)=>{state.deviceId=String(id||'');if($('mic-device'))$('mic-device').value=state.deviceId;}
});
const fm1ChainScheduler=new Fm1ChainScheduler({
  voiceController:liveVoiceController,
  onPlanChange:(plan)=>{state.fmControlSource=plan.source;}
});
function scheduleInputChain({startMic=true}={}){
  return fm1ChainScheduler.schedule({
    fmSource:state.fmControlSource,
    deviceId:state.deviceId,
    presetParams:{
      root:state.root,scale:state.scale,retune:state.retune,flex:state.flex,
      humanize:state.humanize,vibrato:state.vibrato,inputGain:state.inputGain,
      outputLevel:state.outputLevel,gateThreshold:state.gateThreshold,
      compThreshold:state.compThreshold,compRatio:state.compRatio,
      compMakeup:state.compMakeup,eqHighpass:state.eqHighpass,eqLowMid:state.eqLowMid,
      eqPresence:state.eqPresence,eqAir:state.eqAir,feedbackEnabled:state.feedbackEnabled,
      algorithm:state.algorithmEffect
    },
    monitorEnabled:state.monitorEnabled,
    bypass:state.bypass,
    wiredHeadphonesConfirmed:state.wiredHeadphonesConfirmed,
    startMic
  });
}

function fit(){
  const w=innerWidth,h=innerHeight,portrait=h>w,aw=portrait?h:w,ah=portrait?w:h;
  const scale=Math.min(aw/1200,ah/675);
  $('stage').style.transform=(portrait?'rotate(90deg) ':'')+'scale('+scale+')';
  $('stage').style.marginTop='-337.5px';
}
function drawTft(){
  const c=$('tft'),x=c.getContext('2d');
  x.fillStyle='#171c22';x.fillRect(0,0,240,240);
  x.strokeStyle='#546c86';x.lineWidth=1;x.strokeRect(7.5,7.5,225,225);
  x.fillStyle='#c6ccd4';x.font='bold 11px ui-monospace,monospace';x.fillText('FM1UNE / VOICE PROCESSOR',14,23);
  x.fillStyle='#aab4bf';x.font='8px ui-monospace,monospace';x.fillText(state.status+'  '+(state.sourceMode==='file'?'FILE':'MIC'),14,38);
  x.fillText('INPUT RMS',14,56);
  x.strokeStyle='#546c86';x.strokeRect(14,62,210,12);
  x.fillStyle=state.clipped?'#c44840':'#c47a42';x.fillRect(15,63,208*Math.max(0,Math.min(1,(20*Math.log10(Math.max(state.rms,1e-6))+60)/60)),10); /* dBFS-schaal: -60 dB = leeg, 0 dB = vol */
  x.fillStyle='#aab4bf';x.fillText('PEAK',14,88);
  x.fillStyle='#eceef0';x.fillText((state.peak*100).toFixed(1)+'%',52,88);
  x.fillStyle='#aab4bf';x.fillText('PITCH TRACKING',14,108);
  const detected=state.detectedMidi===null?'--':NOTE_NAMES[((Math.round(state.detectedMidi)%12)+12)%12];
  const target=state.pitchTargetMidi===null?'--':NOTE_NAMES[((Math.round(state.pitchTargetMidi)%12)+12)%12];
  x.fillStyle='#eceef0';x.font='bold 25px ui-monospace,monospace';x.fillText(detected,14,139);
  x.fillStyle='#c47a42';x.fillText(target,126,139);
  x.fillStyle='#aab4bf';x.font='8px ui-monospace,monospace';x.fillText('DETECTED',14,151);x.fillText('TARGET',126,151);
  x.fillStyle='#c6ccd4';x.font='bold 12px ui-monospace,monospace';
  x.fillText(state.f0Hz>0?state.f0Hz.toFixed(1)+' Hz':'--.- Hz',14,173);
  x.fillStyle='#c47a42';x.fillText(state.detectedMidi===null?'---':(state.pitchCents>=0?'+':'')+state.pitchCents.toFixed(0)+' ct',126,173);
  x.fillStyle='#aab4bf';x.font='8px ui-monospace,monospace';
  x.fillText('CONF '+Math.round(state.pitchConfidence*100)+'%',14,190);
  x.fillText('KEY '+NOTE_NAMES[state.root]+'  '+['MAJOR','MINOR','CHROM'][state.scale],105,190);
  x.fillText('MON '+(state.monitorEnabled?'ON':'OFF')+'  BYP '+(state.bypass?'ON':'OFF'),14,207);
  x.fillStyle='#c47a42';x.font='bold 7px ui-monospace,monospace';x.fillText('CORRECTION '+state.pitchMode.toUpperCase(),14,229);
}
function setStatus(text){state.status=text;drawTft();}
function currentTarget(){
  let last=null;
  for(const item of heldNotes.values())last=item.note;
  return last;
}
function updateTarget(){
  state.targetNote=currentTarget();
  $('target-readout').textContent='TARGET '+(state.targetNote===null?'—':NOTE_NAMES[((state.targetNote%12)+12)%12]+' / '+state.targetNote);
  keyElements.forEach((el,note)=>el.classList.toggle('active',[...heldNotes.values()].some(v=>v.note===note)));
  syncWorkletParams();drawTft();
}
function toggleSelectedNoteBypass(){
  const note=state.targetNote;
  if(!Number.isInteger(note)||note<0||note>127){
    $('engine-status').textContent='NOTES · HOLD A KEY FIRST';
    return;
  }
  const raw={
    'pitch.octave_link':Boolean(state.pitchOctaveLink),
    'pitch.bypass_mask':state.pitchBypassMask,
    'pitch.note_bypass_mask':state.pitchNoteBypassMask
  };
  const enabled=!isPitchNoteBypassed(raw,note);
  const next=setPitchNoteBypassed(raw,note,enabled);
  state.pitchBypassMask=next['pitch.bypass_mask'];
  state.pitchNoteBypassMask=next['pitch.note_bypass_mask'];
  const maskControl=$('pitchBypassMask');
  if(maskControl)maskControl.value=String(Math.round(state.pitchBypassMask*127/4095));
  syncControls();
  syncWorkletParams();
  sendMidi([0xB0|MIDI_CHANNEL,61,note]);
  sendMidi([0xB0|MIDI_CHANNEL,62,enabled?127:0]);
  $('engine-status').textContent='NOTE '+NOTE_NAMES[note%12]+' '+note+' · '+(enabled?'BYPASS ON':'BYPASS OFF')+(state.pitchOctaveLink?' · OCTAVE LINK':' · THIS NOTE');
}
function holdNote(id,note,source){
  heldNotes.delete(id);heldNotes.set(id,{note,source});
  if(source==='ui')sendMidi([0x90|MIDI_CHANNEL,note,100]);
  updateTarget();
}
function releaseNote(id){
  const entry=heldNotes.get(id);if(!entry)return;
  heldNotes.delete(id);
  if(entry.source==='ui')sendMidi([0x80|MIDI_CHANNEL,entry.note,0]);
  updateTarget();
}
function releaseAllNotes(){
  for(const id of [...heldNotes.keys()])releaseNote(id);
}
function releaseMidiNotes(){
  for(const [id,entry] of [...heldNotes.entries()])if(entry.source==='midi')releaseNote(id);
}
function buildKeybed(){
  const white=$('white-keys'),black=$('black-keys');
  WHITE.forEach(note=>{
    const b=document.createElement('button');b.type='button';b.className='white-key';b.dataset.note=String(note);b.setAttribute('aria-label','Note '+note);
    white.appendChild(b);keyElements.set(note,b);bindKey(b,note);
  });
  BLACK.forEach(([note,pos,label])=>{
    const b=document.createElement('button');b.type='button';b.className='black-key';b.style.left=pos+'%';b.dataset.note=String(note);b.setAttribute('aria-label','Note '+note+(label?' '+label:''));
    b.innerHTML='<span class="slot"></span><span class="sub">'+label+'</span>';
    black.appendChild(b);keyElements.set(note,b);bindKey(b,note);
  });
  [25,43.75,68.75,87.5].forEach(pos=>{const dot=document.createElement('span');dot.className='key-dot';dot.style.left=pos+'%';black.appendChild(dot);});
}
function bindKey(button,baseNote){
  const activePointers=new Set();
  button.addEventListener('pointerdown',e=>{
    e.preventDefault();button.setPointerCapture?.(e.pointerId);activePointers.add(e.pointerId);
    holdNote('ui:'+e.pointerId,baseNote+state.octaveShift*12,'ui');
  });
  const end=e=>{if(!activePointers.has(e.pointerId))return;activePointers.delete(e.pointerId);releaseNote('ui:'+e.pointerId);};
  button.addEventListener('pointerup',end);button.addEventListener('pointercancel',end);button.addEventListener('lostpointercapture',end);
}
function sendMidi(bytes){
  if(!midiOutput){if(!window.__fm1NoMidiOutLogged){window.__fm1NoMidiOutLogged=true;diagEvent('MIDI_TX_BLOCKED',false,'no MIDI OUT port selected');}return false;}
  try{midiOutput.send(bytes);if(midiTxLogged<20){midiTxLogged++;diagEvent('MIDI_TX',true,'status=0x'+bytes[0].toString(16)+' channel='+(bytes[0]&15)+' dataBytes='+Math.max(0,bytes.length-1));}recentMidiTx.set(bytes.join(','),Date.now());if(recentMidiTx.size>64){const cutoff=Date.now()-500;for(const [key,time] of recentMidiTx)if(time<cutoff)recentMidiTx.delete(key);}return true;}catch{return false;}
}
function sendCc(id,value){
  if(id==='pitchMode'){sendMidi([0xB0|MIDI_CHANNEL,58,state.pitchMode==='edge'?127:0]);return;}
  if(CC[id]===undefined)return;
  let v=Math.max(0,Math.min(127,Math.round(Number(value))));
  if(EXT_CONTROL_IDS.includes(id)){const el=$(id);const min=Number(el?.min||0),max=Number(el?.max||127);v=Math.round((Number(value)-min)*127/Math.max(1,max-min));}
  sendMidi([0xB0|MIDI_CHANNEL,CC[id],v]);
}
function extendedVoiceParams(){
  const ranges=['high_voice','mid_voice','low_voice','instrument'];
  return sanitizePitchProfileParams({
    'pitch.profile':state.pitchMode,'pitch.source_range':ranges[state.pitchInputType]||'mid_voice',
    'pitch.tracking':state.pitchTracking,'pitch.detune_cents':state.pitchDetuneCents,
    'pitch.octave_link':Boolean(state.pitchOctaveLink),'pitch.bypass_mask':state.pitchBypassMask,
    'pitch.note_bypass_mask':state.pitchNoteBypassMask,
    'pitch.midi_target':Boolean(state.pitchMidiTarget),'voice.transpose_st':state.voiceTranspose,
    'voice.formant_shift_st':state.voiceFormantShift,'voice.tract_length_pct':state.voiceThroat,
    'voice.tone_link':Boolean(state.voiceToneLink),'vibrato.keep_natural':Boolean(state.vibratoKeepNatural),
    'vibrato.depth_st':state.vibratoDepth,'vibrato.onset_delay_ms':state.vibratoDelay,
    'vibrato.onset_rate_ms':state.vibratoRate,'engine.latency_mode':['live','low','quality'][state.latencyModeIndex]||'low',
    'harmony.active_voices':state.harmonyActiveVoices,
    'harmony.voices':Array.from({length:4},(_,i)=>({enabled:i<state.harmonyActiveVoices,interval_st:state['harmonyInterval'+i],level:state['harmonyLevel'+i]/127,pan:state['harmonyPan'+i]/64,formant_st:0}))
  });
}
function updateVoiceExtensionPlan(){
  const params=extendedVoiceParams();
  state.voiceExtensionPlan=buildVoiceHostPlan(params,audioContext?.sampleRate||48000);
  return state.voiceExtensionPlan;
}
function syncWorkletParams(){
  updateVoiceExtensionPlan();
  if(!workletNode)return;
  workletNode.port.postMessage({type:'params',version:1,mode:state.targetNote===null?'scale':'target-key',
    activeTargetMidi:state.targetNote,fallbackMode:'scale',rootPc:state.root,scaleMask:SCALE_MASKS[state.scale],
    retune:state.retune,flex:state.flex,humanize:state.humanize,vibrato:state.vibrato,
    inputGain:state.inputGain,outputLevel:state.outputLevel,gateThreshold:state.gateThreshold,compThreshold:state.compThreshold,compRatio:state.compRatio,compMakeup:state.compMakeup,eqHighpass:state.eqHighpass,eqLowMid:state.eqLowMid,eqPresence:state.eqPresence,eqAir:state.eqAir,monitorEnabled:state.monitorEnabled,feedbackEnabled:state.feedbackEnabled,bypass:state.bypass,algorithm:state.algorithmEffect,pitchMode:state.pitchMode,pitchInputType:state.pitchInputType,pitchTracking:state.pitchTracking,pitchDetuneCents:state.pitchDetuneCents,pitchBypassMask:state.pitchBypassMask,pitchNoteBypassMask:state.pitchNoteBypassMask,pitchOctaveLink:Boolean(state.pitchOctaveLink),voiceTranspose:state.voiceTranspose});
}
function syncSequence(){
  if(!workletNode)return;
  const length=1+Math.round(state.seqLength*15/127);
  workletNode.port.postMessage({type:'sequence',sequence:{
    bpm:40+state.seqBpm*(200/127),swing:state.seqSwing*(0.75/127),
    length,loop:state.seqLoop>=64,steps:DEFAULT_SEQUENCE_STEPS.slice(0,length)
  }});
}
function startSequence(){
  if(!workletNode)return;
  syncSequence();
  state.sequencePlaying=true;
  workletNode.port.postMessage({type:'transport',action:'start'});
  if(state.page==='SEQ')$('start-button').textContent='SEQ STOP';
}
function stopSequence(){
  if(!workletNode)return;
  state.sequencePlaying=false;
  workletNode.port.postMessage({type:'transport',action:'stop'});
  if(state.page==='SEQ')$('start-button').textContent='SEQ PLAY';
}
function toggleSequence(){
  if(!state.running){
    scheduleInputChain({startMic:true}).then(()=>{if(state.running&&workletNode&&!state.sequencePlaying)startSequence();}).catch(error=>{$('engine-status').textContent='AUDIO START FAILED · '+error.message;});
    return;
  }
  if(state.sequencePlaying)stopSequence();else startSequence();
}
function formatControlValue(id,value){
  const n=Number(value);
  if(id==='pitchInputType')return ['HIGH','MID','LOW','INSTR'][n]||'MID';
  if(id==='latencyModeIndex')return ['LIVE','LOW','QUALITY'][n]||'LOW';
  if(['pitchOctaveLink','voiceToneLink','vibratoKeepNatural','pitchMidiTarget'].includes(id))return n?'ON':'OFF';
  if(id==='pitchDetuneCents')return (n>0?'+':'')+n+' c';
  if(['voiceTranspose','voiceFormantShift','vibratoDepth'].includes(id)||id.startsWith('harmonyInterval'))return (n>0?'+':'')+n+' st';
  if(id==='voiceThroat')return n+'%';
  if(id==='vibratoDelay'||id==='vibratoRate')return n+' ms';
  if(id==='pitchTracking')return n+'%';
  if(id==='pitchBypassMask')return '0x'+Math.round(n).toString(16).toUpperCase().padStart(3,'0');
  if(id==='harmonyActiveVoices')return n+'/4';
  if(id.startsWith('harmonyLevel'))return Math.round(n*100/127)+'%';
  if(id.startsWith('harmonyPan'))return n===0?'C':n<0?'L'+Math.abs(n):'R'+n;
  if(id==='algorithmEffect')return ALGORITHM_LABELS[n]||'CLEAN VOICE';
  return String(value);
}
function updatePitchModeLabel(){
  const output=document.querySelector('[data-knob="algorithm"]')?.closest('.knob-unit')?.querySelector('output');
  if(output)output.textContent=PITCH_MODE_LABELS[state.pitchMode==='smooth'?0:1];
}
function syncControls(){
  ['algorithmEffect','root','scale','retune','flex','humanize','vibrato','inputGain','outputLevel','gateThreshold','compThreshold','compRatio','compMakeup','eqHighpass','eqLowMid','eqPresence','eqAir','seqBpm','seqSwing','seqLength','seqLoop',...EXT_CONTROL_IDS].forEach(id=>{
    const el=$(id);if(!el)return;
    state[id]=Number(el.value);
    if(el.tagName==='INPUT'&&$(id+'-value'))$(id+'-value').textContent=formatControlValue(id,el.value);
  });
  document.querySelectorAll('.right-knob-row [data-knob]').forEach(knob=>{const id=knob.dataset.control||knob.dataset.knob;const output=knob.closest('.knob-unit')?.querySelector('output');if(output&&$(id))output.textContent=formatControlValue(id,$(id).value);});
  updatePitchModeLabel();drawTft();syncWorkletParams();if(state.page==='SEQ')syncSequence();
}
let outputDeviceId='';
async function applyOutputDevice(){
  if(!audioContext)return;
  const r=await applySink(audioContext,outputDeviceId);
  const sel=$('out-device');
  if(r.ok){diagEvent('OUTPUT_SINK',true,outputDeviceId?'device selected':'system default');return;}
  diagEvent('OUTPUT_SINK',false,r.reason+(r.message?': '+r.message:''));
  if(sel&&outputDeviceId){outputDeviceId='';sel.value='';}
  $('audio-status').textContent='OUTPUT '+(r.reason==='unsupported'?'SELECT N/A · OS ROUTE':'FAILED ('+r.reason+') · SYSTEM DEFAULT');
}
function refreshOutputDevices(){
  const select=$('out-device');if(!select)return Promise.resolve();
  const supported=typeof AudioContext!=='undefined'&&'setSinkId' in AudioContext.prototype;
  select.disabled=!supported;
  select.title=supported?'Kies de audio-uitgang (bijv. FM-1 als het toestel hem als audioapparaat ziet).':'Deze browser kan de uitgang niet kiezen; gebruik de systeemroute (iOS/Android-instellingen).';
  if(!supported||!navigator.mediaDevices?.enumerateDevices){select.replaceChildren(new Option(supported?'SYSTEM DEFAULT':'OS ROUTE',''));return Promise.resolve();}
  return navigator.mediaDevices.enumerateDevices().then(devices=>{
    const opts=listOutputDevices(devices);
    select.replaceChildren(new Option('SYSTEM DEFAULT',''));
    opts.forEach(o=>select.add(new Option((o.fm1?'FM-1 · ':'')+o.label,o.id)));
    const keep=resolveOutputId(outputDeviceId,opts);
    if(keep!==outputDeviceId){outputDeviceId=keep;applyOutputDevice();}
    select.value=outputDeviceId;
  }).catch(()=>{});
}
function refreshInputDevices(){
  if(!navigator.mediaDevices?.enumerateDevices)return Promise.resolve();
  return navigator.mediaDevices.enumerateDevices().then(devices=>{
    const select=$('mic-device'),old=state.deviceId;
    select.replaceChildren(new Option('SYSTEM DEFAULT',''));
    devices.filter(d=>d.kind==='audioinput').forEach((d,i)=>select.add(new Option(d.label||'INPUT '+(i+1),d.deviceId)));
    if(old&&devices.some(d=>d.deviceId===old))select.value=old;else{select.value='';state.deviceId='';}
  }).catch(()=>{});
}
function stopMeterLoop(){if(meterFrame){cancelAnimationFrame(meterFrame);meterFrame=0;}}
async function stopAudio(){
  startGeneration++;audioStartPromise=null;state.running=false;state.starting=false;state.sequencePlaying=false;stopMeterLoop();
  if(mediaRecorder&&mediaRecorder.state!=='inactive'){try{mediaRecorder.stop();}catch{}} else {mediaRecorder=null;recordChunks=[];}
  recordDestination=null;state.recording=false;
  $('record-button').setAttribute('aria-pressed','false');$('record-button').textContent='REC';
  $('start-button').setAttribute('aria-pressed','false');$('start-button').textContent='PLAY/STOP';
  try{sourceNode?.disconnect();}catch{} try{workletNode?.disconnect();}catch{}
  sourceNode=null;
  if(workletNode){workletNode.port.onmessage=null;workletNode=null;}
  if(mediaStream){mediaStream.getTracks().forEach(t=>t.stop());mediaStream=null;}
  if(fileAudio){fileAudio.pause();fileAudio.removeAttribute('src');fileAudio.load();fileAudio=null;}
  if(fileObjectUrl){URL.revokeObjectURL(fileObjectUrl);fileObjectUrl=null;}
  let closePromise=Promise.resolve();
  if(audioContext){const ctx=audioContext;audioContext=null;closePromise=ctx.close().catch(()=>{});}
  state.dspMode='inactive';
  state.rms=0;state.peak=0;state.clipped=false;state.f0Hz=0;state.detectedMidi=null;state.pitchConfidence=0;state.pitchTargetMidi=null;state.pitchCents=0;state.monitorEnabled=false;state.feedbackEnabled=false;state.inputTrackDiagnostics=null;
  $('feedback-button').setAttribute('aria-pressed','false');$('feedback-button').textContent='FB OFF';
  $('monitor-button').setAttribute('aria-pressed','false');$('monitor-button').textContent='MONITOR OFF';
  diagEvent('AUDIO_STOPPED',true,'audio chain stopped and owned tracks released');
  $('audio-led').classList.remove('on');$('audio-status').textContent='INPUT OFF';
  setStatus('STOPPED');
  await closePromise;
}
async function loadSharedDspModule(){
  if(!('WebAssembly' in window))throw new Error('Shared DSP WebAssembly is unavailable');
  const response=await fetch(new URL('./fm1-dsp.wasm',import.meta.url));
  if(!response.ok)throw new Error('Shared DSP WebAssembly could not be loaded');
  const module=await WebAssembly.compile(await response.arrayBuffer());
  if(WebAssembly.Module.imports(module).length)throw new Error('Shared DSP module has unresolved host imports');
  return module;
}
function startAudio({forceRestart=false,deviceId=state.deviceId}={}){
  if(audioStartPromise&&!forceRestart)return audioStartPromise;
  if(state.running&&!forceRestart){syncWorkletParams();return Promise.resolve(true);}
  if(deviceId!==undefined)state.deviceId=String(deviceId||'');
  const requestedMonitor=state.monitorEnabled;
  const requestedFeedback=state.feedbackEnabled;
  // stopAudio performs all teardown synchronously before its first await. Do not
  // await it here: iOS WebKit requires resume() and getUserMedia() to begin
  // inside the original tap/user activation.
  void stopAudio();
  state.monitorEnabled=requestedMonitor;
  state.feedbackEnabled=requestedFeedback;
  const generation=++startGeneration,selectedFile=$('audio-file').files?.[0];
  if(state.sourceMode==='file'&&!selectedFile){setStatus('NO FILE SELECTED');return Promise.resolve(false);}
  if(!window.isSecureContext){setStatus('HTTPS REQUIRED');return Promise.resolve(false);}
  if(state.sourceMode==='mic'&&!platformCapabilities.hasGetUserMedia){setStatus('MICROPHONE CAPTURE UNAVAILABLE');return Promise.resolve(false);}
  const Ctx=window.AudioContext||window.webkitAudioContext;
  if(!Ctx){setStatus('WEB AUDIO UNAVAILABLE');return Promise.resolve(false);}
  if(!window.AudioWorkletNode){setStatus('AUDIOWORKLET UNAVAILABLE');return Promise.resolve(false);}

  state.starting=true;
  const task=(async()=>{
    let micPromise=null;
    try{
      audioContext=new Ctx({latencyHint:'interactive'});
      // Ask iOS WebKit for a recording-capable route when the Audio Session API exists.
      try{if(navigator.audioSession&&'type' in navigator.audioSession)navigator.audioSession.type='play-and-record';}catch{}
      // These two operations are deliberately started before any await.
      const resumePromise=audioContext.resume().catch(()=>{});
      if(outputDeviceId)applyOutputDevice();
      if(state.sourceMode==='mic'){
        const constraints={audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1,
          ...(state.deviceId?{deviceId:{exact:state.deviceId}}:{})}};
        micPromise=navigator.mediaDevices.getUserMedia(constraints);
        micPromise.catch(()=>{});
      }

      let sharedDspModule=null,dspFallbackReason='';
      try{sharedDspModule=await loadSharedDspModule();}catch(error){dspFallbackReason=error.message||'WASM unavailable';}
      const processorName=sharedDspModule?'fm1-media-processor':'fm1-meter-fallback';
      state.dspMode=sharedDspModule?'shared-wasm':'meter-only';
      diagEvent('DSP_MODULE',Boolean(sharedDspModule),sharedDspModule?'shared WASM DSP loaded':'meter-only fallback: '+dspFallbackReason);
      const workletUrl=sharedDspModule?'./worklet/fm1-media-processor.js':'./worklet/fm1-meter-fallback.js';
      await audioContext.audioWorklet.addModule(new URL(workletUrl,import.meta.url));
      if(generation!==startGeneration)throw new DOMException('Start cancelled','AbortError');
      workletNode=new AudioWorkletNode(audioContext,processorName,{
        numberOfInputs:1,numberOfOutputs:2,outputChannelCount:[1,1],
        ...(sharedDspModule?{processorOptions:{dspModule:sharedDspModule}}:{})
      });
      workletNode.onprocessorerror=()=>{
        if(generation!==startGeneration)return;
        const rate=audioContext?.sampleRate;
        stopAudio().then(()=>setStatus('DSP PROCESSOR ERROR @'+rate+' HZ'));
      };
      let meterEventLogged=false,pitchEventLogged=false;
      workletNode.port.onmessage=e=>{
        if(e.data?.type==='meter'){if(!meterEventLogged){meterEventLogged=true;diagEvent('WORKLET_METER',true,'first meter event received');}state.rms=e.data.rms;state.peak=e.data.peak;state.clipped=e.data.clipped;drawTft();}
        if(e.data?.type==='pitch'){
          if(!pitchEventLogged){pitchEventLogged=true;diagEvent('PITCH_DETECT',true,'first pitch event f0='+Number(e.data.f0Hz||0).toFixed(1)+'Hz target='+String(e.data.targetMidi??'none')+' ratio='+Number(e.data.correctionRatio||1).toFixed(4)+' confidence='+Number(e.data.confidence||0).toFixed(2));}
          state.f0Hz=Number.isFinite(e.data.f0Hz)?e.data.f0Hz:0;
          state.detectedMidi=Number.isFinite(e.data.midi)?e.data.midi:null;
          state.pitchTargetMidi=Number.isFinite(e.data.targetMidi)?e.data.targetMidi:null;
          state.pitchConfidence=Number.isFinite(e.data.confidence)?e.data.confidence:0;
          state.pitchCents=Number.isFinite(e.data.cents)?e.data.cents:0;
          state.correctionRatio=Number.isFinite(e.data.correctionRatio)?e.data.correctionRatio:1;
          drawTft();
        }
        if(e.data?.type==='seq:state'){
          state.sequencePlaying=Boolean(e.data.running);
          if(state.page==='SEQ'&&state.running)$('start-button').textContent=state.sequencePlaying?'SEQ STOP':'SEQ PLAY';
          if(state.page==='SEQ'){
            const noteLabel=Number.isInteger(e.data.note)?'MIDI '+e.data.note:'REST';
            const fxLabel=e.data.fxPunch&&e.data.fxPunch!=='none'?' · FX MARKER '+e.data.fxPunch.toUpperCase():'';
            $('engine-status').textContent=state.sequencePlaying?'SEQ STEP '+(e.data.index+1)+' · '+noteLabel+fxLabel+' · FX MARKERS ARE METADATA':'SEQUENCE STOPPED';
          }
        }
      };
      if(state.sourceMode==='file'){
        fileAudio=document.createElement('audio');fileObjectUrl=URL.createObjectURL(selectedFile);
        fileAudio.src=fileObjectUrl;fileAudio.loop=true;sourceNode=audioContext.createMediaElementSource(fileAudio);
      }else{
        mediaStream=await micPromise;
        if(generation!==startGeneration)throw new DOMException('Start cancelled','AbortError');
        state.inputTrackDiagnostics=inspectAudioInputTrack(mediaStream.getAudioTracks?.()[0]);
        diagEvent('AUDIO_INPUT_ACQUIRED',true,'microphone track acquired; device identifiers are not logged');
        sourceNode=audioContext.createMediaStreamSource(mediaStream);
      }
      sourceNode.connect(workletNode);workletNode.connect(audioContext.destination);
      diagEvent('AUDIO_GRAPH',true,'input source → AudioWorklet → AudioContext.destination');
      recordDestination=audioContext.createMediaStreamDestination();workletNode.connect(recordDestination,1,0);
      setMonitor(state.sourceMode==='file'||(requestedMonitor&&state.wiredHeadphonesConfirmed));
      setFeedback(requestedFeedback);
      syncWorkletParams();syncSequence();if(state.page==='SEQ')startSequence();
      await resumePromise;
      if(audioContext?.state!=='running')await audioContext?.resume();
      if(fileAudio)await fileAudio.play();
      if(generation!==startGeneration)throw new DOMException('Start cancelled','AbortError');
      state.running=true;state.starting=false;
      diagEvent('AUDIO_STARTED',true,'context='+audioContext.state+' sampleRate='+audioContext.sampleRate+' source='+state.sourceMode);
      $('start-button').setAttribute('aria-pressed','true');$('start-button').textContent=state.page==='SEQ'?'SEQ STOP':'STOP';
      $('audio-led').classList.add('on');
      $('audio-status').textContent=state.sourceMode==='file'?'FILE INPUT ACTIVE':'MIC INPUT ACTIVE'+(state.monitorEnabled?'':' · MONITOR OFF = NO SOUND OUT');
      setStatus(state.sourceMode==='file'?'FILE INPUT':'MIC INPUT');
      if(state.sourceMode==='mic'){
        const track=state.inputTrackDiagnostics||{};
        $('engine-status').textContent='MIC TRACK · '+(track.sampleRate?track.sampleRate+' HZ':'RATE N/A')+' · '+(track.channelCount?track.channelCount+' CH':'CHANNELS N/A');
        await refreshInputDevices();await refreshOutputDevices();
      }
      if(!sharedDspModule)$('engine-status').textContent='PITCH DSP OFF · METER ONLY · '+dspFallbackReason;
      return true;
    }catch(error){
      diagEvent('AUDIO_START_FAILED',false,(error?.name||'Error')+': '+(error?.message||String(error)));
      micPromise?.then(stream=>stream.getTracks().forEach(t=>t.stop()),()=>{});
      if(generation===startGeneration){
        await stopAudio();
        setStatus(error.message?.includes('Shared DSP')?'SHARED DSP UNAVAILABLE':error.name==='NotAllowedError'?'MIC PERMISSION DENIED':error.name==='NotFoundError'?'NO INPUT DEVICE':error.name==='AbortError'?'START CANCELLED':'AUDIO ERROR');
      }
      return false;
    }
  })();
  const wrapped=task.finally(()=>{if(audioStartPromise===wrapped)audioStartPromise=null;});
  audioStartPromise=wrapped;
  return wrapped;
}
function setFeedback(on){
  state.feedbackEnabled=Boolean(on);
  $('feedback-button').setAttribute('aria-pressed',String(state.feedbackEnabled));
  $('feedback-button').textContent=state.feedbackEnabled?'FB ON':'FB OFF';
  syncWorkletParams();drawTft();
}
function startRecording(){
  if(!state.running||!recordDestination){$('engine-status').textContent='START AUDIO BEFORE RECORDING';return;}
  if(!window.MediaRecorder){$('engine-status').textContent='RECORDING UNAVAILABLE IN THIS BROWSER';return;}
  try{
    recordChunks=[];
    const recorder=new MediaRecorder(recordDestination.stream);mediaRecorder=recorder;
    recorder.ondataavailable=e=>{if(e.data&&e.data.size)recordChunks.push(e.data);};
    recorder.onstop=()=>{
      const chunks=recordChunks.slice();
      if(chunks.length){
        const blob=new Blob(chunks,{type:recorder.mimeType||'audio/webm'});
        const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='FM1UNE-recording-'+new Date().toISOString().replace(/[:.]/g,'-')+'.webm';a.click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      }
      recordChunks=[];if(mediaRecorder===recorder)mediaRecorder=null;
    };
    recorder.start();state.recording=true;$('record-button').textContent='REC ●';$('record-button').setAttribute('aria-pressed','true');$('engine-status').textContent='RECORDING INPUT / FX BUS · PITCH DSP PENDING';
  }catch(error){$('engine-status').textContent='RECORD ERROR · '+error.name;}
}
function stopRecording(){if(mediaRecorder&&mediaRecorder.state!=='inactive')mediaRecorder.stop();state.recording=false;$('record-button').textContent='REC';$('record-button').setAttribute('aria-pressed','false');}
function setMonitor(on){
  let requested=Boolean(on);
  if(requested&&state.sourceMode==='mic'&&!state.wiredHeadphonesConfirmed){
    requested=false;
    $('engine-status').textContent='MONITOR BLOCKED · CONFIRM WIRED HEADPHONES FIRST';
  }
  state.monitorEnabled=requested;
  diagEvent('MONITOR',true,requested?'monitor enabled':'monitor disabled; pitch analysis may continue without audible monitoring');
  if(state.running&&state.sourceMode==='mic')$('audio-status').textContent='MIC INPUT ACTIVE'+(requested?'':' · MONITOR OFF = NO SOUND OUT');
  $('monitor-button').setAttribute('aria-pressed',String(state.monitorEnabled));
  $('monitor-button').textContent=state.monitorEnabled?'MONITOR ON':'MONITOR OFF';
  syncWorkletParams();drawTft();
}
function setBypass(on,transmit=true){
  state.bypass=Boolean(on);$('bypass-button').setAttribute('aria-pressed',String(on));
  $('bypass-button').textContent=on?'BYPASS ON':'BYPASS';if(transmit)sendCc('bypass',on?1:0);syncWorkletParams();drawTft();
}
async function connectMidi(){
  const nativeBridge=window.fm1NativeBridge;
  const nativeAvailable=isFm1NativeMidiBridge(nativeBridge);
  const midiAvailable=platformCapabilities.hasWebMidi||nativeAvailable;
  diagEvent('MIDI_CONNECT_REQUEST',midiAvailable,'transport='+(platformCapabilities.hasWebMidi?'web-midi':nativeAvailable?'native-coremidi':'unavailable'));
  const panel=$('midi-port-panel');panel.hidden=false;$('midi-port-toggle').setAttribute('aria-expanded','true');
  if(!midiAvailable){$('midi-status').textContent=platformCapabilities.isIosWebKit?'IOS · WEB MIDI N/A':'WEB MIDI UNAVAILABLE';$('midi-port-hint').textContent=platformCapabilities.isIosWebKit?'iOS Safari/Chrome cannot access Web MIDI. Use virtual keys here; physical FM-1 MIDI requires the FM1UNE native iOS host.':'This browser does not expose Web MIDI. Audio and virtual keys remain available.';return;}
  try{
    if(platformCapabilities.hasWebMidi){midiAccess=await navigator.requestMIDIAccess({sysex:false});diagEvent('MIDI_ACCESS',true,'browser permission granted');}
    else{midiAccess=await createFm1NativeMidiAccess(nativeBridge);diagEvent('MIDI_ACCESS',true,'native CoreMIDI bridge connected');}
    refreshMidi();
    midiAccess.onstatechange=refreshMidi;
  }catch(e){diagEvent('MIDI_ACCESS',false,(e?.name||'Error')+': '+(e?.message||String(e)));$('midi-status').textContent=e.name==='NotAllowedError'?'MIDI PERMISSION DENIED':'MIDI ERROR';$('midi-port-hint').textContent='MIDI access failed: '+e.message;}
}
function refreshMidi(){
  if(!midiAccess)return;
  const oldInput=midiInput,oldOutput=midiOutput;
  if(oldInput)oldInput.onmidimessage=null;
  midiInputs=[...midiAccess.inputs.values()].filter(port=>port.state!=='disconnected');
  const outputs=[...midiAccess.outputs.values()].filter(port=>port.state!=='disconnected');
  const inputSelect=$('midi-input-port'),outputSelect=$('midi-output-port');
  const previousInput=selectedMidiInputId||inputSelect.value;
  const previousOutput=selectedMidiOutputId||outputSelect.value;
  inputSelect.replaceChildren(new Option('SELECT INPUT',''));
  midiInputs.forEach((port,index)=>inputSelect.add(new Option(port.name||'MIDI INPUT '+(index+1),port.id)));
  outputSelect.replaceChildren(new Option('SELECT OUTPUT',''));
  outputs.forEach((port,index)=>outputSelect.add(new Option(port.name||'MIDI OUTPUT '+(index+1),port.id)));
  selectedMidiInputId=previousInput;
  selectedMidiOutputId=previousOutput;
  inputSelect.value=midiInputs.some(port=>port.id===selectedMidiInputId)?selectedMidiInputId:'';
  outputSelect.value=outputs.some(port=>port.id===selectedMidiOutputId)?selectedMidiOutputId:'';
  midiInput=midiInputs.find(port=>port.id===selectedMidiInputId)||null;
  midiOutput=outputs.find(port=>port.id===selectedMidiOutputId)||null;
  if(oldInput&&oldInput!==midiInput){releaseMidiNotes();resetRemoteFm1DecoderState(remoteFm1DecoderState);}
  if(oldOutput&&oldOutput!==midiOutput){try{oldOutput.send([0xB0|MIDI_CHANNEL,123,0]);}catch{}}
  if(midiInput)midiInput.onmidimessage=onMidiMessage;
  if(midiOutput&&oldOutput!==midiOutput)sendMidi([0xB0|MIDI_CHANNEL,123,0]);
  diagEvent('MIDI_PORTS',true,'inputs='+midiInputs.length+' outputs='+outputs.length+' selectedIn='+Boolean(midiInput)+' selectedOut='+Boolean(midiOutput));
  $('midi-led').classList.toggle('on',Boolean(midiInput||midiOutput));
  $('midi-status').textContent=(midiInput?'IN '+midiInput.name:'NO IN')+' / '+(midiOutput?'OUT '+midiOutput.name:'NO OUT');
  $('midi-connect').textContent='MIDI READY';
  $('midi-port-hint').textContent=midiInput&&midiOutput?'FM-1 IN/OUT selected · '+(remoteFm1Profile==='remotefm1'?'REMOTE FM1 · ch15 controls / ch16 keys':'STOCK MIDI · channel 1'):'Select the FM-1 input and output explicitly.';
}
let midiRxLogged=0;
let remoteFm1Profile='stock';
const remoteFm1DecoderState=createRemoteFm1DecoderState();
try {
  const savedProfile=localStorage.getItem('fm1une.remoteFm1Profile.v1');
  if(savedProfile==='remotefm1')remoteFm1Profile=savedProfile;
} catch {}
function setRemoteFm1Profile(profile){
  remoteFm1Profile=profile==='remotefm1'?'remotefm1':'stock';
  try{localStorage.setItem('fm1une.remoteFm1Profile.v1',remoteFm1Profile);}catch{}
  resetRemoteFm1DecoderState(remoteFm1DecoderState);
  releaseMidiNotes();
  $('midi-port-hint').textContent=remoteFm1Profile==='remotefm1'
    ?'REMOTE FM1 · proposed map: ch15 controls, ch16 27 musical keys. Hardware mapping still requires validation.'
    :'STOCK MIDI · channel 1 pitch targets.';
  diagEvent('MIDI_PROFILE',true,'profile='+remoteFm1Profile);
}
function dispatchRemoteFm1Button(name){
  const action=REMOTEFM1_BUTTON_ACTIONS[name];
  if(action==='octave-down'){adjustControl('voiceTranspose',-1);return;}
  if(action==='octave-up'){adjustControl('voiceTranspose',1);return;}
  if(action==='save'){saveUserPreset();return;}
  if(action==='transport'){
    const intent=getRemoteFm1TransportIntent({sequencePlaying:state.sequencePlaying,audioRunning:state.running,workletAvailable:Boolean(workletNode)});
    if(intent==='stop'){stopSequence();return;}
    if(intent==='needs-audio'){
      setPage('SEQ');
      $('engine-status').textContent='SEQ READY · START AUDIO IN WEBPLAYER BEFORE PLAY/STOP';
      return;
    }
    startSequence();
    return;
  }
  if(action)setPage(action);
}
function dispatchRemoteFm1Encoder(event){
  const delta=Math.trunc(event.delta||0);
  if(!delta)return;
  if(event.encoder==='presets'){loadPreset(selectedPreset+delta);return;}
  if(event.encoder==='select'){
    if(state.page==='NOTES'){
      for(let i=0;i<Math.min(64,Math.abs(delta));i++)toggleSelectedNoteBypass();
    }else if(state.page==='HARM'){
      state.harmonySelectedVoice=(state.harmonySelectedVoice+delta+4*64)%(4);
      setPage('HARM');
    }else{
      selectedParameter=((selectedParameter+delta)%4+4)%4;
      $('engine-status').textContent='SELECTED KNOB '+(selectedParameter+1);
    }
    return;
  }
  if(event.encoder==='algorithm'){
    if(Math.abs(delta)%2===1){
      state.pitchMode=state.pitchMode==='smooth'?'edge':'smooth';
      updatePitchModeLabel();syncWorkletParams();sendCc('pitchMode',state.pitchMode);drawTft();
    }
    return;
  }
  const index=Number(event.encoder.slice(1))-1;
  if(index<0||index>3)return;
  const ids=state.page==='HARM'
    ?['harmonyActiveVoices','harmonyInterval'+state.harmonySelectedVoice,'harmonyLevel'+state.harmonySelectedVoice,'harmonyPan'+state.harmonySelectedVoice]
    :(PAGE_KNOBS[state.page]||PAGE_KNOBS.HOME);
  adjustControl(ids[index],delta);
}
function handleRemoteFm1Message(data){
  const decoded=decodeRemoteFm1Message(data,remoteFm1DecoderState);
  if(!decoded)return false;
  if(decoded.type==='key'){
    const id='remotefm1:'+decoded.note;
    if(decoded.on)holdNote(id,decoded.note,'midi');else releaseNote(id);
    return true;
  }
  if(decoded.type==='button'){
    if(decoded.on)dispatchRemoteFm1Button(decoded.button);
    return true;
  }
  if(decoded.type==='encoder'){dispatchRemoteFm1Encoder(decoded);return true;}
  if(decoded.type==='master'){
    const value=Math.round(decoded.value*127);
    adjustControl('outputLevel',value-state.outputLevel);
    return true;
  }
  return false;
}
let midiRxCount=0,midiRxLast=0;
/* Ruwe ontvangstmonitor, vóór elke filtering: toont of de FM-1 überhaupt iets stuurt en op welk kanaal. */
function noteMidiActivity(status,data1,data2){
  if(status>=0xF8)return; /* klok/active-sensing negeren */
  midiRxCount++;
  const now=performance.now();if(now-midiRxLast<80)return;midiRxLast=now;
  const kinds={0x80:'OFF',0x90:'ON',0xA0:'AT',0xB0:'CC',0xC0:'PC',0xD0:'CP',0xE0:'PB'};
  $('midi-port-hint').textContent='RX #'+midiRxCount+' CH'+((status&0x0F)+1)+' '+(kinds[status&0xF0]||'0x'+status.toString(16))+' '+data1+(data2===undefined?'':' '+data2);
}
function onMidiMessage(event){
  if(!midiInput)return;
  if(midiRxLogged<20){midiRxLogged++;const statusByte=event.data?.[0]||0;const kindByte=statusByte&0xF0;diagEvent('MIDI_RX',true,'kind='+({144:'note-on',128:'note-off',176:'cc'}[kindByte]||'other')+' channel='+(statusByte&15));}
  const [status,data1,data2]=event.data,kind=status&0xF0,channel=status&0x0F;
  noteMidiActivity(status,data1,data2);
  if(midiInput.id===midiOutput?.id){const sent=recentMidiTx.get([status,data1,data2].join(','));if(sent&&Date.now()-sent<100)return;}
  if(remoteFm1Profile==='remotefm1'){
    if(handleRemoteFm1Message(event.data))return;
    if(channel!==MIDI_CHANNEL)return;
  }else if(channel!==MIDI_CHANNEL)return;
  if(kind===0x90&&data2>0){if(state.pitchMidiTarget)holdNote('midi:'+channel+':'+data1,data1,'midi');return;}
  if(kind===0x80||(kind===0x90&&data2===0)){releaseNote('midi:'+channel+':'+data1);return;}
  if(kind===0xB0){
    if(data1===61){state.pendingBypassNote=data2;return;}
    if(data1===62){if(Number.isInteger(state.pendingBypassNote)){const note=state.pendingBypassNote;state.pendingBypassNote=null;const raw={'pitch.octave_link':Boolean(state.pitchOctaveLink),'pitch.bypass_mask':state.pitchBypassMask,'pitch.note_bypass_mask':state.pitchNoteBypassMask};const next=setPitchNoteBypassed(raw,note,data2>=64);state.pitchBypassMask=next['pitch.bypass_mask'];state.pitchNoteBypassMask=next['pitch.note_bypass_mask'];const maskControl=$('pitchBypassMask');if(maskControl)maskControl.value=String(Math.round(state.pitchBypassMask*127/4095));syncControls();syncWorkletParams();}return;}
    if(data1===58){state.pitchMode=data2>=64?'edge':'smooth';updatePitchModeLabel();syncWorkletParams();drawTft();return;}
    if(data1>=55&&data1<=57){const id=(data1===55?'harmonyInterval':data1===56?'harmonyLevel':'harmonyPan')+state.harmonySelectedVoice;const el=$(id);if(!el)return;const min=Number(el.min||0),max=Number(el.max||127);el.value=String(Math.round(min+(data2/127)*(max-min)));syncControls();return;}
    const pair=Object.entries(CC).find(([,cc])=>cc===data1);if(!pair)return;
    const [id]=pair;if(id==='bypass'){setBypass(data2>0,false);return;}
    const el=$(id);if(!el)return;
    const min=Number(el.min||0),max=Number(el.max||127);
    let value=id==='root'?data2%12:id==='scale'?Math.min(2,data2):Math.round(min+(data2/127)*(max-min));
    if(EXT_PARAM_BY_ID[id]){
      const decoded=decodeFm1Encoder(EXT_PARAM_BY_ID[id],data2);
      if(id==='pitchInputType')value=['high_voice','mid_voice','low_voice','instrument'].indexOf(decoded);
      else if(id==='latencyModeIndex')value=['live','low','quality'].indexOf(decoded);
      else if(typeof decoded==='boolean')value=decoded?1:0;
      else value=decoded;
    }
    el.value=String(value);syncControls();
  }
}
function bindKnobs(){
  document.querySelectorAll('[data-knob]').forEach(knob=>{
    let startY=0,startValue=0;
    knob.addEventListener('pointerdown',e=>{startY=e.clientY;const id=knob.dataset.control||knob.dataset.knob;startValue=Number($(id)?.value??state[id]??0);knob.setPointerCapture(e.pointerId);});
    knob.addEventListener('pointermove',e=>{
      if(!knob.hasPointerCapture(e.pointerId))return;
      const id=knob.dataset.control||knob.dataset.knob;
      if(!['retune','flex','humanize','vibrato','inputGain','outputLevel','root','scale','gateThreshold','compThreshold','compRatio','compMakeup','eqHighpass','eqLowMid','eqPresence','eqAir','seqBpm','seqSwing','seqLength','seqLoop',...EXT_CONTROL_IDS].includes(id))return;
      const control=$(id);const min=Number(control?.min||0),max=Number(control?.max||(id==='root'?11:id==='scale'?2:127));
      const value=Math.max(min,Math.min(max,Math.round(startValue+(startY-e.clientY))));
      state[id]=value;$(id).value=String(value);if($(id+'-value'))$(id+'-value').textContent=value;
      const indicator=knob.querySelector('i');if(indicator)indicator.style.transform='rotate('+(-135+value/max*270)+'deg)';
      const visibleOutput=knob.closest('.knob-unit')?.querySelector('output');if(visibleOutput)visibleOutput.textContent=formatControlValue(id,value);
      sendCc(id,value);syncControls();
    });
  });
}
function bindUi(){
  $('source-mode').addEventListener('change',e=>{state.sourceMode=e.target.value;if(state.running)startAudio({forceRestart:true});});
  $('out-device').addEventListener('change',e=>{outputDeviceId=e.target.value;applyOutputDevice();});
  navigator.mediaDevices?.addEventListener?.('devicechange',()=>{refreshOutputDevices();});
  $('mic-device').addEventListener('change',e=>{state.deviceId=e.target.value;if(state.running)startAudio({forceRestart:true});});
  $('fm-control-source')?.addEventListener('change',e=>{
    state.fmControlSource=e.target.value;
    scheduleInputChain({startMic:false}).then(plan=>{
      const warning=plan.warnings[0];
      $('engine-status').textContent=warning==='physical_midi_bridge_unavailable'
        ?'PHYSICAL FM-1 SELECTED · MIDI BRIDGE UNAVAILABLE IN THIS BROWSER'
        :plan.source==='physical'&&plan.midiPlan.mode==='bridge_available'
          ?'PHYSICAL FM-1 SELECTED · MIDI API AVAILABLE · PRESS MIDI TO CONNECT'
          :plan.source.toUpperCase()+' CONTROL SOURCE · AUDIO CHAIN '+(state.running?'REUSED':'READY');
    }).catch(error=>{$('engine-status').textContent='CHAIN PLAN ERROR · '+error.message;});
  });
  $('start-button').addEventListener('click',()=>{if(state.page==='SEQ'){toggleSequence();return;}if(state.running){stopAudio();return;}scheduleInputChain({startMic:true}).catch(error=>{$('engine-status').textContent='AUDIO START FAILED · '+error.message;});});
  $('record-button').addEventListener('click',()=>state.recording?stopRecording():startRecording());
  $('monitor-button').addEventListener('click',()=>{
    if(!state.monitorEnabled&&state.sourceMode==='mic'&&!state.wiredHeadphonesConfirmed){
      if(!window.confirm('Bevestig dat een bedrade hoofdtelefoon is aangesloten. Monitoring via de luidspreker kan feedback veroorzaken.'))return;
      state.wiredHeadphonesConfirmed=true;
    }
    setMonitor(!state.monitorEnabled);
    scheduleInputChain({startMic:false}).catch(error=>{$('engine-status').textContent='CHAIN PLAN ERROR · '+error.message;});
  });
  $('feedback-button').addEventListener('click',()=>setFeedback(!state.feedbackEnabled));
  $('diag-toggle')?.addEventListener('click',()=>window.fm1DiagConsole?.toggle());
  $('bypass-button').addEventListener('click',()=>setBypass(!state.bypass));
  $('midi-connect').addEventListener('click',connectMidi);
  $('midi-port-toggle').addEventListener('click',()=>{const panel=$('midi-port-panel');panel.hidden=!panel.hidden;$('midi-port-toggle').setAttribute('aria-expanded',String(!panel.hidden));});
  $('midi-profile').addEventListener('change',e=>setRemoteFm1Profile(e.target.value));
  $('midi-profile').value=remoteFm1Profile;
  setRemoteFm1Profile(remoteFm1Profile);
  $('midi-input-port').addEventListener('change',e=>{selectedMidiInputId=e.target.value;try{localStorage.setItem('fm1une.midi.input.v1',selectedMidiInputId);}catch{}refreshMidi();});
  $('midi-output-port').addEventListener('change',e=>{selectedMidiOutputId=e.target.value;try{localStorage.setItem('fm1une.midi.output.v1',selectedMidiOutputId);}catch{}refreshMidi();});
  ['root','scale','retune','flex','humanize','vibrato','inputGain','outputLevel','gateThreshold','compThreshold','compRatio','compMakeup','seqBpm','seqSwing','seqLength','seqLoop',...EXT_CONTROL_IDS].forEach(id=>$(id).addEventListener('input',()=>{syncControls();sendCc(id,$(id).value);}));
  $('oct-down').addEventListener('click',()=>{state.voiceTranspose=Math.max(-12,state.voiceTranspose-1);$('voiceTranspose').value=String(state.voiceTranspose);syncControls();updateTarget();});
  $('oct-up').addEventListener('click',()=>{state.voiceTranspose=Math.min(12,state.voiceTranspose+1);$('voiceTranspose').value=String(state.voiceTranspose);syncControls();updateTarget();});
  document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>{
    setPage(b.dataset.page);
  }));
  $('save-button').addEventListener('click',saveUserPreset);
  window.addEventListener('blur',()=>{releaseAllNotes();resetRemoteFm1DecoderState(remoteFm1DecoderState);});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){releaseAllNotes();resetRemoteFm1DecoderState(remoteFm1DecoderState);return;}
    if(state.running&&audioContext?.state==='suspended')audioContext.resume().catch(()=>{});
  });
  window.addEventListener('pagehide',()=>{releaseAllNotes();resetRemoteFm1DecoderState(remoteFm1DecoderState);stopAudio();});
}
applyPlatformCapabilities();buildKeybed();bindKnobs();bindUtilityKnobs();bindUi();syncControls();setPage('HOME');loadPreset(0);fit();drawTft();
refreshOutputDevices();
addEventListener('resize',fit);addEventListener('orientationchange',fit);

// Compact diagnostics are available on every platform; opening the panel is user-controlled.
{
  import('./fm1-diag-console.js').then(({Fm1DiagnosticConsole})=>{
    const diag=new Fm1DiagnosticConsole({
      controller:{
        getAudioContext:()=>audioContext,
        getSnapshot:()=>({
          platform:platformCapabilities.browserFamily,
          hasWebMidi:platformCapabilities.hasWebMidi,
          hasNativeMidiBridge:isFm1NativeMidiBridge(window.fm1NativeBridge),
          hasAudioContext:platformCapabilities.hasAudioContext,hasAudioWorklet:platformCapabilities.hasAudioWorklet,hasGetUserMedia:platformCapabilities.hasGetUserMedia,secureContext:platformCapabilities.isSecureContext,
          midiInputConnected:Boolean(midiInput),midiOutputConnected:Boolean(midiOutput),midiInputCount:midiInputs.length,midiOutputCount:midiAccess?.outputs?.size??0,
          dspMode:state.dspMode,
          outputConnected:Boolean(audioContext?.destination&&workletNode),f0Hz:state.f0Hz,pitchTargetMidi:state.pitchTargetMidi,pitchConfidence:state.pitchConfidence,correctionRatio:state.correctionRatio,peak:state.peak,
          running:state.running,
          audioContextState:audioContext?.state||'none',
          sampleRate:audioContext?.sampleRate||0,
          baseLatency:audioContext?.baseLatency??null,
          outputLatency:audioContext?.outputLatency??null,
          workletConnected:Boolean(workletNode),
          sourceMode:state.sourceMode,
          monitorEnabled:state.monitorEnabled,
          bypass:state.bypass,
          rms:state.rms,
          outputRoute:outputDeviceId?'selected sink (setSinkId)':(sinkSupport(audioContext)?'system default (setSinkId available)':'system / OS controlled'),
          inputTrack:state.inputTrackDiagnostics,
          audioSessionType:navigator.audioSession?.type||'unavailable'
        })
      },
      workletUrl:new URL('./worklet/fm1-media-processor.js',import.meta.url),
      presetUrls:[
        new URL('./schemas/fm1une-presets-extended-X01-X08.json',import.meta.url),
        new URL('./schemas/fm1une-presets-historical-H01-H06.json',import.meta.url)
      ]
    });
    diag.mount();
    window.fm1DiagConsole=diag;
    diag.event('PLATFORM',true,'family='+platformCapabilities.browserFamily+' secure='+platformCapabilities.isSecureContext+' audioContext='+platformCapabilities.hasAudioContext+' worklet='+platformCapabilities.hasAudioWorklet+' getUserMedia='+platformCapabilities.hasGetUserMedia+' webMIDI='+platformCapabilities.hasWebMidi+' nativeMIDI='+isFm1NativeMidiBridge(window.fm1NativeBridge));
    for(const entry of (window.fm1DiagPending||[]))diag.event(entry.tag,entry.ok,entry.detail);
    window.fm1DiagPending=[];
  }).catch(error=>console.error('FM1UNE diagnostics failed to load',error));
}
