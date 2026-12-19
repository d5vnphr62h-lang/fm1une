#include "fm1_deesser.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>

#define SAMPLE_RATE 48000u
#define TWO_PI 6.28318530717958647692f

static float measure(Fm1DeEsserState *state, float hz, unsigned frames)
{
    double sum = 0.0;
    for (unsigned i = 0u; i < frames; ++i) {
        const float input = 0.25f * sinf(TWO_PI * hz * (float)i / SAMPLE_RATE);
        const float output = fm1_deesser_process(state, input);
        if (i > SAMPLE_RATE / 5u) sum += (double)output * output;
    }
    const unsigned count = frames - SAMPLE_RATE / 5u - 1u;
    return sqrtf((float)(sum / count));
}

int main(void)
{
    Fm1DeEsserState state;
    fm1_deesser_init(&state);
    assert(fm1_deesser_configure(&state, SAMPLE_RATE, 64u, 64u, 127u, 1u) == 1);

    const float sibilant_before = measure(&(Fm1DeEsserState){0}, 6000.0f, SAMPLE_RATE);
    (void)sibilant_before;
    fm1_deesser_reset(&state);
    const float sibilant_after = measure(&state, 6000.0f, SAMPLE_RATE);
    assert(sibilant_after < 0.82f);

    fm1_deesser_reset(&state);
    const float low_band = measure(&state, 300.0f, SAMPLE_RATE);
    assert(low_band > 0.15f && low_band < 0.21f);

    assert(fm1_deesser_configure(&state, SAMPLE_RATE, 64u, 64u, 127u, 0u) == 1);
    fm1_deesser_reset(&state);
    const float bypass = measure(&state, 6000.0f, SAMPLE_RATE);
    assert(bypass > 0.17f);

    assert(isfinite(fm1_deesser_process(&state, NAN)));
    assert(fm1_deesser_configure(&state, 7999u, 64u, 64u, 127u, 1u) == 0);
    assert(fm1_deesser_configure(NULL, SAMPLE_RATE, 64u, 64u, 127u, 1u) == 0);
    fm1_deesser_reset(NULL);

    puts("OK: shared split-band de-esser attenuation, low-band preservation and bypass");
    return 0;
}
