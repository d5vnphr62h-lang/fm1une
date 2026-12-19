#ifndef FM1_PITCH_DETECTOR_H
#define FM1_PITCH_DETECTOR_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define FM1_PITCH_DETECTOR_WINDOW 2048u
#define FM1_PITCH_DETECTOR_LAGS 1024u

typedef struct {
    float samples[FM1_PITCH_DETECTOR_WINDOW];
    float difference[FM1_PITCH_DETECTOR_LAGS];
    float cmnd[FM1_PITCH_DETECTOR_LAGS];
    uint32_t sample_rate;
    uint32_t write_index;
    uint32_t sample_count;
    float last_hz;
    float last_confidence;
    uint8_t initialized;
} Fm1PitchDetectorState;

/* Portable YIN-style F0 estimator (65–1000 Hz, 8–66495 Hz sample rate).
 * Higher input rates must be explicitly downsampled by the platform adapter;
 * accepting them here would silently raise the detector's low-frequency floor.
 */
int fm1_pitch_detector_init(Fm1PitchDetectorState *state, uint32_t sample_rate);
void fm1_pitch_detector_reset(Fm1PitchDetectorState *state);
void fm1_pitch_detector_push(Fm1PitchDetectorState *state, float sample);
/* Returns 1 for a voiced estimate; 0 for silence, unvoiced or insufficient data. */
int fm1_pitch_detector_estimate(Fm1PitchDetectorState *state,
                                float *frequency_hz,
                                float *confidence);

#ifdef __cplusplus
}
#endif

#endif
