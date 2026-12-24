const WHITE = [48,50,52,53,55,57,59,60,62,64,65,67,69,71,72,74];
const BLACK = [[49,6.25],[51,12.5],[54,18.75],[56,31.25],[58,37.5],[61,50],[63,56.25],[66,62.5],[68,75],[70,81.25],[73,93.75]];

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
  INPUT:['inputGain','outputLevel','inputGain','outputLevel'],
  ENV:['gateThreshold','compThreshold','compRatio','compMakeup'],
  EQ:['eqHighpass','eqLowMid','eqPresence','eqAir'],
  FX:['outputLevel','retune','vibrato','humanize'],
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
function presetSnapshot(p){return {name:String(p.name||'User').slice(0,24),root:Number(p.root),scale:Number(p.scale),retune:Number(p.retune),flex:Number(p.flex),humanize:Number(p.humanize),vibrato:Number(p.vibrato),inputGain:Number(p.inputGain),outputLevel:Number(p.outputLevel),gateThreshold:Number(p.gateThreshold??24),compThreshold:Number(p.compThreshold??76),compRatio:Number(p.compRatio??24),compMakeup:Number(p.compMakeup??0),eqHighpass:Number(p.eqHighpass??24),eqLowMid:Number(p.eqLowMid??64),eqPresence:Number(p.eqPresence??64),eqAir:Number(p.eqAir??0),feedbackEnabled:Boolean(p.feedbackEnabled),algorithm:Number(p.algorithm??0)};}
function showPreset(){
  const p=selectedPreset<12?FACTORY_PRESETS[selectedPreset]:loadUserPreset(selectedPreset-12);
  const presetOutput=document.querySelector('[data-knob="presets"]')?.closest('.knob-unit')?.querySelector('output');
  if(presetOutput)presetOutput.textContent=selectedPreset<12?String(selectedPreset+1).padStart(2,'0')+' '+p.name:'U'+(selectedPreset-11)+' '+(p?.name||'EMPTY');
  $('engine-status').textContent='PRESET '+String(selectedPreset+1).padStart(2,'0')+' / '+(p?.name||'EMPTY USER SLOT')+' · '+(selectedPreset<12?'FACTORY':'USER');
}
function loadUserPreset(index){try{const all=JSON.parse(localStorage.getItem('fm1une.userPresets.v1')||'[]');return all[index]||null;}catch{return null;}}
function loadPreset(index){selectedPreset=(index+16)%16;const p=selectedPreset<12?FACTORY_PRESETS[selectedPreset]:loadUserPreset(selectedPreset-12);if(!p){showPreset();return false;}
  for(const id of ['root','scale','retune','flex','humanize','vibrato','inputGain','outputLevel','gateThreshold','compThreshold','compRatio','compMakeup','eqHighpass','eqLowMid','eqPresence','eqAir']){if($(id))$(id).value=String(Number.isFinite(p[id])?p[id]:({gateThreshold:24,compThreshold:76,compRatio:24,compMakeup:0,eqHighpass:24,eqLowMid:64,eqPresence:64,eqAir:0}[id]??0));}
  algorithmIndex=Number.isInteger(p.algorithm)&&p.algorithm>=0&&p.algorithm<=2?p.algorithm:0;
  const algorithmOutput=document.querySelector('[data-knob="algorithm"]')?.closest('.knob-unit')?.querySelector('output');
  if(algorithmOutput)algorithmOutput.textContent=ALGORITHM_LABELS[algorithmIndex];
  syncControls();setFeedback(Boolean(p.feedbackEnabled));showPreset();drawTft();return true;
}
function saveUserPreset(){const index=selectedPreset>=12?selectedPreset-12:selectedSlot;let all;try{all=JSON.parse(localStorage.getItem('fm1une.userPresets.v1')||'[]');}catch{all=[];}
  all=Array.isArray(all)?all:[];all[index]=presetSnapshot({...state,algorithm:algorithmIndex,name:'USER '+(index+1)});try{localStorage.setItem('fm1une.userPresets.v1',JSON.stringify(all));selectedPreset=12+index;$('engine-status').textContent='SAVED USER SLOT '+(index+1)+' · LOCAL DEVICE STORAGE';}catch{$('engine-status').textContent='SAVE FAILED · BROWSER STORAGE UNAVAILABLE';}
}
function setPage(page){
  state.page=page;
  const pageCopy={
    HOME:['HOME · MAIN CONTROLS','KNOBS 1–4 · INPUT / OUTPUT / RETUNE / FLEX'],
    PITCH:['PITCH · CORRECTION','KNOBS 1–4 · RETUNE / FLEX / HUMANIZE / VIBRATO'],
    FX:['FX · CHARACTER','KNOBS 1–4 · OUTPUT / RETUNE / VIBRATO / HUMANIZE'],
    ENV:['ENV · DYNAMICS','KNOBS 1–4 · GATE / COMP THRESHOLD / RATIO / MAKEUP'],
    ECHO:['LFO · MODULATION','KNOBS 1–4 · OUTPUT / VIBRATO / HUMANIZE / RETUNE'],
    EQ:['EDIT · EQUALIZER','KNOBS 1–4 · HIGH-PASS / LOW-MID / PRESENCE / AIR'],
    MIDI:['GLO · MIDI CONTROL','KNOBS 1–4 · INPUT / OUTPUT / RETUNE / VIBRATO'],
    ARP:['ARP · ARPEGGIATOR','NOT IMPLEMENTED · NO ARPEGGIATOR OUTPUT'],
    SEQ:['SEQ · STEP SEQUENCER','KNOBS 1–4 · BPM / SWING / LENGTH / LOOP']
  };
  const copy=pageCopy[page]||pageCopy.HOME;
  $('page-title').textContent=copy[0];
  $('page-hint').textContent=copy[1];
  document.querySelectorAll('[data-page]').forEach(x=>{
    const active=x.dataset.page===page;
    x.classList.toggle('active',active);
    x.setAttribute('aria-pressed',String(active));
  });
  const ids=PAGE_KNOBS[page]||PAGE_KNOBS.HOME;
  const labels={inputGain:'INPUT GAIN',outputLevel:'OUTPUT LEVEL',retune:'RETUNE',flex:'FLEX',humanize:'HUMANIZE',vibrato:'VIBRATO',root:'KEY ROOT',scale:'SCALE',gateThreshold:'GATE THRESH',compThreshold:'COMP THRESH',compRatio:'COMP RATIO',compMakeup:'MAKEUP GAIN',eqHighpass:'HIGH-PASS',eqLowMid:'LOW-MID',eqPresence:'PRESENCE',eqAir:'AIR',seqBpm:'SEQ BPM',seqSwing:'SEQ SWING',seqLength:'SEQ LENGTH',seqLoop:'SEQ LOOP'};
  document.querySelectorAll('.right-knob-row [data-knob]').forEach((el,i)=>{
    const id=ids[i];
    el.dataset.control=id;
    el.setAttribute('aria-label','KNOB'+(i+1)+' '+(labels[id]||id));
    const unit=el.closest('.knob-unit');
    const label=unit?.querySelector('.knob-label');
    const output=unit?.querySelector('output');
    if(label)label.textContent='KNOB'+(i+1)+' · '+(labels[id]||id).toUpperCase();
    if(output)output.textContent=$(id)?.value??String(state[id]??'—');
  });
  if(page==='SEQ'){
    $('engine-status').textContent='SEQ · '+Math.round(40+state.seqBpm*(200/127))+' BPM · '+Math.round(state.seqSwing*(75/127))+'% SWING · '+(1+Math.round(state.seqLength*15/127))+' STEPS';
    if(state.running){syncSequence();startSequence();}
  }else{
    if(state.sequencePlaying)stopSequence();
    $('engine-status').textContent=page==='ARP'?'ARP · NOT IMPLEMENTED YET':page+' PAGE · KNOBS 1–4 ASSIGNED';
  }
}
function adjustControl(id,delta){if(id==='feedbackEnabled'){setFeedback(delta>0?!state.feedbackEnabled:!state.feedbackEnabled);return;}
  if(id==='root'||id==='scale'){const el=$(id);const max=id==='root'?11:2;el.value=String((Number(el.value)+Math.sign(delta)+max+1)%(max+1));syncControls();sendCc(id,el.value);return;}
  const el=$(id);if(!el)return;const value=Math.max(0,Math.min(127,Number(el.value)+delta));el.value=String(value);syncControls();sendCc(id,value);
}
function bindUtilityKnobs(){document.querySelectorAll('[data-knob]').forEach(knob=>{
  const id=knob.dataset.knob;if(['retune','flex','humanize','vibrato','inputGain','outputLevel'].includes(id))return;
  let y=0,step=0;knob.addEventListener('pointerdown',e=>{y=e.clientY;step=0;knob.setPointerCapture(e.pointerId);});
  knob.addEventListener('pointermove',e=>{if(!knob.hasPointerCapture(e.pointerId))return;const next=Math.trunc((y-e.clientY)/3);if(next!==step){const d=next-step;step=next;if(id==='presets')loadPreset(selectedPreset+d);else if(id==='select'){selectedParameter=(selectedParameter+d+4)%4;const out=knob.closest('.knob-unit')?.querySelector('output');if(out)out.textContent='KNOB '+(selectedParameter+1);$('engine-status').textContent='SELECTED KNOB '+(selectedParameter+1);}else if(id==='algorithm'){algorithmIndex=(algorithmIndex+d+ALGORITHM_LABELS.length)%ALGORITHM_LABELS.length;const out=knob.closest('.knob-unit')?.querySelector('output');if(out)out.textContent=ALGORITHM_LABELS[algorithmIndex].replace('VOICE ','');$('engine-status').textContent='MODE '+ALGORITHM_LABELS[algorithmIndex]+' · LIVE AUDIO EFFECT';syncWorkletParams();drawTft();}else if(id==='master')adjustControl('outputLevel',d);}});
  knob.addEventListener('click',()=>{if(id==='presets')loadPreset(selectedPreset);else if(id==='select'){const ids=PAGE_KNOBS[state.page]||PAGE_KNOBS.HOME;adjustControl(ids[selectedParameter],1);}else if(id==='algorithm'){$('engine-status').textContent=ALGORITHM_LABELS[algorithmIndex]+' · LIVE AUDIO EFFECT ACTIVE';syncWorkletParams();drawTft();}});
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
const CC = {root:20,scale:21,retune:22,flex:23,humanize:24,vibrato:25,inputGain:27,outputLevel:28,bypass:29,eqHighpass:30,eqLowMid:31,eqPresence:32,eqAir:33,seqBpm:34,seqSwing:35,seqLength:36,seqLoop:37};
const SCALE_MASKS = {0:0xAB5,1:0x5AD,2:0xFFF};
const $ = (id) => document.getElementById(id);
const state = {
  sourceMode:'mic',deviceId:'',running:false,octaveShift:0,targetNote:null,
  retune:24,flex:48,humanize:12,vibrato:0,inputGain:96,outputLevel:100,
  gateThreshold:24,compThreshold:76,compRatio:24,compMakeup:0,eqHighpass:24,eqLowMid:64,eqPresence:64,eqAir:0,
  root:0,scale:0,bypass:false,monitorEnabled:false,feedbackEnabled:false,recording:false,rms:0,monitorRms:0,recordRms:0,peak:0,clipped:false,f0Hz:0,detectedMidi:null,pitchConfidence:0,pitchTargetMidi:null,pitchCents:0,correctionRatio:1,
  seqBpm:50,seqSwing:14,seqLength:127,seqLoop:127,sequencePlaying:false,
  status:'STOPPED',page:'HOME',master:100
};
let audioContext=null,workletNode=null,sourceNode=null,mediaStream=null,fileAudio=null,fileObjectUrl=null,recordDestination=null,mediaRecorder=null,recordChunks=[];
let midiAccess=null,midiOutput=null,midiInputs=[],meterFrame=0,startGeneration=0;
const MIDI_LEARN_COUNT=4;
let midiLearnState=null;
let midiLearnProfiles=loadMidiLearnProfiles();
const keyElements=new Map();
const heldNotes=new Map();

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
  x.fillStyle=state.clipped?'#c44840':'#c47a42';x.fillRect(15,63,Math.min(208,state.rms*620),10);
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
  x.fillStyle='#c47a42';x.font='bold 7px ui-monospace,monospace';x.fillText('MODE '+ALGORITHM_LABELS[algorithmIndex]+' · PITCH SHIFT',14,229);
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
function holdNote(id,note,source){
  heldNotes.delete(id);heldNotes.set(id,{note,source});
  if(source==='ui'&&midiOutput)midiOutput.send([0x90|MIDI_CHANNEL,note,100]);
  updateTarget();
}
function releaseNote(id){
  const entry=heldNotes.get(id);if(!entry)return;
  heldNotes.delete(id);
  if(entry.source==='ui'&&midiOutput)midiOutput.send([0x80|MIDI_CHANNEL,entry.note,0]);
  updateTarget();
}
function releaseAllNotes(){
  for(const id of [...heldNotes.keys()])releaseNote(id);
}
function buildKeybed(){
  const white=$('white-keys'),black=$('black-keys');
  WHITE.forEach(note=>{
    const b=document.createElement('button');b.type='button';b.className='white-key';b.dataset.note=String(note);b.setAttribute('aria-label','Note '+note);
    white.appendChild(b);keyElements.set(note,b);bindKey(b,note);
  });
  BLACK.forEach(([note,pos])=>{
    const b=document.createElement('button');b.type='button';b.className='black-key';b.style.left=pos+'%';b.dataset.note=String(note);b.setAttribute('aria-label','Note '+note);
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
function sendCc(id,value){
  if(!midiOutput||CC[id]===undefined)return;
  const v=id==='scale'?Number(value):Math.max(0,Math.min(127,Math.round(Number(value))));
  midiOutput.send([0xB0|MIDI_CHANNEL,CC[id],v]);
}
function syncWorkletParams(){
  if(!workletNode)return;
  workletNode.port.postMessage({type:'params',version:1,mode:state.targetNote===null?'scale':'target-key',
    activeTargetMidi:state.targetNote,fallbackMode:'scale',rootPc:state.root,scaleMask:SCALE_MASKS[state.scale],
    retune:state.retune,flex:state.flex,humanize:state.humanize,vibrato:state.vibrato,
    inputGain:state.inputGain,outputLevel:state.outputLevel,gateThreshold:state.gateThreshold,compThreshold:state.compThreshold,compRatio:state.compRatio,compMakeup:state.compMakeup,eqHighpass:state.eqHighpass,eqLowMid:state.eqLowMid,eqPresence:state.eqPresence,eqAir:state.eqAir,monitorEnabled:state.monitorEnabled,feedbackEnabled:state.feedbackEnabled,bypass:state.bypass,algorithm:algorithmIndex});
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
  if(!state.running){startAudio();return;}
  if(state.sequencePlaying)stopSequence();else startSequence();
}
function syncControls(){
  ['root','scale','retune','flex','humanize','vibrato','inputGain','outputLevel','gateThreshold','compThreshold','compRatio','compMakeup','eqHighpass','eqLowMid','eqPresence','eqAir','seqBpm','seqSwing','seqLength','seqLoop'].forEach(id=>{
    const el=$(id);if(!el)return;
    state[id]=Number(el.value);
    if(el.tagName==='INPUT'&&$(id+'-value'))$(id+'-value').textContent=el.value;
  });
  drawTft();syncWorkletParams();if(state.page==='SEQ')syncSequence();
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
  startGeneration++;state.running=false;state.sequencePlaying=false;stopMeterLoop();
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
  if(audioContext){const ctx=audioContext;audioContext=null;await ctx.close().catch(()=>{});}
  state.rms=0;state.monitorRms=0;state.recordRms=0;state.peak=0;state.clipped=false;state.f0Hz=0;state.detectedMidi=null;state.pitchConfidence=0;state.pitchTargetMidi=null;state.pitchCents=0;state.monitorEnabled=false;state.feedbackEnabled=false;
  $('feedback-button').setAttribute('aria-pressed','false');$('feedback-button').textContent='DELAY OFF';
  $('monitor-button').setAttribute('aria-pressed','false');$('monitor-button').textContent='MONITOR OFF';
  $('audio-led').classList.remove('on');$('audio-status').textContent='INPUT OFF';
  setStatus('STOPPED');
}
async function loadSharedDspModule(){
  if(!('WebAssembly' in window))throw new Error('Shared DSP WebAssembly is unavailable');
  const response=await fetch(new URL('./fm1-dsp.wasm',import.meta.url));
  if(!response.ok)throw new Error('Shared DSP WebAssembly could not be loaded');
  const module=await WebAssembly.compile(await response.arrayBuffer());
  if(WebAssembly.Module.imports(module).length)throw new Error('Shared DSP module has unresolved host imports');
  return module;
}
async function startAudio(){
  await stopAudio();
  const generation=++startGeneration,selectedFile=$('audio-file').files?.[0];
  if(state.sourceMode==='file'&&!selectedFile){setStatus('NO FILE SELECTED');return;}
  if(!window.isSecureContext){setStatus('HTTPS REQUIRED');return;}
  const Ctx=window.AudioContext||window.webkitAudioContext;
  if(!Ctx){setStatus('WEB AUDIO UNAVAILABLE');return;}
  try{
    audioContext=new Ctx({latencyHint:'interactive'});
    const sharedDspModule=await loadSharedDspModule();
    await audioContext.audioWorklet.addModule(new URL('./worklet/fm1-media-processor.js',import.meta.url));
    if(generation!==startGeneration)throw new DOMException('Start cancelled','AbortError');
    workletNode=new AudioWorkletNode(audioContext,'fm1-media-processor',{numberOfInputs:1,numberOfOutputs:2,outputChannelCount:[1,1],processorOptions:{dspModule:sharedDspModule}});
    workletNode.port.onmessage=e=>{
      if(e.data?.type==='meter'){state.rms=e.data.rms;state.monitorRms=Number.isFinite(e.data.monitorRms)?e.data.monitorRms:0;state.recordRms=Number.isFinite(e.data.recordRms)?e.data.recordRms:0;state.peak=e.data.peak;state.clipped=e.data.clipped;drawTft();}
      if(e.data?.type==='pitch'){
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
      const constraints={audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1,
        ...(state.deviceId?{deviceId:{exact:state.deviceId}}:{})}};
      mediaStream=await navigator.mediaDevices.getUserMedia(constraints);
      if(generation!==startGeneration)throw new DOMException('Start cancelled','AbortError');
      sourceNode=audioContext.createMediaStreamSource(mediaStream);
    }
    sourceNode.connect(workletNode);workletNode.connect(audioContext.destination);
    recordDestination=audioContext.createMediaStreamDestination();workletNode.connect(recordDestination,1,0);
    setMonitor(state.sourceMode==='file');syncWorkletParams();syncSequence();if(state.page==='SEQ')startSequence();await audioContext.resume();
    if(fileAudio)await fileAudio.play();
    if(generation!==startGeneration)throw new DOMException('Start cancelled','AbortError');
    state.running=true;$('start-button').setAttribute('aria-pressed','true');$('start-button').textContent=state.page==='SEQ'?'SEQ STOP':'STOP';$('audio-led').classList.add('on');
    $('audio-status').textContent=state.sourceMode==='file'?'FILE INPUT ACTIVE':'MIC INPUT ACTIVE';
    setStatus(state.sourceMode==='file'?'FILE INPUT':'MIC INPUT');
    if(state.sourceMode==='mic')await refreshInputDevices();
  }catch(error){
    await stopAudio();
    setStatus(error.message?.includes('Shared DSP')?'SHARED DSP UNAVAILABLE':error.name==='NotAllowedError'?'MIC PERMISSION DENIED':error.name==='NotFoundError'?'NO INPUT DEVICE':error.name==='AbortError'?'START CANCELLED':'AUDIO ERROR');
  }
}
function setFeedback(on){
  state.feedbackEnabled=Boolean(on);
  $('feedback-button').setAttribute('aria-pressed',String(state.feedbackEnabled));
  $('feedback-button').textContent=state.feedbackEnabled?'DELAY ON':'DELAY OFF';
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
  state.monitorEnabled=Boolean(on);
  $('monitor-button').setAttribute('aria-pressed',String(state.monitorEnabled));
  $('monitor-button').textContent=state.monitorEnabled?'MONITOR ON':'MONITOR OFF';
  syncWorkletParams();drawTft();
}
function setBypass(on,transmit=true){
  state.bypass=Boolean(on);$('bypass-button').setAttribute('aria-pressed',String(on));
  $('bypass-button').textContent=on?'BYPASS ON':'BYPASS';if(transmit)sendCc('bypass',on?1:0);syncWorkletParams();drawTft();
}
function hasNativeMidiBridge(bridge){
  return bridge?.version===1&&typeof bridge.requestAccess==='function'&&typeof bridge.send==='function'&&typeof bridge.setMessageHandler==='function'&&typeof bridge.setStateChangeHandler==='function';
}
function normalizeMidi1ChannelVoice(bytes){
  let data;
  try{data=Array.from(bytes);}catch{return null;}
  if(data.length<2||data.some(x=>!Number.isInteger(x)||x<0||x>255))return null;
  const status=data[0],kind=status&0xF0;
  if(status<0x80||status>0xEF)return null;
  const expected=(kind===0xC0||kind===0xD0)?2:3;
  if(data.length!==expected||data.slice(1).some(x=>x>0x7F))return null;
  return data;
}
async function createNativeMidiAccess(bridge){
  if(!hasNativeMidiBridge(bridge))return null;
  const descriptors=await bridge.requestAccess({sysex:false});
  const inputs=new Map(),outputs=new Map();
  const makePort=descriptor=>({
    id:String(descriptor.id),profileId:descriptor.profileId?String(descriptor.profileId):'',name:String(descriptor.name||'MIDI device'),
    manufacturer:descriptor.manufacturer||'',type:descriptor.type,
    state:descriptor.state||'connected',onmidimessage:null,
    send:descriptor.type==='output'?bytes=>{
      const data=normalizeMidi1ChannelVoice(bytes);
      if(!data)throw new TypeError('Invalid MIDI 1.0 channel-voice message');
      return bridge.send(String(descriptor.id),data);
    }:undefined
  });
  for(const descriptor of descriptors.inputs||[])inputs.set(String(descriptor.id),makePort({...descriptor,type:'input'}));
  for(const descriptor of descriptors.outputs||[])outputs.set(String(descriptor.id),makePort({...descriptor,type:'output'}));
  const access={inputs,outputs,onstatechange:null,close:()=>bridge.close?.()};
  bridge.setMessageHandler(message=>{
    const port=inputs.get(String(message.portId));
    if(!port||port.state!=='connected'||typeof port.onmidimessage!=='function')return;
    const data=normalizeMidi1ChannelVoice(message.data);
    if(!data)return;
    const receivedTime=Number(message.receivedTime);
    port.onmidimessage({data:Uint8Array.from(data),target:port,currentTarget:port,timeStamp:Number.isFinite(receivedTime)&&receivedTime>=0?receivedTime:0});
  });
  bridge.setStateChangeHandler(change=>{
    const descriptor=change.port||{},map=descriptor.type==='output'?outputs:inputs,key=String(descriptor.id||'');
    if(!key)return;
    let port=map.get(key);
    if(change.action==='disconnected'){
      if(!port)return;
      port.state='disconnected';map.delete(key);
    }else if(change.action==='connected'){
      port=makePort(descriptor);map.set(key,port);
    }else return;
    access.onstatechange?.({port});
  });
  return access;
}
function midiUnavailableMessage(nav,bridge){
  if(hasNativeMidiBridge(bridge)||typeof nav?.requestMIDIAccess==='function')return '';
  const ua=String(nav?.userAgent||'');
  const iosDevice=/iPhone|iPad|iPod/i.test(ua)||(nav?.platform==='MacIntel'&&Number(nav?.maxTouchPoints)>1);
  return iosDevice?'iOS BROWSER · NATIVE MIDI BRIDGE REQUIRED':'WEB MIDI UNAVAILABLE · USE MIDI-CAPABLE BROWSER';
}
async function connectMidi(){
  try{
    if(hasNativeMidiBridge(window.fm1MidiBridge)){
      midiAccess=await createNativeMidiAccess(window.fm1MidiBridge);
    }else{
      if(!navigator.requestMIDIAccess){$('midi-status').textContent=midiUnavailableMessage(navigator,window.fm1MidiBridge);return;}
      midiAccess=await navigator.requestMIDIAccess({sysex:false});
    }
    refreshMidi();midiAccess.onstatechange=refreshMidi;
  }catch(e){$('midi-status').textContent=e.name==='NotAllowedError'?'MIDI PERMISSION DENIED':'MIDI ERROR';}
}
function loadMidiLearnProfiles(){
  try{const parsed=JSON.parse(localStorage.getItem('fm1une-midi-learn-v1')||'{}');return parsed&&typeof parsed==='object'?parsed:{};}catch{return {};}
}
function saveMidiLearnProfiles(){
  try{localStorage.setItem('fm1une-midi-learn-v1',JSON.stringify(midiLearnProfiles));return true;}catch{return false;}
}
function midiInputKey(input){return input?.profileId?'profile:'+input.profileId:input?.name?'name:'+input.name:input?.id?'id:'+input.id:'unknown-midi-input';}
function midiSourceKey(input){return input?.id?'id:'+input.id:midiInputKey(input);}
function midiProfileFor(input){return midiLearnProfiles[midiInputKey(input)]||(input?.name?midiLearnProfiles['name:'+input.name]:null)||null;}
function preferredMidiInput(){return midiInputs.find(x=>/FM.?1|M.?VAVE/i.test(x.name||''))||midiInputs[0];}
function startMidiLearn(){
  if(!midiInputs.length){$('midi-status').textContent='NO MIDI INPUT · CONNECT DEVICE';return;}
  const input=preferredMidiInput(),key=midiInputKey(input);
  midiLearnState={inputKey:key,inputName:input.name||'FM-1 MIDI',controls:[]};
  $('midi-connect').textContent='LEARNING 0/4';
  $('midi-status').textContent='AUTO LEARN · TURN KNOB 1';
}
function captureMidiLearn(event,channel,cc,value){
  if(!midiLearnState||midiInputKey(event.target)!==midiLearnState.inputKey)return false;
  const controls=midiLearnState.controls;
  if(cc>=120)return false; // channel mode messages (All Notes Off etc.) are not knobs
  const existing=controls.findIndex(x=>x.channel===channel&&x.cc===cc);
  if(existing>=0){controls[existing].lastValue=value;return true;}
  if(controls.length>=MIDI_LEARN_COUNT)return false;
  controls.push({channel,cc,lastValue:value});
  const count=controls.length;
  $('midi-connect').textContent='LEARNING '+count+'/4';
  if(count<MIDI_LEARN_COUNT){$('midi-status').textContent='AUTO LEARN · TURN KNOB '+(count+1);return true;}
  midiLearnProfiles[midiLearnState.inputKey]={inputName:midiLearnState.inputName,controls:controls.map(({channel,cc})=>({channel,cc})),learnedAt:new Date().toISOString()};
  const saved=saveMidiLearnProfiles();midiLearnState=null;
  $('midi-connect').textContent='RELEARN KNOBS';
  $('midi-status').textContent=saved?'4 KNOBS LEARNED · PROFILE SAVED':'4 KNOBS LEARNED · SESSION ONLY';
  return true;
}
function applyLearnedMidiControl(event,channel,cc,value){
  const profile=midiProfileFor(event.currentTarget||event.target);
  const index=profile?.controls?.findIndex(x=>x.channel===channel&&x.cc===cc)??-1;
  if(index<0)return false;
  const id=(PAGE_KNOBS[state.page]||PAGE_KNOBS.HOME)[index];if(!id)return false;
  const el=$(id);if(!el)return false;
  const max=id==='root'?11:id==='scale'?2:127;
  const next=Math.max(0,Math.min(max,id==='root'?value%12:id==='scale'?Math.min(2,value):value));
  state[id]=next;el.value=String(next);if($(id+'-value'))$(id+'-value').textContent=String(next);
  syncControls();return true;
}
function refreshMidi(){
  if(!midiAccess)return;
  const previousInputs=midiInputs.slice();
  midiInputs.forEach(i=>{i.onmidimessage=null;});midiInputs=[...midiAccess.inputs.values()];
  midiInputs.forEach(i=>i.onmidimessage=onMidiMessage);
  const activeInputKeys=new Set(midiInputs.map(midiSourceKey));
  for(const input of previousInputs){
    const key=midiSourceKey(input);
    if(activeInputKeys.has(key))continue;
    for(const [noteId,note] of heldNotes){if(note.source==='midi:'+key)releaseNote(noteId);}
  }
  const inputLost=Boolean(midiLearnState&&!midiInputs.some(i=>midiInputKey(i)===midiLearnState.inputKey));
  if(inputLost)midiLearnState=null;
  const outputs=[...midiAccess.outputs.values()];midiOutput=outputs[0]||null;
  $('midi-led').classList.toggle('on',midiInputs.length+outputs.length>0);
  $('midi-status').textContent=inputLost?'MIDI INPUT CHANGED · RESTART LEARN':midiInputs.length+' IN / '+outputs.length+' OUT · NOTE INPUT READY';
  $('midi-connect').textContent=midiInputs.length?(midiProfileFor(preferredMidiInput())?'RELEARN KNOBS':'AUTO LEARN'):'NO MIDI INPUT';
}
function onMidiMessage(event){
  const [status,data1,data2]=event.data,kind=status&0xF0,channel=status&0x0F;
  if(channel!==MIDI_CHANNEL)return;
  const sourceKey=midiSourceKey(event.currentTarget||event.target);
  if(kind===0x90&&data2>0){holdNote('midi:'+sourceKey+':'+channel+':'+data1,data1,'midi:'+sourceKey);return;}
  if(kind===0x80||(kind===0x90&&data2===0)){releaseNote('midi:'+sourceKey+':'+channel+':'+data1);return;}
  if(kind===0xB0){
    // Channel-mode messages are never continuous controls, including stale saved profiles.
    if(data1>=120)return;
    if(captureMidiLearn(event,channel,data1,data2))return;
    if(applyLearnedMidiControl(event,channel,data1,data2))return;
    const pair=Object.entries(CC).find(([,cc])=>cc===data1);if(!pair)return;
    const [id]=pair;if(id==='bypass'){setBypass(data2>0,false);return;}
    const el=$(id);if(!el)return;
    const value=id==='root'?data2%12:id==='scale'?Math.min(2,data2):data2;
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
      if(!['retune','flex','humanize','vibrato','inputGain','outputLevel','root','scale','gateThreshold','compThreshold','compRatio','compMakeup','eqHighpass','eqLowMid','eqPresence','eqAir','seqBpm','seqSwing','seqLength','seqLoop'].includes(id))return;
      const max=id==='root'?11:id==='scale'?2:127;
      const value=Math.max(0,Math.min(max,Math.round(startValue+(startY-e.clientY))));
      state[id]=value;$(id).value=String(value);if($(id+'-value'))$(id+'-value').textContent=value;
      const indicator=knob.querySelector('i');if(indicator)indicator.style.transform='rotate('+(-135+value/max*270)+'deg)';
      const visibleOutput=knob.closest('.knob-unit')?.querySelector('output');if(visibleOutput)visibleOutput.textContent=String(value);
      sendCc(id,value);syncControls();
    });
  });
}
function bindUi(){
  $('source-mode').addEventListener('change',e=>{state.sourceMode=e.target.value;$('source-mode').closest('.media-strip').dataset.sourceMode=state.sourceMode;if(state.running)startAudio();});
  $('mic-device').addEventListener('change',e=>{state.deviceId=e.target.value;if(state.running)startAudio();});
  $('start-button').addEventListener('click',()=>{if(state.page==='SEQ'){toggleSequence();return;}state.running?stopAudio():startAudio();});
  $('record-button').addEventListener('click',()=>state.recording?stopRecording():startRecording());
  $('monitor-button').addEventListener('click',()=>setMonitor(!state.monitorEnabled));
  $('feedback-button').addEventListener('click',()=>setFeedback(!state.feedbackEnabled));
  $('bypass-button').addEventListener('click',()=>setBypass(!state.bypass));
  $('midi-connect').addEventListener('click',()=>{if(!midiAccess){connectMidi();return;}startMidiLearn();});
  ['root','scale','retune','flex','humanize','vibrato','inputGain','outputLevel','gateThreshold','compThreshold','compRatio','compMakeup','seqBpm','seqSwing','seqLength','seqLoop'].forEach(id=>$(id).addEventListener('input',()=>{syncControls();sendCc(id,$(id).value);}));
  $('oct-down').addEventListener('click',()=>{state.octaveShift=Math.max(-2,state.octaveShift-1);updateTarget();});
  $('oct-up').addEventListener('click',()=>{state.octaveShift=Math.min(2,state.octaveShift+1);updateTarget();});
  document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>{
    setPage(b.dataset.page);
  }));
  $('save-button').addEventListener('click',saveUserPreset);
  window.addEventListener('blur',releaseAllNotes);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){releaseAllNotes();stopAudio();}});
  window.addEventListener('pagehide',()=>{releaseAllNotes();stopAudio();});
}
buildKeybed();bindKnobs();bindUtilityKnobs();bindUi();syncControls();setPage('HOME');loadPreset(0);fit();drawTft();
addEventListener('resize',fit);addEventListener('orientationchange',fit);

// Opt-in diagnostics use the actual FM1UNE worklet and a read-only live-app snapshot.
if(new URLSearchParams(window.location.search).has('diag')){
  import('./fm1-diag-console.js').then(({Fm1DiagnosticConsole})=>{
    const diag=new Fm1DiagnosticConsole({
      controller:{
        getSnapshot:()=>({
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
          monitorRms:state.monitorRms,
          recordRms:state.recordRms,
          outputRoute:'ios-system-managed'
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
  }).catch(error=>console.error('FM1UNE diagnostics failed to load',error));
}
