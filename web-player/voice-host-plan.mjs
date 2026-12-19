import { sanitizePitchProfileParams } from './pitch-profile-controls.mjs';

const clamp = (v, lo, hi, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
};

/* Host-side routing plan only. This does not claim to implement a formant vocoder or harmony DSP. */
export function buildVoiceHostPlan(rawParams = {}, sampleRate = 48000) {
  const p = sanitizePitchProfileParams(rawParams);
  const sr = Number.isFinite(sampleRate) && sampleRate > 1000 ? sampleRate : 48000;
  const edgeProfile = p['pitch.profile'] === 'edge';
  const formantShift = edgeProfile ? 0 : p['voice.formant_shift_st'];
  const throatScale = edgeProfile ? 1 : p['voice.tract_length_pct'] / 100;
  const spectralTiltDb = clamp(formantShift * 0.6 + (throatScale - 1) * 6, -12, 12, 0);
  const latencyProfile = p['engine.latency_mode'] === 'live'
    ? {label:'live', targetFrames:128, maxHarmonyVoices:1}
    : p['engine.latency_mode'] === 'quality'
      ? {label:'quality', targetFrames:512, maxHarmonyVoices:4}
      : {label:'low', targetFrames:256, maxHarmonyVoices:2};
  const activeLimit = Math.min(p['harmony.active_voices'], latencyProfile.maxHarmonyVoices);
  const harmonyBuses = p['harmony.voices'].map((voice, index) => {
    const enabled = voice.enabled && index < activeLimit && !edgeProfile;
    const angle = (clamp(voice.pan, -1, 1, 0) + 1) * Math.PI * 0.25;
    return {
      slot:index, enabled, intervalSemitones:voice.interval_st,
      pitchRatio:Math.pow(2, voice.interval_st / 12),
      gain:enabled ? voice.level : 0,
      gainL:enabled ? voice.level * Math.cos(angle) : 0,
      gainR:enabled ? voice.level * Math.sin(angle) : 0,
      formantTrimSt:edgeProfile ? 0 : voice.formant_st
    };
  });
  return {
    sampleRate:sr, mode:p['pitch.profile'], inputRange:p['pitch.source_range'],
    tracking:p['pitch.tracking'], detuneCents:p['pitch.detune_cents'],
    octaveLink:p['pitch.octave_link'], bypassMask:p['pitch.bypass_mask'], noteBypassMask:p['pitch.note_bypass_mask'],
    midiTarget:p['pitch.midi_target'],
    transposeSemitones:edgeProfile ? 0 : p['voice.transpose_st'],
    formantLink:edgeProfile ? false : p['voice.tone_link'],
    spectralTiltDb,
    vibratoEnvelope:{
      preserve:p['vibrato.keep_natural'], depthSt:p['vibrato.depth_st'],
      onsetDelaySec:p['vibrato.onset_delay_ms']/1000,
      onsetRateSec:p['vibrato.onset_rate_ms']/1000
    },
    latencyProfile, harmonyBuses
  };
}
