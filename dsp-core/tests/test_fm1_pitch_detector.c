#include "fm1_pitch_detector.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>

#define SAMPLE_RATE 48000u
#define TWO_PI 6.28318530717958647692f

static void feed_sine(Fm1PitchDetectorState *state, float hz, float amplitude)
{
    for (uint32_t i = 0u; i < FM1_PITCH_DETECTOR_WINDOW; ++i) {
        const float sample = amplitude *
            sinf(TWO_PI * hz * (float)i / (float)SAMPLE_RATE);
        fm1_pitch_detector_push(state, sample);
    }
}

int main(void)
{
    Fm1PitchDetectorState state;
    assert(fm1_pitch_detector_init(&state, SAMPLE_RATE) == 1);

    float hz = -1.0f;
    float confidence = -1.0f;
    assert(fm1_pitch_detector_estimate(&state, &hz, &confidence) == 0);
    assert(hz == 0.0f && confidence == 0.0f);

    feed_sine(&state, 220.0f, 0.25f);
    assert(fm1_pitch_detector_estimate(&state, &hz, &confidence) == 1);
    assert(fabsf(hz - 220.0f) < 4.0f);
    assert(confidence > 0.70f && confidence <= 1.0f);

    fm1_pitch_detector_reset(&state);
    feed_sine(&state, 440.0f, 0.25f);
    assert(fm1_pitch_detector_estimate(&state, &hz, &confidence) == 1);
    assert(fabsf(hz - 440.0f) < 6.0f);
    assert(confidence > 0.70f);

    fm1_pitch_detector_reset(&state);
    feed_sine(&state, 220.0f, 0.001f);
    assert(fm1_pitch_detector_estimate(&state, &hz, &confidence) == 0);
    assert(hz == 0.0f && confidence == 0.0f);

    fm1_pitch_detector_reset(&state);
    for (uint32_t i = 0u; i < FM1_PITCH_DETECTOR_WINDOW; ++i) {
        fm1_pitch_detector_push(&state, NAN);
    }
    assert(fm1_pitch_detector_estimate(&state, &hz, &confidence) == 0);
    assert(isfinite(hz) && isfinite(confidence));

    assert(fm1_pitch_detector_init(&state, 7999u) == 0);
    assert(fm1_pitch_detector_init(NULL, SAMPLE_RATE) == 0);
    fm1_pitch_detector_reset(NULL);
    fm1_pitch_detector_push(NULL, 0.5f);

    puts("OK: portable YIN F0 detector voiced, unvoiced, silence and reset behavior");
    return 0;
}
