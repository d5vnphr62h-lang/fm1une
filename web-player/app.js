(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const cc = {retune:22, flex:23, humanize:24, vibrato:25, inputGain:27, outputLevel:28, root:20, scale:21};
  const scaleValues = {0:0,1:1,2:2};
  const MIDI_CHANNEL = 0;
  let midiAccess = null, midiOutput = null, boundInputs = [];
  let audioContext = null, analyser = null, micStream = null, meterFrame = 0, meterStarting = false;
  let lastInbound = new Map();
  const keyboardNotes = Array.from({length:27},(_,i)=>48+i);

  function midiSend(controller,value){
    if (!midiOutput) return;
    midiOutput.send([0xB0 | MIDI_CHANNEL,controller,Math.max(0,Math.min(127,Math.round(value)))]);
  }
  function updateReadouts(){
    $('keyReadout').textContent = names[Number($('root').value)];
    $('scaleReadout').textContent = $('scale').selectedOptions[0].text.toUpperCase();
    $('modeLabel').textContent = names[Number($('root').value)]+' / '+$('scale').selectedOptions[0].text.toUpperCase();
  }
  function sendControl(id,value){
    updateReadouts();
    if(cc[id]!==undefined) midiSend(cc[id], id==='scale'?scaleValues[value]:Number(value));
  }
  Object.keys(cc).forEach(id=>{
    const el=$(id);
    el.addEventListener('input',()=>{
      if(el.tagName==='INPUT') el.nextElementSibling.value=el.value;
      sendControl(id,el.value);
    });
    el.addEventListener('change',()=>sendControl(id,el.value));
  });
  $('bypass').addEventListener('click',()=>{
    const on=$('bypass').getAttribute('aria-pressed')!=='true';
    $('bypass').setAttribute('aria-pressed',String(on));
    $('bypass').textContent='BYPASS: '+(on?'ON':'OFF');
    midiSend(29,on?1:0);
  });

  function renderKeyboard(){
    const board=$('keyboard');
    keyboardNotes.forEach((note,index)=>{
      const key=document.createElement('button'), pc=note%12;
      key.type='button';
      key.className='key '+([1,3,6,8,10].includes(pc)?'black':'');
      key.title='MIDI note '+note+' ('+names[pc]+')';
      key.textContent=[0,5,10,15,20,25].includes(index)?names[pc]:'';
      key.addEventListener('click',()=>{
        board.querySelectorAll('.key.active').forEach(k=>k.classList.remove('active'));
        key.classList.add('active');
        /* Visual selection only: do not mutate global key/root CC implicitly. */
        $('noteReadout').textContent=names[pc];
      });
      board.appendChild(key);
    });
  }

  function onMidiMessage(event){
    const [status,data1,data2]=event.data;
    if((status&0xF0)!==0xB0 || (status&0x0F)!==MIDI_CHANNEL) return;
    const map=Object.entries(cc).find(([,number])=>number===data1);
    if(!map) return;
    const [id]=map;
    if(lastInbound.get(data1)===data2) return;
    lastInbound.set(data1,data2);
    const el=$(id);
    if(!el) return;
    const value=id==='scale'?(data2<=0?0:data2===1?1:2):data2;
    el.value=String(value);
    if(el.tagName==='INPUT') el.nextElementSibling.value=String(value);
    updateReadouts();
  }
  function setMidiStatus(ok,text){
    $('midiLed').classList.toggle('on',ok);
    $('midiStatus').textContent=text;
  }
  function refreshMidiPorts(){
    if(!midiAccess) return;
    boundInputs.forEach(input=>{if(input.onmidimessage===onMidiMessage)input.onmidimessage=null;});
    boundInputs=[];
    const inputs=[...midiAccess.inputs.values()], outputs=[...midiAccess.outputs.values()];
    inputs.forEach(input=>{input.onmidimessage=onMidiMessage;boundInputs.push(input);});
    midiOutput=outputs[0]||null;
    lastInbound.clear();
    if(inputs.length===0 && outputs.length===0){
      midiOutput=null; setMidiStatus(false,'NO MIDI PORTS'); $('midiButton').textContent='CONNECT MIDI'; return;
    }
    setMidiStatus(true,inputs.length+' IN / '+outputs.length+' OUT · CH 1');
    $('midiButton').textContent='MIDI CONNECTED';
  }
  async function connectMidi(){
    if(!navigator.requestMIDIAccess){setMidiStatus(false,'WEB MIDI UNAVAILABLE');return;}
    try{
      midiAccess=await navigator.requestMIDIAccess({sysex:false});
      refreshMidiPorts();
      midiAccess.onstatechange=refreshMidiPorts;
      if(midiOutput){
        Object.keys(cc).forEach(id=>midiSend(cc[id],id==='scale'?scaleValues[$(id).value]:Number($(id).value)));
        midiSend(29,$('bypass').getAttribute('aria-pressed')==='true'?1:0);
      }
    }catch(error){setMidiStatus(false,error.name==='NotAllowedError'?'MIDI PERMISSION DENIED':'MIDI ERROR');}
  }
  $('midiButton').addEventListener('click',connectMidi);

  function stopMeter(){
    if(meterFrame){cancelAnimationFrame(meterFrame);meterFrame=0;}
    if(micStream){micStream.getTracks().forEach(track=>track.stop());micStream=null;}
    analyser=null;
    if(audioContext){const ctx=audioContext;audioContext=null;ctx.close().catch(()=>{});}
    $('levelBar').style.width='0%';
    $('audioLed').classList.remove('on');
    $('audioStatus').textContent='MIC OFF';
    $('micButton').textContent='ENABLE MIC METER';
  }
  async function startMeter(){
    if(audioContext || meterStarting) return;
    if(!navigator.mediaDevices?.getUserMedia){$('audioStatus').textContent='MIC API UNAVAILABLE';return;}
    meterStarting=true; $('micButton').disabled=true;
    try{
      micStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
      audioContext=new AudioContext();
      await audioContext.resume();
      analyser=audioContext.createAnalyser(); analyser.fftSize=1024;
      audioContext.createMediaStreamSource(micStream).connect(analyser);
      const samples=new Uint8Array(analyser.fftSize);
      const tick=()=>{
        if(!analyser)return;
        analyser.getByteTimeDomainData(samples);
        let sum=0; for(const sample of samples){const x=(sample-128)/128;sum+=x*x;}
        $('levelBar').style.width=Math.min(100,Math.sqrt(sum/samples.length)*280)+'%';
        meterFrame=requestAnimationFrame(tick);
      };
      tick(); $('audioLed').classList.add('on');
      $('audioStatus').textContent='MIC METER ACTIVE'; $('micButton').textContent='STOP MIC METER';
    }catch(error){
      stopMeter();
      $('audioStatus').textContent=error.name==='NotAllowedError'?'MIC PERMISSION DENIED':'MIC ERROR';
    }finally{meterStarting=false;$('micButton').disabled=false;}
  }
  $('micButton').addEventListener('click',()=>{if(audioContext)stopMeter();else startMeter();});
  window.addEventListener('beforeunload',()=>{
    stopMeter();
    boundInputs.forEach(input=>{if(input.onmidimessage===onMidiMessage)input.onmidimessage=null;});
    if(midiAccess)midiAccess.onstatechange=null;
  });
  renderKeyboard(); updateReadouts();
})();
