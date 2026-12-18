(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const cc = {retune:22, flex:23, humanize:24, vibrato:25, inputGain:27, outputLevel:28, root:20, scale:21};
  const scaleValues = {0:0,1:1,2:2};
  let midiAccess = null;
  let midiOutput = null;
  let audioContext = null;
  let analyser = null;
  let micStream = null;
  let meterFrame = 0;
  let lastInbound = new Map();
  const keyboardNotes = Array.from({length:27},(_,i)=>48+i);

  function midiSend(controller,value){
    if (!midiOutput) return;
    midiOutput.send([0xB0,controller,Math.max(0,Math.min(127,Math.round(value)))]);
  }
  function updateReadouts(){
    $('keyReadout').textContent = names[Number($('root').value)];
    $('scaleReadout').textContent = $('scale').selectedOptions[0].text.toUpperCase();
    $('modeLabel').textContent = `${names[Number($('root').value)]} / ${$('scale').selectedOptions[0].text.toUpperCase()}`;
  }
  function sendControl(id,value){
    if(id==='root') $('keyReadout').textContent=names[Number(value)];
    if(id==='scale') $('scaleReadout').textContent=$('scale').selectedOptions[0].text.toUpperCase();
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
    $('bypass').textContent=`BYPASS: ${on?'ON':'OFF'}`;
    midiSend(29,on?1:0);
  });

  function renderKeyboard(){
    const board=$('keyboard');
    keyboardNotes.forEach((note,index)=>{
      const key=document.createElement('button');
      const pc=note%12;
      key.type='button';
      key.className=`key ${[1,3,6,8,10].includes(pc)?'black':''}`;
      key.title=`MIDI note ${note} (${names[pc]})`;
      key.textContent=[0,5,10,15,20,25].includes(index)?names[pc]:'';
      key.addEventListener('click',()=>{
        board.querySelectorAll('.key.active').forEach(k=>k.classList.remove('active'));
        key.classList.add('active');
        midiSend(20,pc);
        $('noteReadout').textContent=names[pc];
      });
      board.appendChild(key);
    });
  }

  function onMidiMessage(event){
    const [status,data1,data2]=event.data;
    if((status&0xF0)!==0xB0) return;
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
    // Incoming host state updates UI only; deliberately do not echo it to MIDI output.
  }
  function setMidiStatus(ok,text){
    $('midiLed').classList.toggle('on',ok);
    $('midiStatus').textContent=text;
  }
  async function connectMidi(){
    if(!navigator.requestMIDIAccess){setMidiStatus(false,'WEB MIDI UNAVAILABLE');return;}
    try{
      midiAccess=await navigator.requestMIDIAccess({sysex:false});
      const inputs=[...midiAccess.inputs.values()];
      const outputs=[...midiAccess.outputs.values()];
      inputs.forEach(input=>input.onmidimessage=onMidiMessage);
      midiOutput=outputs[0]||null;
      setMidiStatus(true,`${inputs.length} IN / ${outputs.length} OUT`);
      midiAccess.onstatechange=()=>{
        const ins=[...midiAccess.inputs.values()]; const outs=[...midiAccess.outputs.values()];
        ins.forEach(input=>input.onmidimessage=onMidiMessage); midiOutput=outs[0]||null;
        setMidiStatus(true,`${ins.length} IN / ${outs.length} OUT`);
      };
      $('midiButton').textContent='MIDI CONNECTED';
      // Initial snapshot: send current UI state to the first selected output.
      Object.keys(cc).forEach(id=>midiSend(cc[id],id==='scale'?scaleValues[$(id).value]:Number($(id).value)));
    }catch(error){setMidiStatus(false,error.name==='NotAllowedError'?'MIDI PERMISSION DENIED':'MIDI ERROR');}
  }
  $('midiButton').addEventListener('click',connectMidi);

  async function startMeter(){
    if(!navigator.mediaDevices?.getUserMedia){$('audioStatus').textContent='MIC API UNAVAILABLE';return;}
    try{
      micStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
      audioContext=new AudioContext();
      analyser=audioContext.createAnalyser(); analyser.fftSize=1024;
      audioContext.createMediaStreamSource(micStream).connect(analyser);
      const samples=new Uint8Array(analyser.fftSize);
      const tick=()=>{
        if(!analyser)return;
        analyser.getByteTimeDomainData(samples);
        let sum=0; for(const sample of samples){const x=(sample-128)/128;sum+=x*x;}
        const rms=Math.sqrt(sum/samples.length);
        $('levelBar').style.width=`${Math.min(100,rms*280)}%`;
        meterFrame=requestAnimationFrame(tick);
      };
      tick(); $('audioLed').classList.add('on'); $('audioStatus').textContent='MIC METER ACTIVE'; $('micButton').textContent='MIC METER ACTIVE';
    }catch(error){$('audioStatus').textContent='MIC PERMISSION DENIED';}
  }
  $('micButton').addEventListener('click',startMeter);
  window.addEventListener('beforeunload',()=>{
    cancelAnimationFrame(meterFrame); micStream?.getTracks().forEach(track=>track.stop()); audioContext?.close();
  });
  renderKeyboard(); updateReadouts();
})();
