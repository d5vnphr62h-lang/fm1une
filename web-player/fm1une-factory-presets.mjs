// FM Tune factory bank. Values are executable WebPlayer controls plus explicit design metadata.
export const SCALE_MASKS = Object.freeze({ 0: 0xAB5, 1: 0x5AD, 2: 0xFFF, 3: 0x4A9 });
export const SCALE_LABELS = Object.freeze(['MAJOR', 'MINOR', 'CHROM', 'MIN PENTA']);
export const USER_PRESET_COUNT = 4;

export function retuneFromMilliseconds(milliseconds) {
  const requested = Number(milliseconds);
  if (!Number.isFinite(requested) || requested <= 2) return 0;
  return Math.max(0, Math.min(127, Math.round(127 * Math.sqrt((Math.min(250, requested) - 2) / 248))));
}

const preset = (name, root, scale, retuneMs, smoothPct, feedbackEnabled, intent, limitations, extra = {}) => ({
  name, root, scale, retune: retuneFromMilliseconds(retuneMs),
  // FLEX is only a cents deadband; retain the requested "smooth" value separately.
  flex: Math.round(Math.max(0, Math.min(100, smoothPct)) * 127 / 100),
  humanize: 0, vibrato: 0, inputGain: 96, outputLevel: 100,
  feedbackEnabled, algorithm: 0,
  requested: Object.freeze({ retuneMs, smoothPct, wetPct: extra.wetPct, formant: extra.formant, character: intent, delay: extra.delay }),
  limitations: Object.freeze(limitations)
});

export const FACTORY_PRESETS = Object.freeze([
  preset('Believe', 6, 0, 0, 0, true, 'hard_snap_bright',
    ['Wet/dry mix is not implemented; output remains fully processed.', 'Slapback delay time and 12% mix are not implemented; only the fixed 280 ms feedback path can be enabled.'],
    { wetPct: 100, formant: 0, delay: 'slapback 12%' }),
  preset('Blue (Da Ba Dee)', 7, 1, 1, 2, true, 'synthetic_eurodance',
    ['Wet/dry mix is not implemented.', 'Tempo-synchronised 1/8 delay and 22% mix are not implemented; only the fixed 280 ms feedback path can be enabled.', 'Synthetic eurodance character is intent metadata, not a dedicated synth/vocoder effect.'],
    { wetPct: 100, formant: 1, delay: 'tempo_sync_1_8 22%' }),
  preset('One More Time', 2, 0, 3, 10, true, 'warm_vocoder_pop',
    ['Wet/dry mix is not implemented.', 'Stereo-short delay and 18% mix are not implemented; only the fixed mono 280 ms feedback path can be enabled.', 'Vocoder character is not implemented.'],
    { wetPct: 95, formant: 0, delay: 'stereo_short 18%' }),
  preset('Boom Boom Pow', 0, 3, 0, 0, false, 'sharp_rhythmic_midrange',
    ['Wet/dry mix is not implemented.'],
    { wetPct: 100, formant: 0, delay: 'disabled' }),
  preset('California Love', 7, 1, 8, 15, false, 'talkbox_resonance_dry',
    ['Wet/dry mix is not implemented.', 'Talkbox resonance is not implemented.'],
    { wetPct: 90, formant: 0, delay: 'disabled' }),
  preset('98 Heart Snappy', 0, 0, 0, 0, false, 'tight_direct_no_vibrato',
    ['Wet/dry mix is not implemented.'],
    { wetPct: 100, formant: 0, delay: 'off' }),
  preset('R&B Glide', 0, 3, 25, 25, true, 'soft_melodic_glide',
    ['Wet/dry mix is not implemented.', 'A true glide/smoothing control is not implemented; FLEX supplies only a cents deadband.', 'Tempo-synchronised 1/8 delay and 20% mix are not implemented; only the fixed 280 ms feedback path can be enabled.'],
    { wetPct: 90, formant: 0, delay: 'tempo_sync_1_8 20%' }),
  preset('808 Dark Choir', 0, 1, 10, 15, true, 'dark_low_register_choir',
    ['Wet/dry mix is not implemented.', 'Formant shift -2 and choir layering are not implemented.', 'Spacious reverb and its 32% mix are not implemented; only the fixed mono 280 ms feedback path can be enabled.'],
    { wetPct: 95, formant: -2, delay: 'spacious_reverb_delay 32%' }),
  {name:'Octave Stack',root:0,scale:2,retune:12,flex:24,humanize:8,vibrato:0,inputGain:96,outputLevel:88,feedbackEnabled:false},
  {name:'Choir / Harmony',root:0,scale:0,retune:24,flex:50,humanize:36,vibrato:12,inputGain:92,outputLevel:90,feedbackEnabled:false},
  {name:'Robot / Vocoder',root:0,scale:2,retune:0,flex:0,humanize:0,vibrato:0,inputGain:100,outputLevel:84,feedbackEnabled:false,algorithm:1},
  {name:'Telephone / Character',root:0,scale:2,retune:42,flex:100,humanize:80,vibrato:0,inputGain:90,outputLevel:88,feedbackEnabled:false,algorithm:2}
]);
