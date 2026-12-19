#ifndef FM1_CHARACTER_H
#define FM1_CHARACTER_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    FM1_CHARACTER_CLEAN = 0,
    FM1_CHARACTER_ROBOT = 1,
    FM1_CHARACTER_TELEPHONE = 2
} Fm1CharacterMode;

typedef struct {
    float phase;
    float telephone_low;
    float telephone_high;
    float telephone_input;
    float telephone_highpass_coefficient;
    float telephone_lowpass_coefficient;
    uint32_t sample_rate;
    uint8_t mode;
    uint8_t initialized;
} Fm1CharacterState;

int fm1_character_configure(Fm1CharacterState *state,
                            uint32_t sample_rate,
                            unsigned mode);
void fm1_character_reset(Fm1CharacterState *state);
float fm1_character_process(Fm1CharacterState *state, float input);

#ifdef __cplusplus
}
#endif

#endif
