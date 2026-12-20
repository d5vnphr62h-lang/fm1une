#include "fm1_pitch_detect.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

#define PI 3.14159265358979323846

static void make_tone(float *samples, size_t count, uint32_t rate,
                      float hz, float amplitude)
{
    for (size_t i = 0; i < count; ++i) {
        samples[i] = amplitude * sinf((float)(2.0 * PI) * hz *
                                      (float)i / (float)rate);
    }
}

int main(void)
{
    enum { N = 2048, SCRATCH = 1024 };
    float samples[N];
    float difference[SCRATCH];
    float cmnd[SCRATCH];
    Fm1PitchEstimate estimate;

    make_tone(samples, N, 48000u, 220.0f, 0.5f);
    assert(fm1_pitch_detect_yin(samples, N, 48000u, difference, cmnd,
                                SCRATCH, &estimate));
    assert(estimate.voiced == 1u);
    assert(fabsf(estimate.frequency_hz - 220.0f) < 2.0f);
    assert(estimate.confidence > 0.85f);

    make_tone(samples, N, 44100u, 440.0f, 0.35f);
    assert(fm1_pitch_detect_yin(samples, N, 44100u, difference, cmnd,
                                SCRATCH, &estimate));
    assert(fabsf(estimate.frequency_hz - 440.0f) < 3.0f);

    memset(samples, 0, sizeof(samples));
    assert(!fm1_pitch_detect_yin(samples, N, 48000u, difference, cmnd,
                                 SCRATCH, &estimate));
    assert(estimate.voiced == 0u);
    assert(estimate.frequency_hz == 0.0f);

    make_tone(samples, N, 48000u, 220.0f, 0.5f);
    assert(!fm1_pitch_detect_yin(samples, N, 48000u, difference, cmnd,
                                 SCRATCH - 1u, &estimate));
    assert(!fm1_pitch_detect_yin(samples, N, 48000u, difference, cmnd,
                                 SCRATCH, NULL));
    assert(!fm1_pitch_detect_yin(NULL, N, 48000u, difference, cmnd,
                                 SCRATCH, &estimate));

    puts("FM1 YIN pitch detector tests passed");
    return 0;
}
