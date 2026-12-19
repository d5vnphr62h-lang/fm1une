#include "fm1_pitch_profile.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>

int main(void) {
    Fm1PitchProfileConfig cfg;
    fm1_pitch_profile_defaults(&cfg);
    assert(cfg.mode == FM1_PITCH_PROFILE_SMOOTH && cfg.octave_sync == 1u && cfg.midi_target == 1u);
    float min_hz = 0.0f, max_hz = 0.0f;
    assert(fm1_pitch_profile_range_bounds(FM1_SOURCE_LOW_VOICE, &min_hz, &max_hz));
    assert(min_hz < max_hz);
    cfg.bypass_mask = (uint16_t)(1u << 0);
    assert(fm1_pitch_profile_is_pc_bypassed(&cfg, 60) == 1);
    assert(fm1_pitch_profile_is_pc_bypassed(&cfg, 62) == 0);
    assert(fm1_pitch_profile_is_note_bypassed(&cfg, 72) == 1);
    cfg.octave_sync = 0u;
    assert(fm1_pitch_profile_is_note_bypassed(&cfg, 72) == 0);
    assert(fm1_pitch_profile_set_note_bypassed(&cfg, 72, 1));
    assert(fm1_pitch_profile_is_note_bypassed(&cfg, 72) == 1);
    assert(fm1_pitch_profile_is_note_bypassed(&cfg, 60) == 0);
    cfg.octave_sync = 1u;
    assert(fm1_pitch_profile_set_note_bypassed(&cfg, 127, 1));
    assert(fm1_pitch_profile_is_note_bypassed(&cfg, 127) == 1);
    assert(fm1_pitch_profile_set_note_bypassed(&cfg, 127, 0));
    assert(fm1_pitch_profile_is_note_bypassed(&cfg, 127) == 0);
    assert(fm1_pitch_profile_set_note_bypassed(&cfg, 128, 1) == 0);
    int target = -1;
    assert(fm1_pitch_profile_resolve_target(&cfg, 60, 62, -1, &target) && target == 60);
    cfg.bypass_mask = 0;
    cfg.midi_target = 1;
    cfg.transpose_st = 7;
    assert(fm1_pitch_profile_resolve_target(&cfg, 60, 62, 64, &target) && target == 71);
    cfg.mode = FM1_PITCH_PROFILE_EDGE;
    assert(fm1_pitch_profile_resolve_target(&cfg, 60, 62, 64, &target) && target == 64);
    cfg.transpose_st = 12;
    assert(fm1_pitch_profile_resolve_target(&cfg, 60, 62, 64, &target) && target == 64);
    cfg.detune_cents = 25.0f;
    assert(fabsf(fm1_pitch_profile_apply_ratio(&cfg, 1.0f, 10.0f) - exp2f(35.0f / 1200.0f)) < 1e-5f);
    cfg.mode = FM1_PITCH_PROFILE_SMOOTH;
    cfg.detune_cents = 0.0f;
    assert(fabsf(fm1_pitch_profile_apply_ratio(&cfg, 1.0f, 0.0f) - 1.0f) < 1e-5f);
    cfg.tracking = 255u; cfg.transpose_st = 100; cfg.detune_cents = NAN;
    assert(fm1_pitch_profile_validate(&cfg));
    assert(cfg.tracking == 100u && cfg.transpose_st == 12 && cfg.detune_cents == 0.0f);
    cfg.detune_cents = INFINITY;
    assert(fm1_pitch_profile_validate(&cfg) && cfg.detune_cents == 0.0f);
    cfg.bypass_mask = 0xFFFFu;
    assert(fm1_pitch_profile_validate(&cfg) && cfg.bypass_mask == 0x0FFFu);
    puts("PITCH_PROFILE_TESTS_OK");
    return 0;
}
