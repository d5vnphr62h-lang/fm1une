#include "fm1_character.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>

#define SAMPLE_RATE 48000u
#define TWO_PI 6.28318530717958647692f

static float measure_rms(Fm1CharacterState *state, float hz, unsigned frames)
{
    double sum = 0.0;
    for (unsigned i = 0u; i < frames; ++i) {
        const float input = 0.2f * sinf(TWO_PI * hz * (float)i / SAMPLE_RATE);
        const float output = fm1_character_process(state, input);
        if (i > SAMPLE_RATE / 5u) sum += (double)output * output;
    }
    const unsigned count = frames - SAMPLE_RATE / 5u - 1u;
    return sqrtf((float)(sum / count));
}

int main(void)
{
    Fm1CharacterState state = {0};
    assert(fm1_character_configure(&state, SAMPLE_RATE, FM1_CHARACTER_CLEAN) == 1);
    assert(fabsf(fm1_character_process(&state, 0.25f) - 0.25f) < 1e-7f);

    assert(fm1_character_configure(&state, SAMPLE_RATE, FM1_CHARACTER_ROBOT) == 1);
    float minimum = 1.0f, maximum = 0.0f;
    for (unsigned i = 0u; i < SAMPLE_RATE; ++i) {
        const float input = 0.25f * sinf(TWO_PI * 440.0f * (float)i / SAMPLE_RATE);
        const float output = fm1_character_process(&state, input);
        const float magnitude = fabsf(output);
        if (magnitude < minimum) minimum = magnitude;
        if (magnitude > maximum) maximum = magnitude;
    }
    assert(minimum < 0.01f);
    assert(maximum > 0.05f);

    assert(fm1_character_configure(&state, SAMPLE_RATE,
                                   FM1_CHARACTER_TELEPHONE) == 1);
    const float low = measure_rms(&state, 100.0f, SAMPLE_RATE);
    fm1_character_reset(&state);
    const float mid = measure_rms(&state, 1000.0f, SAMPLE_RATE);
    assert(low < mid * 0.65f);
    assert(mid > 0.08f);

    assert(isfinite(fm1_character_process(&state, NAN)));
    assert(fm1_character_configure(&state, 7999u, FM1_CHARACTER_CLEAN) == 0);
    assert(fm1_character_configure(&state, SAMPLE_RATE, 3u) == 0);
    assert(fm1_character_configure(NULL, SAMPLE_RATE, FM1_CHARACTER_CLEAN) == 0);
    fm1_character_reset(NULL);

    puts("OK: shared robot ring modulation and telephone filtering");
    return 0;
}
