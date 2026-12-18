#ifndef FM1_PITCH_H
#define FM1_PITCH_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    uint8_t voiced;
    uint8_t jump_confirmations;
    float last_hz;
    float candidate_hz;
    float enter_confidence;
    float exit_confidence;
    float max_jump_ratio;
} Fm1PitchGuard;

/* Confidence hysteresis and transient octave-jump rejection shared by all targets. */
void fm1_pitch_guard_init(Fm1PitchGuard *guard);
int fm1_pitch_guard_filter(Fm1PitchGuard *guard,
                           float hz,
                           float confidence,
                           float *out_hz);

typedef struct {
    uint8_t root_pc;       /* 0..11, where 0 is C */
    uint16_t scale_mask;   /* Relative to root_pc; bit 0 is root */
    float dt_s;            /* Control interval in seconds; invalid values use 5 ms */
} Fm1ScaleContext;

typedef struct {
    float current_semitones;
    float target_semitones;
    uint8_t initialized;
} Fm1PitchSlew;

/* Returns the nearest enabled absolute pitch class (0..11). Empty mask passes input through. */
int fm1_quantize_pitch_class(int pitch_class, const Fm1ScaleContext *context);

/* Quantizes an absolute MIDI note while preserving its nearest octave. */
int fm1_quantize_midi_note(int midi_note, const Fm1ScaleContext *context);

/*
 * Returns target frequency / source frequency. source_midi_note is the input
 * note anchor; target_pitch_class is quantized against context. octave_offset
 * is bounded to +/-8 octaves and modulation_cents to +/-1200 cents.
 * Invalid pointers or non-finite modulation return 1.0f. Invalid dt_s uses 5 ms.
 * A non-finite or out-of-range initialized state is reset before processing.
 */
/* Absolute MIDI-note target variant; target note is not scale-quantized. */
float fm1_pitch_slew_note_ratio(Fm1PitchSlew *state,
                                const Fm1ScaleContext *context,
                                uint8_t source_midi_note,
                                int target_midi_note,
                                uint8_t retune,
                                float modulation_cents);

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
