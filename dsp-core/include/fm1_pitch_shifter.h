#ifndef FM1_PITCH_SHIFTER_H
#define FM1_PITCH_SHIFTER_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define FM1_PITCH_SHIFTER_BUFFER_CAPACITY 4096u

typedef struct {
    float buffer[FM1_PITCH_SHIFTER_BUFFER_CAPACITY];
    uint32_t sample_rate;
    uint32_t buffer_length;
    uint32_t delay_span;
    uint32_t minimum_delay;
    uint32_t write_index;
    float phase;
    uint8_t initialized;
} Fm1PitchShifter;

/*
 * Fixed-memory dual-head delay-line pitch shifter.
 * Supports 8–88 kHz and pitch ratios 0.25–4.0; uses a 40 ms delay span
 * plus a 5 ms minimum delay.
 * No allocation, locks, or platform APIs are used in process().
 */
int fm1_pitch_shifter_init(Fm1PitchShifter *state, uint32_t sample_rate);
void fm1_pitch_shifter_reset(Fm1PitchShifter *state);
float fm1_pitch_shifter_process(Fm1PitchShifter *state,
                                float input,
                                float ratio);

#ifdef __cplusplus
}
#endif

#endif
