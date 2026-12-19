#include "fm1_wasm.h"
#include "fm1_pitch.h"
#include "fm1_pitch_shifter.h"
#include "fm1_dynamics.h"
#include "fm1_eq.h"
#include "fm1_deesser.h"
#include "fm1_pitch_detector.h"
#include "fm1_character.h"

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

    Fm1DeEsserState native_deesser;
    fm1_deesser_init(&native_deesser);
    (void)fm1_deesser_configure(&native_deesser, 48000u, 64u, 64u, 100u, 1u);
    float deesser_mid = 0.0f, deesser_tail = 0.0f;
    for (unsigned i = 0u; i < 8192u; ++i) {
        const int sample_step = (int)((i * 23u) % 127u) - 63;
        const float input = (float)sample_step / 90.0f;
        const float output = fm1_deesser_process(&native_deesser, input);
        if (i == 3000u) deesser_mid = output;
        if (i == 8191u) deesser_tail = output;
    }

    Fm1PitchDetectorState native_detector;
    float detector_hz = 0.0f, detector_confidence = 0.0f;
    (void)fm1_pitch_detector_init(&native_detector, 48000u);
    for (unsigned i = 0u; i < FM1_PITCH_DETECTOR_WINDOW; ++i) {
        const float input = 0.25f * sinf(
            6.28318530717958647692f * 220.0f * (float)i / 48000.0f
        );
        fm1_pitch_detector_push(&native_detector, input);
    }
    (void)fm1_pitch_detector_estimate(&native_detector,
                                      &detector_hz, &detector_confidence);

    Fm1CharacterState native_character = {0};
    float character_robot_mid = 0.0f, character_robot_tail = 0.0f;
    float character_telephone_mid = 0.0f, character_telephone_tail = 0.0f;
    (void)fm1_character_configure(&native_character, 48000u,
                                  FM1_CHARACTER_ROBOT);
    for (unsigned i = 0u; i < 8192u; ++i) {
        const int sample_step = (int)((i * 17u) % 127u) - 63;
        const float input = (float)sample_step / 90.0f;
        const float output = fm1_character_process(&native_character, input);
        if (i == 3000u) character_robot_mid = output;
        if (i == 8191u) character_robot_tail = output;
    }
    (void)fm1_character_configure(&native_character, 48000u,
                                  FM1_CHARACTER_TELEPHONE);
    for (unsigned i = 0u; i < 8192u; ++i) {
        const int sample_step = (int)((i * 17u) % 127u) - 63;
        const float input = (float)sample_step / 90.0f;
        const float output = fm1_character_process(&native_character, input);
        if (i == 3000u) character_telephone_mid = output;
        if (i == 8191u) character_telephone_tail = output;
    }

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
           "\"eq_mid\":%.9g,\"eq_tail\":%.9g,\"deesser_mid\":%.9g,\"deesser_tail\":%.9g,\"detector_hz\":%.9g,\"detector_confidence\":%.9g,\"character_robot_mid\":%.9g,\"character_robot_tail\":%.9g,\"character_telephone_mid\":%.9g,\"character_telephone_tail\":%.9g,"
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
           (double)deesser_mid, (double)deesser_tail,
           (double)detector_hz, (double)detector_confidence,
           (double)character_robot_mid, (double)character_robot_tail,
           (double)character_telephone_mid, (double)character_telephone_tail,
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
