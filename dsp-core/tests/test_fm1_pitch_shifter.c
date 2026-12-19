#include "fm1_pitch_shifter.h"

#include <assert.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>

#define TEST_SAMPLE_RATE 48000u
#define TEST_FRAMES (TEST_SAMPLE_RATE * 2u)

static float measure_positive_crossing_hz(const float *samples,
                                          uint32_t start,
                                          uint32_t end,
                                          uint32_t sample_rate)
{
    uint32_t crossings = 0u;
    for (uint32_t i = start + 1u; i < end; ++i) {
        if (samples[i - 1u] < 0.0f && samples[i] >= 0.0f) crossings++;
    }
    return (float)crossings * (float)sample_rate /
           (float)(end - start);
}

int main(void)
{
    Fm1PitchShifter shifter;
    assert(fm1_pitch_shifter_init(&shifter, TEST_SAMPLE_RATE) == 1);
    assert(shifter.buffer_length <= FM1_PITCH_SHIFTER_BUFFER_CAPACITY);
    assert(fm1_pitch_shifter_init(&shifter, 7999u) == 0);
    assert(fm1_pitch_shifter_init(&shifter, 96000u) == 0);
    assert(fm1_pitch_shifter_init(NULL, TEST_SAMPLE_RATE) == 0);

    /* Unity ratio is sample-exact and non-finite input is contained. */
    assert(fm1_pitch_shifter_init(&shifter, TEST_SAMPLE_RATE) == 1);
    for (uint32_t i = 0u; i < 256u; ++i) {
        const float input = sinf((float)i * 0.071f);
        const float output = fm1_pitch_shifter_process(&shifter, input, 1.0f);
        assert(output == input);
    }
    assert(fm1_pitch_shifter_process(&shifter, NAN, 1.0f) == 0.0f);

    /* Exercise octave-up and octave-down shifts on a sustained 440 Hz tone. */
    static float up_output[TEST_FRAMES];
    static float down_output[TEST_FRAMES];
    assert(fm1_pitch_shifter_init(&shifter, TEST_SAMPLE_RATE) == 1);
    for (uint32_t i = 0u; i < TEST_FRAMES; ++i) {
        const float input = sinf(2.0f * 3.14159265358979323846f *
                                 440.0f * (float)i / (float)TEST_SAMPLE_RATE);
        up_output[i] = fm1_pitch_shifter_process(&shifter, input, 2.0f);
        assert(isfinite(up_output[i]));
    }
    float up_hz = measure_positive_crossing_hz(
        up_output, TEST_SAMPLE_RATE / 4u,
        TEST_SAMPLE_RATE * 7u / 4u, TEST_SAMPLE_RATE);
    assert(up_hz > 850.0f && up_hz < 910.0f);

    assert(fm1_pitch_shifter_init(&shifter, TEST_SAMPLE_RATE) == 1);
    for (uint32_t i = 0u; i < TEST_FRAMES; ++i) {
        const float input = sinf(2.0f * 3.14159265358979323846f *
                                 440.0f * (float)i / (float)TEST_SAMPLE_RATE);
        down_output[i] = fm1_pitch_shifter_process(&shifter, input, 0.5f);
        assert(isfinite(down_output[i]));
    }
    float down_hz = measure_positive_crossing_hz(
        down_output, TEST_SAMPLE_RATE / 4u,
        TEST_SAMPLE_RATE * 7u / 4u, TEST_SAMPLE_RATE);
    assert(down_hz > 200.0f && down_hz < 240.0f);

    /* Reset is deterministic and ratios are bounded to the supported octave. */
    fm1_pitch_shifter_reset(&shifter);
    assert(shifter.write_index == 0u);
    assert(shifter.phase == 0.0f);
    assert(fm1_pitch_shifter_process(&shifter, 0.25f, INFINITY) == 0.25f);
    fm1_pitch_shifter_reset(NULL);

    puts("OK: fixed-memory pitch shifter unity, octave range and reset");
    return 0;
}
