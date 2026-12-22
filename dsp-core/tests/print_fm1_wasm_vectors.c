#include "fm1_wasm.h"
#include "fm1_pitch.h"
#include "fm1_pitch_shifter.h"
#include "fm1_dynamics.h"
#include "fm1_eq.h"
#include "fm1_effects.h"

#include <stdio.h>
#include <math.h>

int main(void)
{
    const unsigned c_major = 0x0AB5u;
    Fm1PitchGuard guard;
    fm1_pitch_guard_init(&guard);
    float guard_enter = 0.0f, guard_transient = 0.0f, guard_confirm = 0.0f, guard_follow = 0.0f;
    (void)fm1_pitch_guard_filter(&guard, 220.0f, 0.80f, &guard_enter);
    (void)fm1_pitch_guard_filter(&guard, 440.0f, 0.95f, &guard_transient);
    (void)fm1_pitch_guard_filter(&guard, 440.0f, 0.95f, &guard_transient);
    (void)fm1_pitch_guard_filter(&guard, 441.0f, 0.95f, &guard_confirm);
    (void)fm1_pitch_guard_filter(&guard, 439.5f, 0.95f, &guard_follow);
    Fm1PitchShifter native_shifter;
    (void)fm1_pitch_shifter_init(&native_shifter, 48000u);
    float pitch_shift_mid = 0.0f, pitch_shift_tail = 0.0f;
    for (unsigned i = 0u; i < 15000u; ++i) {
        const int sample_step = (int)((i * 37u) % 101u) - 50;
        const float input = (float)sample_step / 50.0f;
        const float output = fm1_pitch_shifter_process(&native_shifter, input, 1.5f);
        if (i == 7000u) pitch_shift_mid = output;
        if (i == 14999u) pitch_shift_tail = output;
    }

    Fm1DynamicsState native_dynamics;
    fm1_dynamics_init(&native_dynamics);
    (void)fm1_dynamics_configure(&native_dynamics, 48000u,
                                 110u, 30u, 80u, 100u, 12u, 1u);
    float dynamics_mid = 0.0f, dynamics_tail = 0.0f;
    for (unsigned i = 0u; i < 8192u; ++i) {
        const int sample_step = (int)((i * 13u) % 127u) - 63;
        const float input = (float)sample_step / 80.0f;
        const float output = fm1_dynamics_process(&native_dynamics, input);
        if (i == 3000u) dynamics_mid = output;
        if (i == 8191u) dynamics_tail = output;
    }

    Fm1EqState native_eq;
    fm1_eq_init(&native_eq);
    (void)fm1_eq_configure(&native_eq, 48000u, 90u, 100u, 80u, 100u);
    float eq_mid = 0.0f, eq_tail = 0.0f;
    for (unsigned i = 0u; i < 8192u; ++i) {
        const int sample_step = (int)((i * 19u) % 127u) - 63;
        const float input = (float)sample_step / 90.0f;
        const float output = fm1_eq_process(&native_eq, input);
        if (i == 3000u) eq_mid = output;
        if (i == 8191u) eq_tail = output;
    }

    const float output_gain_mid = fm1_wasm_output_gain(0.73f, 89u);
    const float output_ceiling_positive = fm1_wasm_output_ceiling(1.5f);
    const float output_ceiling_negative = fm1_wasm_output_ceiling(-1.5f);

    float effects_delay[13440];
    Fm1EffectsState native_effects;
    (void)fm1_effects_configure(&native_effects, 48000u, effects_delay, 13440u);
    float robot_mid = 0.0f, robot_tail = 0.0f;
    for (unsigned i = 0u; i < 4096u; ++i) {
        const float input = 0.4f * (float)((int)(i % 31u) - 15) / 15.0f;
        const float value = fm1_effects_process(&native_effects, input, 1u, 100u, 0u, 0u);
        if (i == 2048u) robot_mid = value;
        if (i == 4095u) robot_tail = value;
    }
    (void)fm1_effects_configure(&native_effects, 48000u, effects_delay, 13440u);
    float telephone_mid = 0.0f, telephone_tail = 0.0f;
    for (unsigned i = 0u; i < 8192u; ++i) {
        const float input = 0.5f * sinf(2.0f * 3.14159265358979323846f *
                                        1000.0f * (float)i / 48000.0f);
        const float value = fm1_effects_process(&native_effects, input, 2u, 127u, 0u, 0u);
        if (i == 3000u) telephone_mid = value;
        if (i == 8191u) telephone_tail = value;
    }
    (void)fm1_effects_configure(&native_effects, 48000u, effects_delay, 13440u);
    const float feedback_first = fm1_effects_process(&native_effects, 1.0f, 0u, 127u, 1u, 0u);
    for (unsigned i = 0u; i < 13439u; ++i) {
        (void)fm1_effects_process(&native_effects, 0.0f, 0u, 127u, 1u, 0u);
    }
    const float feedback_echo = fm1_effects_process(&native_effects, 0.0f, 0u, 127u, 1u, 0u);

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
           "\"pitch_shift_mid\":%.9g,\"pitch_shift_tail\":%.9g,"
           "\"dynamics_mid\":%.9g,\"dynamics_tail\":%.9g,"
           "\"eq_mid\":%.9g,\"eq_tail\":%.9g,"
           "\"output_gain_mid\":%.9g,\"output_ceiling_positive\":%.9g,\"output_ceiling_negative\":%.9g,"
           "\\"robot_mid\\":%.9g,\\"robot_tail\\":%.9g,\\"telephone_mid\\":%.9g,\\"telephone_tail\\":%.9g,"
           "\\"feedback_first\\":%.9g,\\"feedback_echo\\":%.9g,
           "\"guard_enter\":%.9g,\"guard_transient\":%.9g,\"guard_confirm\":%.9g,\"guard_follow\":%.9g,"
           "\"tie_hold\":%d,\"rest_clear\":%d,"
           "\"step_straight\":%u,\"step_swing_even\":%u,"
           "\"step_swing_odd\":%u,\"next_loop\":%d,"
           "\"next_end\":%d}\n",
           fm1_wasm_quantize_midi(61, 0u, c_major),
           fm1_wasm_quantize_midi(63, 0u, c_major),
           (double)ramp_first, (double)up, (double)down,
           (double)pitch_shift_mid, (double)pitch_shift_tail,
           (double)dynamics_mid, (double)dynamics_tail,
           (double)eq_mid, (double)eq_tail,
           (double)output_gain_mid, (double)output_ceiling_positive, (double)output_ceiling_negative,
           (double)robot_mid, (double)robot_tail, (double)telephone_mid, (double)telephone_tail,
           (double)feedback_first, (double)feedback_echo,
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
