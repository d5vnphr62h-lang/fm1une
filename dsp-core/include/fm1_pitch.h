#ifndef FM1_PITCH_H
#define FM1_PITCH_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    uint8_t root_pc;       /* 0..11, where 0 is C */
    uint16_t scale_mask;   /* Relative to root_pc; bit 0 is root */
    float dt_s;            /* Control interval in seconds */
} Fm1ScaleContext;

typedef struct {
    float current_semitones;
    float target_semitones;
    uint8_t initialized;
} Fm1PitchSlew;

/* Returns the nearest enabled absolute pitch class (0..11). Empty mask passes input through. */
int fm1_quantize_pitch_class(int pitch_class, const Fm1ScaleContext *context);

/* Returns target/root frequency ratio. Invalid pointers or non-finite inputs return 1.0f. */
float fm1_pitch_slew_ratio(Fm1PitchSlew *state,
                           const Fm1ScaleContext *context,
                           uint8_t source_midi_note,
                           int target_pitch_class,
                           int octave_offset,
                           uint8_t retune,
                           float modulation_cents);

#ifdef __cplusplus
}
#endif

#endif
