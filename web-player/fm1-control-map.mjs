/* FM-1 surface contract for the extended pitch/voice parameters. Values are
 * semantic parameter IDs; the host and firmware adapters own their conversions. */
export const FM1_CONTROL_SURFACE = Object.freeze({
  ALGORITHM: Object.freeze({ action: 'toggle', parameter: 'pitch.profile', values: ['smooth', 'edge'] }),
  OCT_DOWN: Object.freeze({ action: 'step', parameter: 'voice.transpose_st', delta: -1, min: -12, max: 12 }),
  OCT_UP: Object.freeze({ action: 'step', parameter: 'voice.transpose_st', delta: 1, min: -12, max: 12 }),
  GLO: Object.freeze([
    'pitch.source_range',
    'pitch.tracking',
    'pitch.detune_cents',
    'pitch.octave_link'
  ]),
  FORM: Object.freeze([
    'voice.transpose_st',
    'voice.formant_shift_st',
    'voice.tract_length_pct',
    'voice.tone_link'
  ]),
  FX: Object.freeze(['engine.latency_mode']),
  VIBE: Object.freeze([
    'vibrato.depth_st',
    'vibrato.onset_delay_ms',
    'vibrato.onset_rate_ms',
    'vibrato.keep_natural'
  ]),
  NOTES: Object.freeze(['pitch.bypass_mask', 'pitch.midi_target']),
  HARM: Object.freeze(['harmony.active_voices', 'harmony.voices[0].interval_st', 'harmony.voices[0].level', 'harmony.voices[0].pan'])
});

export function decodeFm1Encoder(parameter, rawValue) {
  const value = Math.max(0, Math.min(127, Math.round(Number(rawValue) || 0)));
  switch (parameter) {
    case 'engine.latency_mode': return ['live','low','quality'][Math.min(2,Math.round(value*2/127))];
    case 'pitch.source_range': return ['high_voice', 'mid_voice', 'low_voice', 'instrument'][Math.min(3, Math.round(value * 3 / 127))];
    case 'pitch.tracking': return Math.round(value * 100 / 127);
    case 'pitch.detune_cents': return Math.max(-100, Math.min(100, Math.round((value - 64) * 100 / 63)));
    case 'pitch.octave_link': return value >= 64;
    case 'voice.transpose_st': return Math.round((value - 64) * 12 / 63);
    case 'voice.formant_shift_st': return Math.round((value - 64) * 12 / 63);
    case 'voice.tract_length_pct': return Math.round(50 + value * 140 / 127);
    case 'voice.tone_link': return value >= 64;
    case 'vibrato.depth_st': return (value - 64) * 12 / 63;
    case 'vibrato.onset_delay_ms': return Math.round(value * 2000 / 127);
    case 'vibrato.onset_rate_ms': return Math.round(value * 2000 / 127);
    case 'vibrato.keep_natural': return value >= 64;
    case 'pitch.bypass_mask': return Math.round(value * 4095 / 127);
    case 'pitch.midi_target': return value >= 64;
    default: return value;
  }
}
