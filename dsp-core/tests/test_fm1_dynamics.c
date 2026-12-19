#include "fm1_dynamics.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>

#define SAMPLE_RATE 48000u
#define TWO_PI 6.28318530717958647692f

static float run_sine_rms(Fm1DynamicsState *state,
                          float frequency,
                          float amplitude,
                          unsigned frames,
                          unsigned discard)
{
    double sum = 0.0;
    unsigned count = 0u;
    for (unsigned i = 0u; i < frames; ++i) {
        const float input = amplitude * sinf(
            TWO_PI * frequency * (float)i / (float)SAMPLE_RATE
        );
        const float output = fm1_dynamics_process(state, input);
        if (i >= discard) {
            sum += (double)output * (double)output;
            count++;
        }
    }
    return count == 0u ? 0.0f : sqrtf((float)(sum / (double)count));
}

int main(void)
{
    Fm1DynamicsState state;
    fm1_dynamics_init(&state);
    assert(fm1_dynamics_configure(&state, SAMPLE_RATE, 127u, 24u,
                                  127u, 0u, 0u, 0u) == 1);
    assert(fabsf(fm1_dynamics_process(&state, 0.5f) - 0.5f) < 1e-6f);
    assert(fm1_dynamics_process(&state, NAN) == 0.0f);

    /* 70 Hz high-pass attenuates low-frequency handling noise. */
    assert(fm1_dynamics_configure(&state, SAMPLE_RATE, 127u, 0u,
                                  127u, 0u, 0u, 1u) == 1);
    const float low_rms = run_sine_rms(&state, 40.0f, 0.5f,
                                       SAMPLE_RATE, SAMPLE_RATE / 5u);
    fm1_dynamics_reset(&state);
    const float high_rms = run_sine_rms(&state, 1000.0f, 0.5f,
                                        SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(low_rms < high_rms * 0.70f);

    /* Gate closes on a quiet signal and opens on a strong voiced signal. */
    assert(fm1_dynamics_configure(&state, SAMPLE_RATE, 127u, 127u,
                                  127u, 0u, 0u, 1u) == 1);
    const float closed_rms = run_sine_rms(&state, 1000.0f, 0.01f,
                                          SAMPLE_RATE / 2u, SAMPLE_RATE / 10u);
    assert(closed_rms < 0.001f);
    const float open_rms = run_sine_rms(&state, 1000.0f, 0.5f,
                                        SAMPLE_RATE / 2u, SAMPLE_RATE / 10u);
    assert(open_rms > 0.20f);

    /* Strong compression reduces a signal well above the configured threshold. */
    assert(fm1_dynamics_configure(&state, SAMPLE_RATE, 127u, 0u,
                                  64u, 127u, 0u, 1u) == 1);
    const float compressed_rms = run_sine_rms(&state, 1000.0f, 0.8f,
                                              SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(compressed_rms < 0.40f);

    /* Makeup gain is applied after compression; controls remain bounded. */
    assert(fm1_dynamics_configure(&state, SAMPLE_RATE, 127u, 0u,
                                  127u, 0u, 127u, 1u) == 1);
    const float makeup_rms = run_sine_rms(&state, 1000.0f, 0.1f,
                                          SAMPLE_RATE, SAMPLE_RATE / 5u);
    assert(makeup_rms > 0.13f);

    assert(fm1_dynamics_configure(&state, 7999u, 127u, 0u,
                                  127u, 0u, 0u, 1u) == 0);
    assert(fm1_dynamics_configure(NULL, SAMPLE_RATE, 127u, 0u,
                                  127u, 0u, 0u, 1u) == 0);
    fm1_dynamics_reset(NULL);

    puts("OK: shared input gain, 70 Hz high-pass, gate and compressor");
    return 0;
}
