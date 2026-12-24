import test from 'node:test';
import assert from 'node:assert/strict';
import { createRemoteFm1DecoderState, resetRemoteFm1DecoderState, decodeRemoteFm1Message, getRemoteFm1TransportIntent, REMOTEFM1_BUTTONS, REMOTEFM1_BUTTON_ACTIONS, REMOTEFM1_ENCODERS } from '../fm1-remote-profile.mjs';

test('RemoteFM1 exposes exactly 27 musical key notes with Note On and Note Off', () => {
  const state = {};
  for (let index = 0; index < 27; index++) {
    const note = 53 + index;
    assert.deepEqual(decodeRemoteFm1Message([0x9f, note, 96], state),
      { type: 'key', on: true, note, velocity: 96, key: index, channel: 16 });
    assert.deepEqual(decodeRemoteFm1Message([0x8f, note, 0], state),
      { type: 'key', on: false, note, velocity: 0, key: index, channel: 16 });
    assert.deepEqual(decodeRemoteFm1Message([0x9f, note, 0], state),
      { type: 'key', on: false, note, velocity: 0, key: index, channel: 16 });
  }
  assert.equal(decodeRemoteFm1Message([0x9f, 52, 100], state), null);
  assert.equal(decodeRemoteFm1Message([0x9f, 80, 100], state), null);
});

test('RemoteFM1 button map has 13 defined controls and handles press/release', () => {
  assert.equal(REMOTEFM1_BUTTONS.length, 13);
  assert.deepEqual(REMOTEFM1_BUTTON_ACTIONS, {
    'OCT-':'octave-down','OCT+':'octave-up',FX:'FX',SEL:'NOTES',ENV:'ENV',LFO:'VIBE',EDIT:'FORM',GLO:'GLO',HOME:'HOME',SAVE:'save',ARP:'HARM',SEQ:'SEQ','PLAY/STOP':'transport'
  });
  for (let index = 0; index < REMOTEFM1_BUTTONS.length; index++) {
    const name = REMOTEFM1_BUTTONS[index];
    assert.deepEqual(decodeRemoteFm1Message([0x9e, index, 127]),
      { type: 'button', on: true, button: name, index, channel: 15 });
    assert.deepEqual(decodeRemoteFm1Message([0x8e, index, 0]),
      { type: 'button', on: false, button: name, index, channel: 15 });
  }
  assert.equal(decodeRemoteFm1Message([0x9e, 13, 127]), null, 'REC is not part of the defined physical button map');
});

test('all seven encoder CCs preserve signed multi-detent relative deltas', () => {
  assert.equal(REMOTEFM1_ENCODERS.length, 7);
  for (let index = 0; index < 7; index++) {
    const positive = decodeRemoteFm1Message([0xbe, 16 + index, 67]);
    assert.equal(positive.encoder, REMOTEFM1_ENCODERS[index]);
    assert.equal(positive.delta, 3);
    const negative = decodeRemoteFm1Message([0xbe, 16 + index, 60]);
    assert.equal(negative.delta, -4);
  }
  assert.equal(decodeRemoteFm1Message([0xbe, 16, 64]).delta, 0);
});

test('MASTER high/low CC pair is channel-15 scoped and accumulates 14-bit value', () => {
  const state = {};
  assert.equal(decodeRemoteFm1Message([0xbe, 7, 64], state).value, 8192 / 16383);
  assert.equal(decodeRemoteFm1Message([0xbe, 39, 0], state).value, 8192 / 16383);
  assert.equal(decodeRemoteFm1Message([0xb0, 7, 64], state), null);
});

test('unrelated stock MIDI channels and malformed data are not consumed', () => {
  assert.equal(decodeRemoteFm1Message([0x90, 60, 100]), null);
  assert.equal(decodeRemoteFm1Message([0x9f, 60]), null);
  assert.equal(decodeRemoteFm1Message([0x9f, 128, 100]), null);
});


test('persistent app decoder state accumulates MASTER frames and resets on lifecycle changes', () => {
  const state = createRemoteFm1DecoderState();
  const first = decodeRemoteFm1Message([0xbe, 7, 64], state);
  const second = decodeRemoteFm1Message([0xbe, 39, 0], state);
  assert.equal(first.value, 8192 / 16383);
  assert.equal(second.value, 8192 / 16383);
  resetRemoteFm1DecoderState(state);
  assert.deepEqual(state.master, [0, 0]);
  const afterReset = decodeRemoteFm1Message([0xbe, 39, 127], state);
  assert.equal(afterReset.value, 127 / 16383);
});


test('RemoteFM1 PLAY/STOP controls the sequencer independently of audio transport', () => {
  assert.equal(getRemoteFm1TransportIntent({ sequencePlaying: true, audioRunning: true, workletAvailable: true }), 'stop');
  assert.equal(getRemoteFm1TransportIntent({ sequencePlaying: false, audioRunning: true, workletAvailable: true }), 'start');
  assert.equal(getRemoteFm1TransportIntent({ sequencePlaying: false, audioRunning: false, workletAvailable: false }), 'needs-audio');
  assert.equal(getRemoteFm1TransportIntent({ sequencePlaying: false, audioRunning: true, workletAvailable: false }), 'needs-audio');
});
