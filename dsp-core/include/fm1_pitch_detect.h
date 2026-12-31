#ifndef FM1_PITCH_DETECT_H
#define FM1_PITCH_DETECT_H

#include <stddef.h>
#include <stdint.h>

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
 * Caller owns the 2048-float decimated buffer and normal YIN scratch arrays.
 * The existing direct YIN API retains its 0.008 RMS floor; this path uses
 * 0.0025 for both the original-frame gate and decimated YIN core. */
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
