#ifndef FM1_PITCH_PROFILE_H
#define FM1_PITCH_PROFILE_H
#include "fm1_pitch.h"
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef enum { FM1_PITCH_PROFILE_SMOOTH=0, FM1_PITCH_PROFILE_EDGE=1 } Fm1PitchProfileMode;
typedef enum { FM1_SOURCE_HIGH_VOICE=0,FM1_SOURCE_MID_VOICE=1,FM1_SOURCE_LOW_VOICE=2,FM1_SOURCE_INSTRUMENT=3 } Fm1PitchSourceRange;
typedef struct { uint8_t mode,source_range,tracking; float detune_cents; uint8_t octave_sync; uint16_t bypass_mask; uint8_t note_bypass_mask[16]; uint8_t midi_target; int8_t transpose_st; } Fm1PitchProfileConfig;
void fm1_pitch_profile_defaults(Fm1PitchProfileConfig*);
int fm1_pitch_profile_validate(Fm1PitchProfileConfig*);
int fm1_pitch_profile_range_bounds(uint8_t,float*,float*);
int fm1_pitch_profile_is_pc_bypassed(const Fm1PitchProfileConfig*,int);
int fm1_pitch_profile_is_note_bypassed(const Fm1PitchProfileConfig*,int);
int fm1_pitch_profile_set_note_bypassed(Fm1PitchProfileConfig*,int,int);
int fm1_pitch_profile_resolve_target(const Fm1PitchProfileConfig*,int,int,int,int*);
float fm1_pitch_profile_apply_ratio(const Fm1PitchProfileConfig*,float,float);
#ifdef __cplusplus
}
#endif
#endif
