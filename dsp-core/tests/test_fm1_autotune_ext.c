#include "fm1_autotune_ext.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>

int main(void) {
    Fm1AutoTuneExtConfig cfg;
    fm1_autotune_ext_defaults(&cfg);
    assert(cfg.mode == FM1_MODE_MODERN && cfg.octave_sync == 1u);
    float min_hz = 0.0f, max_hz = 0.0f;
    assert(fm1_autotune_ext_range_bounds(FM1_RANGE_LOW_MALE, &min_hz, &max_hz));
    assert(min_hz < max_hz);
    cfg.bypass_mask = (uint16_t)(1u << 0);
    assert(fm1_autotune_ext_is_pc_bypassed(&cfg, 60) == 1);
    assert(fm1_autotune_ext_is_pc_bypassed(&cfg, 62) == 0);
    assert(fm1_autotune_ext_is_note_bypassed(&cfg, 72) == 1);
    cfg.octave_sync = 0u;
    assert(fm1_autotune_ext_is_note_bypassed(&cfg, 72) == 0);
    assert(fm1_autotune_ext_set_note_bypassed(&cfg, 72, 1));
    assert(fm1_autotune_ext_is_note_bypassed(&cfg, 72) == 1);
    assert(fm1_autotune_ext_is_note_bypassed(&cfg, 60) == 0);
    cfg.octave_sync = 1u;
    int target = -1;
    assert(fm1_autotune_ext_resolve_target(&cfg, 60, 62, -1, &target) && target == 60);
    cfg.bypass_mask = 0;
    cfg.midi_perform = 1;
    cfg.transpose_st = 7;
    assert(fm1_autotune_ext_resolve_target(&cfg, 60, 62, 64, &target) && target == 71);
    cfg.mode = FM1_MODE_CLASSIC;
    assert(fm1_autotune_ext_resolve_target(&cfg, 60, 62, 64, &target) && target == 64);
    cfg.detune_cents = 25.0f;
    assert(fabsf(fm1_autotune_ext_apply_ratio(&cfg, 1.0f, 10.0f) - exp2f(35.0f / 1200.0f)) < 1e-5f);
    cfg.mode = FM1_MODE_MODERN;
    cfg.detune_cents = 0.0f;
    assert(fabsf(fm1_autotune_ext_apply_ratio(&cfg, 1.0f, 0.0f) - 1.0f) < 1e-5f);
    cfg.tracking = 255u; cfg.transpose_st = 100; cfg.detune_cents = NAN;
    assert(fm1_autotune_ext_validate(&cfg));
    assert(cfg.tracking == 100u && cfg.transpose_st == 12 && cfg.detune_cents == 0.0f);
    puts("AUTOTUNE_EXT_TESTS_OK");
    return 0;
}
