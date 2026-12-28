#include "fm1_wasm.h"

#include <assert.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>

static int nearf(float a, float b, float tolerance)
{
    return fabsf(a - b) <= tolerance;
}

int main(void)
{
    const unsigned c_major = (1u << 0) | (1u << 2) | (1u << 4) |
                             (1u << 5) | (1u << 7) | (1u << 9) |
                             (1u << 11);
    assert(fm1_wasm_quantize_midi(61, 0u, c_major) == 60);
    assert(fm1_wasm_quantize_midi(63, 0u, c_major) == 62);
    assert(fm1_wasm_quantize_midi(67, 0u, c_major) == 67);
    assert(fm1_wasm_quantize_midi(61, 0u, 0u) == 61);
    assert(fm1_wasm_quantize_midi(-1, 0u, c_major) == -1);

    assert(fm1_wasm_pitch_detector_init(48000u) == 1);
    for (unsigned i = 0u; i < 2048u; ++i) {
        const float sample = 0.25f * sinf(6.28318530717958647692f * 220.0f * (float)i / 48000.0f);
        fm1_wasm_pitch_detector_push(sample);
    }
    const float detected_hz = fm1_wasm_pitch_detector_estimate();
    const float detected_confidence = fm1_wasm_pitch_detector_confidence();
    assert(fabsf(detected_hz - 220.0f) < 4.0f);
    assert(detected_confidence > 0.70f);
    fm1_wasm_pitch_detector_reset();
    assert(fm1_wasm_pitch_detector_estimate() == 0.0f);
    assert(fm1_wasm_pitch_detector_init(7999u) == 0);

    fm1_wasm_pitch_guard_reset();
    assert(fm1_wasm_pitch_guard_update(220.0f, 0.60f) == 0.0f);
    assert(nearf(fm1_wasm_pitch_guard_update(220.0f, 0.80f), 220.0f, 0.001f));
    assert(nearf(fm1_wasm_pitch_guard_update(440.0f, 0.95f), 220.0f, 0.001f));
    (void)fm1_wasm_pitch_guard_update(440.0f, 0.95f);
    (void)fm1_wasm_pitch_guard_update(441.0f, 0.95f);
    assert(nearf(fm1_wasm_pitch_guard_update(439.5f, 0.95f), 439.5f, 0.001f));
    assert(fm1_wasm_pitch_guard_update(440.0f, 0.50f) == 0.0f);

    assert(fm1_wasm_pitch_shifter_init(48000u) == 1);
    assert(fm1_wasm_pitch_shifter_process(0.25f, 1.0f) == 0.25f);
    fm1_wasm_pitch_shifter_reset();
    assert(fm1_wasm_pitch_shifter_process(NAN, 1.0f) == 0.0f);
    assert(fm1_wasm_pitch_shifter_init(96000u) == 0);

    assert(fm1_wasm_dynamics_configure(48000u, 127u, 24u,
                                          127u, 0u, 0u, 0u) == 1);
    assert(nearf(fm1_wasm_dynamics_process(0.5f), 0.5f, 0.001f));
    fm1_wasm_dynamics_reset();
    assert(fm1_wasm_dynamics_configure(48000u, 127u, 0u,
                                       127u, 0u, 0u, 1u) == 1);
    assert(isfinite(fm1_wasm_dynamics_process(0.25f)));
    assert(fm1_wasm_dynamics_configure(7999u, 127u, 0u,
                                       127u, 0u, 0u, 1u) == 0);

    assert(fm1_wasm_character_configure(48000u, 0u) == 1);
    assert(fabsf(fm1_wasm_character_process(0.25f) - 0.25f) < 1e-7f);
    assert(fm1_wasm_character_configure(48000u, 1u) == 1);
    assert(isfinite(fm1_wasm_character_process(0.25f)));
    fm1_wasm_character_reset();
    assert(fm1_wasm_character_configure(48000u, 2u) == 1);
    assert(isfinite(fm1_wasm_character_process(0.25f)));
    assert(fm1_wasm_character_configure(7999u, 2u) == 0);
    assert(fm1_wasm_character_configure(48000u, 3u) == 0);

    assert(fm1_wasm_deesser_configure(48000u, 64u, 64u, 127u, 1u) == 1);
    assert(isfinite(fm1_wasm_deesser_process(0.25f)));
    fm1_wasm_deesser_reset();
    assert(fm1_wasm_deesser_configure(7999u, 64u, 64u, 127u, 1u) == 0);

    assert(fm1_wasm_eq_configure(48000u, 90u, 100u, 80u, 100u) == 1);
    assert(isfinite(fm1_wasm_eq_process(0.25f)));
    fm1_wasm_eq_reset();
    assert(fm1_wasm_eq_process(NAN) == 0.0f);
    assert(fm1_wasm_eq_configure(7999u, 90u, 100u, 80u, 100u) == 0);

    fm1_wasm_pitch_ratio_reset();
    float ratio = 1.0f;
    for (unsigned i = 0u; i < 300u; ++i) {
        ratio = fm1_wasm_pitch_ratio_update(69u, 72, 0u, 0.005f, 0.0f);
    }
    assert(nearf(ratio, exp2f(3.0f / 12.0f), 0.001f));

    fm1_wasm_pitch_ratio_reset();
    for (unsigned i = 0u; i < 300u; ++i) {
        ratio = fm1_wasm_pitch_ratio_update(69u, 48, 0u, 0.005f, 0.0f);
    }
    assert(nearf(ratio, exp2f(-21.0f / 12.0f), 0.001f));

    fm1_wasm_pitch_ratio_reset();
    assert(fm1_wasm_pitch_ratio_update(69u, -1, 0u, 0.005f, 0.0f) == 1.0f);
    assert(fm1_wasm_pitch_ratio_update(69u, 72, 0u, 0.005f, NAN) == 1.0f);

    fm1_wasm_pitch_ratio_reset();
    for (unsigned i = 0u; i < 300u; ++i) {
        ratio = fm1_wasm_pitch_ratio_update(69u, 72, 0u, NAN, 0.0f);
    }
    assert(nearf(ratio, exp2f(3.0f / 12.0f), 0.001f));

    assert(fm1_wasm_sequence_resolve_note(-1, 60, 0u) == 60);
    assert(fm1_wasm_sequence_resolve_note(60, 67, 1u) == 60);
    assert(fm1_wasm_sequence_resolve_note(60, -1, 0u) == -1);
    assert(fm1_wasm_sequence_resolve_note(60, 67, 2u) == -1);

    assert(fm1_wasm_sequence_step_samples(120.0f, 0.0f, 16u, 0u, 48000u) == 6000u);
    assert(fm1_wasm_sequence_step_samples(120.0f, 0.5f, 16u, 0u, 48000u) == 7500u);
    assert(fm1_wasm_sequence_step_samples(120.0f, 0.5f, 16u, 1u, 48000u) == 4500u);
    assert(fm1_wasm_sequence_step_samples(NAN, 0.0f, 16u, 0u, 48000u) == 0u);
    assert(fm1_wasm_sequence_step_samples(120.0f, 0.0f, 33u, 0u, 48000u) == 0u);

    assert(fm1_wasm_sequence_next_index(16u, 1u, 14u) == 15);
    assert(fm1_wasm_sequence_next_index(16u, 1u, 15u) == 0);
    assert(fm1_wasm_sequence_next_index(16u, 0u, 15u) == -1);
    assert(fm1_wasm_sequence_next_index(16u, 1u, 16u) == -1);

    puts("OK: WASM ABI wrappers use shared pitch and sequence core");
    return 0;
}
