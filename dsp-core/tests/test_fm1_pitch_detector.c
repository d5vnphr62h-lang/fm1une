#include "fm1_pitch_detector.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>

#define SAMPLE_RATE 48000u
#define TWO_PI 6.28318530717958647692f

static void feed_tone(Fm1PitchDetectorState *state, float hz,
                      float amplitude, uint32_t sample_rate, int harmonics)
{
    for (uint32_t i = 0u; i < FM1_PITCH_DETECTOR_WINDOW; ++i) {
        const float phase = TWO_PI * hz * (float)i / (float)sample_rate;
        float sample = amplitude * sinf(phase);
        if (harmonics != 0) {
            sample += 0.15f * sinf(2.0f * phase);
            sample += 0.08f * sinf(3.0f * phase);
            sample += 0.04f * sinf(4.0f * phase);
        }
        fm1_pitch_detector_push(state, sample);
    }
}

static void assert_detects(Fm1PitchDetectorState *state, float expected_hz,
                           float tolerance_hz, int harmonics)
{
    float hz = 0.0f;
    float confidence = 0.0f;
    fm1_pitch_detector_reset(state);
    feed_tone(state, expected_hz, 0.25f, state->sample_rate, harmonics);
    assert(fm1_pitch_detector_estimate(state, &hz, &confidence) == 1);
    assert(fabsf(hz - expected_hz) < tolerance_hz);
    assert(confidence > 0.70f && confidence <= 1.0f);
}

int main(void)
{
    Fm1PitchDetectorState state;
    assert(fm1_pitch_detector_init(&state, SAMPLE_RATE) == 1);

    float hz = -1.0f;
    float confidence = -1.0f;
    assert(fm1_pitch_detector_estimate(&state, &hz, &confidence) == 0);
    assert(hz == 0.0f && confidence == 0.0f);

    assert_detects(&state, 220.0f, 4.0f, 0);
    assert_detects(&state, 440.0f, 6.0f, 0);

    /* Exercise both documented edges of the 65–1000 Hz estimator range. */
    assert_detects(&state, 65.0f, 2.0f, 0);
    assert_detects(&state, 1000.0f, 10.0f, 0);

    /* A harmonic-rich voice-like tone must resolve to its fundamental. */
    assert_detects(&state, 110.0f, 4.0f, 1);

    fm1_pitch_detector_reset(&state);
    feed_tone(&state, 220.0f, 0.001f, SAMPLE_RATE, 0);
    assert(fm1_pitch_detector_estimate(&state, &hz, &confidence) == 0);
    assert(hz == 0.0f && confidence == 0.0f);

    fm1_pitch_detector_reset(&state);
    for (uint32_t i = 0u; i < FM1_PITCH_DETECTOR_WINDOW; ++i) {
        fm1_pitch_detector_push(&state, NAN);
    }
    assert(fm1_pitch_detector_estimate(&state, &hz, &confidence) == 0);
    assert(isfinite(hz) && isfinite(confidence));

    /* The 2048-sample frame supports the full 65 Hz floor through 66.495 kHz. */
    assert(fm1_pitch_detector_init(&state, 66495u) == 1);
    assert_detects(&state, 65.0f, 1.0f, 0);
    assert(fm1_pitch_detector_init(&state, 66496u) == 0);
    assert(fm1_pitch_detector_init(&state, 96000u) == 0);
    assert(fm1_pitch_detector_init(&state, 7999u) == 0);
    assert(fm1_pitch_detector_init(NULL, SAMPLE_RATE) == 0);
    fm1_pitch_detector_reset(NULL);
    fm1_pitch_detector_push(NULL, 0.5f);

    puts("OK: portable YIN F0 detector range edges, harmonics, silence and reset");
    return 0;
}
