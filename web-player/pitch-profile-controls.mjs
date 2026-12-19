const INPUT_TYPES = new Set(['high_voice', 'mid_voice', 'low_voice', 'instrument']);
const MODES = new Set(['smooth', 'edge']);
const LATENCY = new Set(['live', 'low', 'quality']);

const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
const bool = (value, fallback = false) => typeof value === 'boolean' ? value : fallback;

export function sanitizeExtendedVoiceParams(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const mode = MODES.has(source['pitch.profile']) ? source['pitch.profile'] : 'smooth';
  const voices = Array.isArray(source['harmony.voices']) ? source['harmony.voices'] : [];
  return {
    'pitch.profile': mode,
    'pitch.source_range': INPUT_TYPES.has(source['pitch.source_range']) ? source['pitch.source_range'] : 'mid_voice',
    'pitch.tracking': Math.round(clamp(source['pitch.tracking'], 0, 100, 50)),
    'pitch.detune_cents': clamp(source['pitch.detune_cents'], -100, 100, 0),
    'pitch.octave_link': bool(source['pitch.octave_link'], true),
    'pitch.bypass_mask': Math.trunc(clamp(source['pitch.bypass_mask'], 0, 4095, 0)) & 0x0fff,
    'pitch.midi_target': bool(source['pitch.midi_target']),
    'voice.transpose_st': Math.round(clamp(source['voice.transpose_st'], -12, 12, 0)),
    'voice.formant_shift_st': Math.round(clamp(source['voice.formant_shift_st'], -12, 12, 0)),
    'voice.tract_length_pct': Math.round(clamp(source['voice.tract_length_pct'], 50, 190, 100)),
    'voice.tone_link': bool(source['voice.tone_link']),
    'vibrato.keep_natural': bool(source['vibrato.keep_natural']),
    'vibrato.depth_st': clamp(source['vibrato.depth_st'], -12, 12, 0),
    'vibrato.onset_delay_ms': Math.round(clamp(source['vibrato.onset_delay_ms'], 0, 2000, 0)),
    'vibrato.onset_rate_ms': Math.round(clamp(source['vibrato.onset_rate_ms'], 0, 2000, 250)),
    'engine.latency_mode': LATENCY.has(source['engine.latency_mode']) ? source['engine.latency_mode'] : 'low',
    'harmony.active_voices': Math.round(clamp(source['harmony.active_voices'], 0, 4, 0)),
    'harmony.voices': Array.from({length:4}, (_, i) => {
      const v = voices[i] && typeof voices[i] === 'object' ? voices[i] : {};
      return {
        enabled: bool(v.enabled),
        interval_st: Math.round(clamp(v.interval_st, -24, 24, 0)),
        level: clamp(v.level, 0, 1, 0),
        pan: clamp(v.pan, -1, 1, 0),
        formant_st: Math.round(clamp(v.formant_st, -12, 12, 0))
      };
    })
  };
}
