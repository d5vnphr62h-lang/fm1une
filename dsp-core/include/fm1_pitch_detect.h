#ifndef FM1_PITCH_DETECT_H
#define FM1_PITCH_DETECT_H

#include <stddef.h>
#include <stdint.h>

/* Canonical lag-bounded YIN variant. Unlike the fixed-overlap detector above,
 * each lag uses its full N-lag overlap. The search band is derived from the
 * documented 65..1000 Hz pitch range. Caller supplies two scratch arrays
 * with at least sample_count/2 float elements. */
int fm1_pitch_detect_yin_lag_bounded(const float *samples,
                                     size_t sample_count,
                                     uint32_t sample_rate,
                                     float *difference,
                                     float *cmnd,
                                     size_t scratch_count,
                                     Fm1PitchEstimate *estimate);

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    float frequency_hz;
    float confidence;
    float rms;
    uint8_t voiced;
} Fm1PitchEstimate;

/* Allocation-free YIN-style detector. Caller provides difference and CMND
 * scratch arrays, each with at least sample_count/2 float elements.
 * Input is mono float PCM. Returns 1 for a valid voiced estimate, 0 otherwise. */
int fm1_pitch_detect_yin(const float *samples,
                         size_t sample_count,
                         uint32_t sample_rate,
                         float *difference,
                         float *cmnd,
                         size_t scratch_count,
                         Fm1PitchEstimate *estimate);

/* Anti-aliased factor-2 front end for a 4096-sample input frame.
 * The caller owns a 2048-float decimated buffer plus the normal YIN scratch
 * arrays (each at least 1024 floats). Detection runs at sample_rate/2.
 * Intended for 44.1/48 kHz input and preserves the 65 Hz lower boundary. */
int fm1_pitch_detect_yin_decimated(const float *samples,
                                   size_t sample_count,
                                   uint32_t sample_rate,
                                   float *decimated,
                                   size_t decimated_capacity,
                                   float *difference,
                                   float *cmnd,
                                   size_t scratch_count,
                                   Fm1PitchEstimate *estimate);

#ifdef __cplusplus
}
#endif

#endif
