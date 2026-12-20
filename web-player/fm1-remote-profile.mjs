/* RemoteFM1 input profile for FM1UNE.
 * This is an opt-in proposed mapping, not a verified stock-firmware contract.
 * It deliberately does not own MIDI ports or audio; app.js retains the single
 * browser/native MIDI transport and routes decoded events into the existing UI.
 */
export const REMOTEFM1_BUTTONS = Object.freeze([
  'OCT-', 'OCT+', 'FX', 'SEL', 'ENV', 'LFO', 'EDIT',
  'GLO', 'HOME', 'SAVE', 'ARP', 'SEQ', 'PLAY/STOP'
]);
export const REMOTEFM1_BUTTON_ACTIONS = Object.freeze({
  'OCT-': 'octave-down', 'OCT+': 'octave-up', FX: 'FX', SEL: 'NOTES',
  ENV: 'ENV', LFO: 'VIBE', EDIT: 'FORM', GLO: 'GLO', HOME: 'HOME',
  SAVE: 'save', ARP: 'HARM', SEQ: 'SEQ', 'PLAY/STOP': 'transport'
});
export const REMOTEFM1_ENCODERS = Object.freeze([
  'select', 'algorithm', 'presets', 'k1', 'k2', 'k3', 'k4'
]);

export function getRemoteFm1TransportIntent({ sequencePlaying = false, audioRunning = false, workletAvailable = false } = {}) {
  if (sequencePlaying) return 'stop';
  if (!audioRunning || !workletAvailable) return 'needs-audio';
  return 'start';
}

export function createRemoteFm1DecoderState() {
  return { master: [0, 0] };
}

export function resetRemoteFm1DecoderState(state) {
  if (!state || !Array.isArray(state.master)) return;
  state.master[0] = 0;
  state.master[1] = 0;
}

const integer7 = value => Number.isInteger(value) && value >= 0 && value <= 127;

/** Decode only the proposed RemoteFM1 channels; return null for unrelated MIDI. */
export function decodeRemoteFm1Message(data, state = {}) {
  if (!data || data.length < 3) return null;
  const status = Number(data[0]) & 0xff;
  const command = status & 0xf0;
  const channel = (status & 0x0f) + 1;
  const number = Number(data[1]);
  const value = Number(data[2]);
  if (!integer7(number) || !integer7(value)) return null;

  if ((command === 0x90 || command === 0x80) && channel === 16) {
    const key = number - 53;
    if (key < 0 || key > 26) return null;
    return { type: 'key', on: command === 0x90 && value > 0, note: number, velocity: value, key, channel };
  }
  if ((command === 0x90 || command === 0x80) && channel === 15) {
    const button = REMOTEFM1_BUTTONS[number];
    if (!button) return null;
    return { type: 'button', on: command === 0x90 && value > 0, button, index: number, channel };
  }
  if (command === 0xb0 && channel === 15 && number >= 16 && number <= 22) {
    const index = number - 16;
    return { type: 'encoder', encoder: REMOTEFM1_ENCODERS[index], index, delta: value - 64, raw: value, channel };
  }
  if (command === 0xb0 && channel === 15 && (number === 7 || number === 39)) {
    const pair = state.master || (state.master = [0, 0]);
    pair[number === 7 ? 0 : 1] = value;
    return { type: 'master', value: (pair[0] * 128 + pair[1]) / 16383, channel };
  }
  return null;
}
