import test from 'node:test';
import assert from 'node:assert/strict';
import { Fm1MidiAdapter, decodeFm1Message, platformInfo } from '../fm1-midi-adapter.mjs';

function port(id, name, type='input') {
  return { id, name, type, state:'connected', onmidimessage:null, sent:[], send(bytes){this.sent.push(bytes);} };
}
function midiAccess(inputs=[], outputs=[]) {
  return {
    inputs:new Map(inputs.map(p=>[p.id,p])),
    outputs:new Map(outputs.map(p=>[p.id,p])),
    onstatechange:null
  };
}
function storage(seed={}) {
  const values=new Map([['fm1une.fm1link.v1', JSON.stringify(seed)]]);
  return { getItem:k=>values.get(k)||null, setItem:(k,v)=>values.set(k,v) };
}

test('stock profile keeps channel 15/16 notes as ordinary MIDI notes', () => {
  const a=decodeFm1Message([0x9f,60,100], {profile:'stock'});
  assert.deepEqual(a,{type:'note',on:true,note:60,vel:100,ch:16});
  const b=decodeFm1Message([0x9e,12,100], {profile:'stock'});
  assert.equal(b.type,'note'); assert.equal(b.ch,15);
});
test('RemoteFM1 profile decodes 27 keys, buttons, relative encoders and master', () => {
  const cfg={profile:'remotefm1',mode:'rel64',encoders:['select','algorithm','presets','k1','k2','k3','k4']};
  assert.deepEqual(decodeFm1Message([0x9f,53,90],cfg),{type:'key',on:true,note:53,vel:90,k:0,ch:16});
  assert.equal(decodeFm1Message([0x9e,13,127],cfg).name,'REC');
  assert.equal(decodeFm1Message([0xbe,16,66],cfg).delta,2);
  const state={};
  decodeFm1Message([0xbf,7,64],cfg,state);
  assert.equal(decodeFm1Message([0xbf,39,0],cfg,state).value,8192/16383);
});
test('MIDI learn maps stock absolute CC to encoder deltas', () => {
  const cfg={profile:'stock',learned:[{src:'cc',ch:1,num:74,name:'k2',mode:'abs'}]};
  const state={};
  assert.equal(decodeFm1Message([0xb0,74,40],cfg,state).delta,0);
  assert.equal(decodeFm1Message([0xb0,74,47],cfg,state).delta,7);
});
test('input auto-selects only a single FM-1 and never silently switches after choice', async () => {
  const i1=port('usb-1','M-VAVE FM-1'), i2=port('ble-1','FM-1 BLE');
  const access=midiAccess([i1],[ ]);
  const nav={requestMIDIAccess:async()=>access,userAgent:'Chrome/120',maxTouchPoints:0};
  const a=new Fm1MidiAdapter({navigator:nav,storage:storage()});
  await a.connect();
  assert.equal(a.cfg.inputId,'usb-1');
  access.inputs.set(i2.id,i2); a.refresh();
  assert.equal(a.input,i1);
  a.selectInput('ble-1');
  assert.equal(a.input,i2);
  a.selectInput('');
  access.inputs.set('usb-2',port('usb-2','M-VAVE FM-1')); a.refresh();
  assert.equal(a.input,null);
  assert.equal(a.cfg.inputChosen,true);
});
test('input disconnect callback is scoped to the selected port and exact ID rebinds', async () => {
  const i=port('usb-1','M-VAVE FM-1'); const access=midiAccess([i],[]);
  const disconnected=[];
  const a=new Fm1MidiAdapter({navigator:{requestMIDIAccess:async()=>access},storage:storage(),onInputDisconnect:id=>disconnected.push(id)});
  await a.connect();
  i.state='disconnected'; a.refresh();
  assert.equal(a.input,null); assert.deepEqual(disconnected,['usb-1']);
  i.state='connected'; a.refresh();
  assert.equal(a.input,i); assert.equal(disconnected.length,1);
});
test('output Note Off uses the port and channel captured at Note On', async () => {
  const out1=port('out-1','FM-1 USB','output'), out2=port('out-2','FM-1 BLE','output');
  const access=midiAccess([],[out1,out2]);
  const a=new Fm1MidiAdapter({navigator:{requestMIDIAccess:async()=>access},storage:storage()});
  await a.connect(); assert.equal(a.selectOutput('out-1'),true);
  const token=a.sendNoteOn(4,67,100,'test');
  assert.ok(token);
  a.selectOutput('out-2');
  assert.equal(a.sendNoteOff(token),true);
  assert.deepEqual(out1.sent,[[0x93,67,100],[0x83,67,0]]);
  assert.deepEqual(out2.sent,[]);
});
test('iOS platform hints do not claim a rendering engine or Web MIDI support',()=>{
  assert.deepEqual(platformInfo('Mozilla/5.0 (iPhone) Safari/605.1',1),{os:'ios',browser:'safari-ios',engine:'unknown'});
});

test('selected output disconnect is detected and clears only its captured routes', async () => {
  const out=port('fm1-out','M-VAVE FM-1','output'), access=midiAccess([],[out]), disconnected=[];
  const a=new Fm1MidiAdapter({navigator:{requestMIDIAccess:async()=>access},storage:storage(),onOutputDisconnect:id=>disconnected.push(id)});
  await a.connect(); a.selectOutput('fm1-out');
  const token=a.sendNoteOn(1,60,100,'test'); assert.ok(token);
  out.state='disconnected'; a.refresh();
  assert.deepEqual(disconnected,['fm1-out']);
  assert.equal(a.sendNoteOff(token),false);
  assert.equal(a.outputNotes.size,0);
});


test('iOS Web MIDI host bridge is accepted when requestMIDIAccess is injected', async () => {
  const output = port('fm1-ios-out', 'M-VAVE FM-1', 'output');
  const access = midiAccess([], [output]);
  const nav = {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 Version/27.3 Mobile/15E148 Safari/604.1',
    maxTouchPoints: 5,
    requestMIDIAccess: async () => access
  };
  const a = new Fm1MidiAdapter({ navigator: nav, storage: storage() });
  const result = await a.connect();
  assert.equal(result.ok, true, 'the adapter uses the host-provided MIDI API rather than rejecting iOS by user-agent');
  assert.equal(a.selectOutput('fm1-ios-out'), true);
  const token = a.sendNoteOn(1, 60, 100, 'ios-host-test');
  assert.ok(token);
  assert.equal(a.sendNoteOff(token), true);
  assert.deepEqual(output.sent, [[0x90, 60, 100], [0x80, 60, 0]]);
});


test('RemoteFM1 MASTER CC pair is channel-15 scoped', () => {
  const cfg = { profile: 'remotefm1', mode: 'rel64' };
  const state = {};
  const wrongChannel = decodeFm1Message([0xb0, 7, 64], cfg, state);
  assert.deepEqual(wrongChannel, { type: 'other', status: 0xb0 });
  decodeFm1Message([0xbe, 7, 64], cfg, state);
  const master = decodeFm1Message([0xbe, 39, 0], cfg, state);
  assert.equal(master.type, 'master');
  assert.equal(master.ch, 15);
  assert.equal(master.value, 8192 / 16383);
});
