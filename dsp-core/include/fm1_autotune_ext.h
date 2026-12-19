#ifndef FM1_AUTOTUNE_EXT_H
#define FM1_AUTOTUNE_EXT_H

#include "fm1_pitch.h"
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef enum { FM1_MODE_SMOOTH = 0, FM1_MODE_EDGE = 1 } Fm1AutoTuneMode;
typedef enum {
    FM1_RANGE_HIGH_VOICE = 0,
    FM1_RANGE_MID_VOICE = 1,
    FM1_RANGE_LOW_VOICE = 2,
    FM1_RANGE_INSTRUMENT = 3
} Fm1AutoTuneInputRange;

typedef struct {
    uint8_t mode;
    uint8_t input_type;
    uint8_t tracking;       /* 0..100 */
    float detune_cents;     /* -100..+100 */
    uint8_t octave_sync;
    uint16_t bypass_mask;   /* 12 pitch classes; bit 0 = C; used when octave_sync is true */
    uint8_t note_bypass_mask[16]; /* 128 individual MIDI notes when octave_sync is false */
    uint8_t midi_perform;
    int8_t transpose_st;    /* -12..+12; ignored in Classic */
} Fm1AutoTuneExtConfig;

void fm1_autotune_ext_defaults(Fm1AutoTuneExtConfig *cfg);
int fm1_autotune_ext_validate(Fm1AutoTuneExtConfig *cfg);
int fm1_autotune_ext_range_bounds(uint8_t input_type, float *min_hz, float *max_hz);
int fm1_autotune_ext_is_pc_bypassed(const Fm1AutoTuneExtConfig *cfg, int midi_note);
int fm1_autotune_ext_is_note_bypassed(const Fm1AutoTuneExtConfig *cfg, int midi_note);
int fm1_autotune_ext_set_note_bypassed(Fm1AutoTuneExtConfig *cfg, int midi_note, int bypassed);
int fm1_autotune_ext_resolve_target(const Fm1AutoTuneExtConfig *cfg,
                                    int detected_midi, int scale_target_midi,
                                    int midi_target, int *target_out);
float fm1_autotune_ext_apply_ratio(const Fm1AutoTuneExtConfig *cfg,
                                   float base_ratio, float modulation_cents);

#ifdef __cplusplus
}
#endif
#endif
