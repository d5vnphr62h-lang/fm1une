#include "fm1_character.h"

#include <math.h>
#include <stddef.h>
#include <string.h>

#define FM1_CHARACTER_PI 3.14159265358979323846f
#define FM1_CHARACTER_TWO_PI (2.0f * FM1_CHARACTER_PI)

int fm1_character_configure(Fm1CharacterState *state,
                            uint32_t sample_rate,
                            unsigned mode)
{
    if (state == NULL || sample_rate < 8000u || sample_rate > 192000u ||
        mode > (unsigned)FM1_CHARACTER_TELEPHONE) {
        return 0;
    }

    const uint8_t reset_required =
        (uint8_t)(state->initialized == 0u ||
                  state->sample_rate != sample_rate ||
                  state->mode != (uint8_t)mode);
    state->sample_rate = sample_rate;
    state->mode = (uint8_t)mode;
    state->telephone_highpass_coefficient =
        expf(-FM1_CHARACTER_TWO_PI * 280.0f / (float)sample_rate);
    state->telephone_lowpass_coefficient =
        1.0f - expf(-FM1_CHARACTER_TWO_PI * 3400.0f / (float)sample_rate);
    state->initialized = 1u;
    if (reset_required != 0u) fm1_character_reset(state);
    return 1;
}

void fm1_character_reset(Fm1CharacterState *state)
{
    if (state == NULL) return;
    state->phase = 0.0f;
    state->telephone_low = 0.0f;
    state->telephone_high = 0.0f;
    state->telephone_input = 0.0f;
}

float fm1_character_process(Fm1CharacterState *state, float input)
{
    const float finite_input = isfinite(input) ? input : 0.0f;
    if (state == NULL || state->initialized == 0u ||
        state->mode == (uint8_t)FM1_CHARACTER_CLEAN) {
        return finite_input;
    }

    if (state->mode == (uint8_t)FM1_CHARACTER_ROBOT) {
        const float output = finite_input * sinf(state->phase);
        state->phase += FM1_CHARACTER_TWO_PI * 42.0f /
                        (float)state->sample_rate;
        if (state->phase >= FM1_CHARACTER_TWO_PI) {
            state->phase -= FM1_CHARACTER_TWO_PI;
        }
        return isfinite(output) ? output : 0.0f;
    }

    if (state->mode == (uint8_t)FM1_CHARACTER_TELEPHONE) {
        state->telephone_high =
            state->telephone_highpass_coefficient *
            (state->telephone_high + finite_input - state->telephone_input);
        state->telephone_input = finite_input;
        state->telephone_low += state->telephone_lowpass_coefficient *
            (state->telephone_high - state->telephone_low);
        return isfinite(state->telephone_low) ? state->telephone_low : 0.0f;
    }

    return finite_input;
}
