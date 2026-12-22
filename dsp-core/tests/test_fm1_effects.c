#include "fm1_effects.h"

#include <assert.h>
#include <math.h>
#include <stdint.h>
#include <stdlib.h>

static int nearf(float a, float b, float tolerance)
{
    return fabsf(a - b) <= tolerance;
}

int main(void)
{
    /* The FM-1's nominal 44.1 kHz hardware clock is approximately 44,118 Hz. */
    const uint32_t device_delay_samples = fm1_effects_required_delay_samples(44118u);
    assert(device_delay_samples == 12353u);
    assert((size_t)device_delay_samples * sizeof(float) == 49412u);

    const uint32_t delay_samples = fm1_effects_required_delay_samples(48000u);
    assert(delay_samples == 13440u);
    assert(fm1_effects_required_delay_samples(7999u) == 0u);
    assert(fm1_effects_required_delay_samples(192001u) == 0u);

    float *delay = (float *)calloc(delay_samples, sizeof(float));
    assert(delay != NULL);
    Fm1EffectsState state;
    assert(fm1_effects_configure(&state, 44118u, delay,
                                 device_delay_samples - 1u) == 0);
    assert(fm1_effects_configure(&state, 44118u, delay,
                                 device_delay_samples) == 1);
    assert(fm1_effects_configure(&state, 48000u, delay,
                                 delay_samples - 1u) == 0);
    assert(fm1_effects_configure(&state, 48000u, delay,
                                 delay_samples) == 1);

    /* Bypass retains output trim but skips character, feedback and saturation. */
    assert(fm1_effects_process(&state, 0.5f, 1u, 127u, 1u, 1u) == 0.5f);
    assert(fm1_effects_process(&state, 0.5f, 0u, 0u, 0u, 1u) == 0.0f);

    fm1_effects_reset(&state);
    /* Robot ring modulation starts at phase zero and is deterministic. */
    assert(fm1_effects_process(&state, 0.5f, 1u, 127u, 0u, 0u) == 0.0f);
    const float robot_next = fm1_effects_process(&state, 0.5f, 1u, 127u, 0u, 0u);
    assert(isfinite(robot_next));
    assert(fabsf(robot_next) < 0.5f);

    fm1_effects_reset(&state);
    float telephone = 0.0f;
    for (unsigned i = 0u; i < 2048u; ++i) {
        const float input = 0.5f * sinf(2.0f * 3.14159265358979323846f *
                                        1000.0f * (float)i / 48000.0f);
        telephone = fm1_effects_process(&state, input, 2u, 127u, 0u, 0u);
        assert(isfinite(telephone));
    }
    assert(fabsf(telephone) < 0.6f);

    fm1_effects_reset(&state);
    const float impulse_out = fm1_effects_process(&state, 1.0f, 0u, 127u, 1u, 0u);
    assert(nearf(impulse_out, tanhf(1.35f) / 1.35f, 1e-6f));
    for (uint32_t i = 0u; i < delay_samples - 1u; ++i) {
        (void)fm1_effects_process(&state, 0.0f, 0u, 127u, 1u, 0u);
    }
    const float echo_out = fm1_effects_process(&state, 0.0f, 0u, 127u, 1u, 0u);
    assert(nearf(echo_out, tanhf(0.55f * 1.35f) / 1.35f, 1e-5f));

    fm1_effects_reset(&state);
    assert(fm1_effects_process(&state, NAN, 0u, 127u, 0u, 0u) == 0.0f);
    assert(fm1_effects_process(&state, INFINITY, 0u, 127u, 0u, 1u) == 0.0f);
    free(delay);
    return 0;
}
