#include "fm1_eq.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>

#define SAMPLE_RATE 48000u
#define TWO_PI 6.28318530717958647692f

static float measure_rms(Fm1EqState *state,
                         float frequency,
                         unsigned frames,
                         unsigned discard)
{
    double sum = 0.0;
    unsigned count = 0u;
    for (unsigned i = 0u; i < frames; ++i) {
        const float input = 0.2f * sinf(
            TWO_PI * frequency * (float)i / (float)SAMPLE_RATE
        );
        const float output = fm1_eq_process(state, input);
        if (i >= discard) {
            sum += (double)output * (double)output;
            count++;
        }
    }
    return count == 0u ? 0.0f : sqrtf((float)(sum / (double)count));
}

int main(void)
{
    Fm1EqState state;
    fm1_eq_init(&state);
    assert(fm1_eq_configure(&state, SAMPLE_RATE, 0u, 64u, 64u, 0u) == 1);

    /* Low-cut control changes the low-frequency attenuation. */
    const float low_cut_55 = measure_rms(&state, 40.0f,
                                         SAMPLE_RATE, SAMPLE_RATE / 5u);
    fm1_eq_reset(&state);
    const float pass_500 = measure_rms(&state, 500.0f,
                                       SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(low_cut_55 < pass_500 * 0.70f);

    assert(fm1_eq_configure(&state, SAMPLE_RATE, 127u, 64u, 64u, 0u) == 1);
    fm1_eq_reset(&state);
    const float low_cut_180 = measure_rms(&state, 100.0f,
                                          SAMPLE_RATE, SAMPLE_RATE / 5u);
    fm1_eq_reset(&state);
    const float pass_1000 = measure_rms(&state, 1000.0f,
                                        SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(low_cut_180 < pass_1000 * 0.70f);

    /* The low-mid and presence peaking bands produce measurable boost. */
    assert(fm1_eq_configure(&state, SAMPLE_RATE, 0u, 127u, 64u, 0u) == 1);
    fm1_eq_reset(&state);
    const float low_mid_boost = measure_rms(&state, 260.0f,
                                            SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(fm1_eq_configure(&state, SAMPLE_RATE, 0u, 64u, 64u, 0u) == 1);
    fm1_eq_reset(&state);
    const float low_mid_flat = measure_rms(&state, 260.0f,
                                           SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(low_mid_boost > low_mid_flat * 1.5f);

    assert(fm1_eq_configure(&state, SAMPLE_RATE, 0u, 64u, 127u, 0u) == 1);
    fm1_eq_reset(&state);
    const float presence_boost = measure_rms(&state, 3600.0f,
                                             SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(fm1_eq_configure(&state, SAMPLE_RATE, 0u, 64u, 64u, 0u) == 1);
    fm1_eq_reset(&state);
    const float presence_flat = measure_rms(&state, 3600.0f,
                                            SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(presence_boost > presence_flat * 1.5f);

    /* The high shelf reaches +8 dB in the air band. */
    assert(fm1_eq_configure(&state, SAMPLE_RATE, 0u, 64u, 64u, 127u) == 1);
    fm1_eq_reset(&state);
    const float air_boost = measure_rms(&state, 12000.0f,
                                        SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(fm1_eq_configure(&state, SAMPLE_RATE, 0u, 64u, 64u, 0u) == 1);
    fm1_eq_reset(&state);
    const float air_flat = measure_rms(&state, 12000.0f,
                                       SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(air_boost > air_flat * 1.7f);

    assert(isfinite(fm1_eq_process(&state, NAN)));
    assert(fm1_eq_configure(&state, 7999u, 0u, 64u, 64u, 0u) == 0);
    assert(fm1_eq_configure(NULL, SAMPLE_RATE, 0u, 64u, 64u, 0u) == 0);
    fm1_eq_reset(NULL);

    puts("OK: shared four-band EQ high-pass, peaking bands and high shelf");
    return 0;
}
