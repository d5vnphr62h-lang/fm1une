#ifndef FM1_PITCH_PROFILE_H
#define FM1_PITCH_PROFILE_H

#include "fm1_pitch.h"
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef enum { FM1_PITCH_PROFILE_SMOOTH = 0, FM1_PITCH_PROFILE_EDGE = 1 } Fm1PitchProfileMode;
typedef enum {
    FM1_SOURCE_HIGH_VOICE = 0,
    FM1_SOURCE_MID_VOICE = 1,
    FM1_SOURCE_LOW_VOICE = 2,
    FM1_SOURCE_INSTRUMENT = 3
} Fm1PitchSourceRange;

typedef struct {
    uint8_t mode;
    uint8_t source_range;
    uint8_t tracking;       /* 0..100 */
    float detune_cents;     /* -100..+100 */
    uint8_t octave_sync;
    uint16_t bypass_mask;   /* 12 pitch classes; bit 0 = C; used when octave_sync is true */
    uint8_t note_bypass_mask[16]; /* 128 individual MIDI notes when octave_sync is false */
    uint8_t midi_target;
    int8_t transpose_st;    /* -12..+12; ignored in Edge profile */
} Fm1PitchProfileConfig;

void fm1_pitch_profile_defaults(Fm1PitchProfileConfig *cfg);
int fm1_pitch_profile_validate(Fm1PitchProfileConfig *cfg);
int fm1_pitch_profile_range_bounds(uint8_t source_range, float *min_hz, float *max_hz);
int fm1_pitch_profile_is_pc_bypassed(const Fm1PitchProfileConfig *cfg, int midi_note);
int fm1_pitch_profile_is_note_bypassed(const Fm1PitchProfileConfig *cfg, int midi_note);
int fm1_pitch_profile_set_note_bypassed(Fm1PitchProfileConfig *cfg, int midi_note, int bypassed);
int fm1_pitch_profile_resolve_target(const Fm1PitchProfileConfig *cfg,
                                    int detected_midi, int scale_target_midi,
                                    int midi_target, int *target_out);
float fm1_pitch_profile_apply_ratio(const Fm1PitchProfileConfig *cfg,
                                   float base_ratio, float modulation_cents);

#ifdef __cplusplus
}
#endif
#endif
