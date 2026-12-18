#include "fm1_wasm.h"
#include "fm1_pitch.h"

#include <stdio.h>

int main(void)
{
    const unsigned c_major = 0x0AB5u;
    Fm1PitchGuard guard;
    fm1_pitch_guard_init(&guard);
    float guard_enter = 0.0f, guard_transient = 0.0f, guard_confirm = 0.0f, guard_follow = 0.0f;
    (void)fm1_pitch_guard_filter(&guard, 220.0f, 0.80f, &guard_enter);
    (void)fm1_pitch_guard_filter(&guard, 440.0f, 0.95f, &guard_transient);
    (void)fm1_pitch_guard_filter(&guard, 440.0f, 0.95f, &guard_transient);
    (void)fm1_pitch_guard_filter(&guard, 441.0f, 0.95f, &guard_transient);
    (void)fm1_pitch_guard_filter(&guard, 439.5f, 0.95f, &guard_confirm);
    fm1_wasm_pitch_ratio_reset();
    const float ramp_first = fm1_wasm_pitch_ratio_update(69u, 72, 127u, 0.005f, 0.0f);

    fm1_wasm_pitch_ratio_reset();
    float up = 1.0f;
    for (unsigned i = 0u; i < 300u; ++i) {
        up = fm1_wasm_pitch_ratio_update(69u, 72, 0u, 0.005f, 0.0f);
    }

    fm1_wasm_pitch_ratio_reset();
    float down = 1.0f;
    for (unsigned i = 0u; i < 300u; ++i) {
        down = fm1_wasm_pitch_ratio_update(69u, 48, 0u, 0.005f, 0.0f);
    }

    printf("{\"quantize_61\":%d,\"quantize_63\":%d,"
           "\"pitch_ramp_first\":%.9g,\"pitch_up\":%.9g,\"pitch_down\":%.9g,"
           "\"guard_enter\":%.9g,\"guard_transient\":%.9g,\"guard_confirm\":%.9g,\"guard_follow\":%.9g,"
           "\"tie_hold\":%d,\"rest_clear\":%d,"
           "\"step_straight\":%u,\"step_swing_even\":%u,"
           "\"step_swing_odd\":%u,\"next_loop\":%d,"
           "\"next_end\":%d}\n",
           fm1_wasm_quantize_midi(61, 0u, c_major),
           fm1_wasm_quantize_midi(63, 0u, c_major),
           (double)ramp_first, (double)up, (double)down,
           (double)guard_enter, (double)guard_transient, (double)guard_confirm, (double)guard_follow,
           fm1_wasm_sequence_resolve_note(60, 67, 1u),
           fm1_wasm_sequence_resolve_note(60, -1, 0u),
           fm1_wasm_sequence_step_samples(120.0f, 0.0f, 16u, 0u, 48000u),
           fm1_wasm_sequence_step_samples(120.0f, 0.5f, 16u, 0u, 48000u),
           fm1_wasm_sequence_step_samples(120.0f, 0.5f, 16u, 1u, 48000u),
           fm1_wasm_sequence_next_index(16u, 1u, 15u),
           fm1_wasm_sequence_next_index(16u, 0u, 15u));
    return 0;
}
