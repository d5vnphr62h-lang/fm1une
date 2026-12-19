#include "fm1_autotune_ext.h"
#include <math.h>

static int clamp_int(int value, int lo, int hi) {
    return value < lo ? lo : (value > hi ? hi : value);
}

void fm1_autotune_ext_defaults(Fm1AutoTuneExtConfig *cfg) {
    if (!cfg) return;
    cfg->mode = FM1_MODE_MODERN;
    cfg->input_type = FM1_RANGE_ALTO_TENOR;
    cfg->tracking = 50u;
    cfg->detune_cents = 0.0f;
    cfg->octave_sync = 1u;
    cfg->bypass_mask = 0u;
    for (unsigned i = 0u; i < 16u; ++i) cfg->note_bypass_mask[i] = 0u;
    cfg->midi_perform = 0u;
    cfg->transpose_st = 0;
}

int fm1_autotune_ext_validate(Fm1AutoTuneExtConfig *cfg) {
    if (!cfg) return 0;
    cfg->mode = cfg->mode == FM1_MODE_CLASSIC ? FM1_MODE_CLASSIC : FM1_MODE_MODERN;
    if (cfg->input_type > FM1_RANGE_INSTRUMENT) cfg->input_type = FM1_RANGE_ALTO_TENOR;
    if (cfg->tracking > 100u) cfg->tracking = 100u;
    if (!isfinite(cfg->detune_cents)) cfg->detune_cents = 0.0f;
    if (cfg->detune_cents < -100.0f) cfg->detune_cents = -100.0f;
    if (cfg->detune_cents > 100.0f) cfg->detune_cents = 100.0f;
    cfg->octave_sync = cfg->octave_sync ? 1u : 0u;
    cfg->bypass_mask &= 0x0FFFu;
    cfg->midi_perform = cfg->midi_perform ? 1u : 0u;
    cfg->transpose_st = (int8_t)clamp_int(cfg->transpose_st, -12, 12);
    return 1;
}

int fm1_autotune_ext_range_bounds(uint8_t input_type, float *min_hz, float *max_hz) {
    static const float bounds[4][2] = {
        { 180.0f, 1200.0f }, /* soprano */
        { 100.0f, 700.0f },  /* alto/tenor */
        { 55.0f, 350.0f },   /* low male */
        { 40.0f, 1500.0f }   /* instrument */
    };
    if (!min_hz || !max_hz || input_type > FM1_RANGE_INSTRUMENT) return 0;
    *min_hz = bounds[input_type][0];
    *max_hz = bounds[input_type][1];
    return 1;
}

int fm1_autotune_ext_is_pc_bypassed(const Fm1AutoTuneExtConfig *cfg, int midi_note) {
    if (!cfg || midi_note < 0 || midi_note > 127) return 0;
    return (cfg->bypass_mask & (uint16_t)(1u << (midi_note % 12))) != 0u;
}

int fm1_autotune_ext_is_note_bypassed(const Fm1AutoTuneExtConfig *cfg, int midi_note) {
    if (!cfg || midi_note < 0 || midi_note > 127) return 0;
    if (cfg->octave_sync) return fm1_autotune_ext_is_pc_bypassed(cfg, midi_note);
    return (cfg->note_bypass_mask[(unsigned)midi_note >> 3u] & (uint8_t)(1u << ((unsigned)midi_note & 7u))) != 0u;
}

int fm1_autotune_ext_set_note_bypassed(Fm1AutoTuneExtConfig *cfg, int midi_note, int bypassed) {
    if (!cfg || midi_note < 0 || midi_note > 127) return 0;
    const uint8_t bit = (uint8_t)(1u << ((unsigned)midi_note & 7u));
    if (cfg->octave_sync) {
        const uint16_t pc_bit = (uint16_t)(1u << ((unsigned)midi_note % 12u));
        if (bypassed) cfg->bypass_mask |= pc_bit;
        else cfg->bypass_mask &= (uint16_t)~pc_bit;
    } else {
        uint8_t *slot = &cfg->note_bypass_mask[(unsigned)midi_note >> 3u];
        if (bypassed) *slot |= bit;
        else *slot &= (uint8_t)~bit;
    }
    return 1;
}

int fm1_autotune_ext_resolve_target(const Fm1AutoTuneExtConfig *cfg,
                                    int detected_midi, int scale_target_midi,
                                    int midi_target, int *target_out) {
    if (!cfg || !target_out || detected_midi < 0 || detected_midi > 127 ||
        scale_target_midi < 0 || scale_target_midi > 127 ||
        midi_target < -1 || midi_target > 127) return 0;
    if (fm1_autotune_ext_is_note_bypassed(cfg, detected_midi)) {
        *target_out = detected_midi;
        return 1;
    }
    if (cfg->midi_perform && midi_target >= 0) *target_out = midi_target;
    else *target_out = scale_target_midi;
    if (cfg->mode == FM1_MODE_MODERN) {
        int transposed = *target_out + cfg->transpose_st;
        if (transposed < 0) transposed = 0;
        if (transposed > 127) transposed = 127;
        *target_out = transposed;
    }
    return 1;
}

float fm1_autotune_ext_apply_ratio(const Fm1AutoTuneExtConfig *cfg,
                                   float base_ratio, float modulation_cents) {
    if (!cfg || !isfinite(base_ratio) || base_ratio <= 0.0f ||
        !isfinite(modulation_cents)) return 1.0f;
    const float cents = cfg->detune_cents + modulation_cents;
    const float ratio = base_ratio * exp2f(cents / 1200.0f);
    return isfinite(ratio) && ratio > 0.0f ? ratio : 1.0f;
}
