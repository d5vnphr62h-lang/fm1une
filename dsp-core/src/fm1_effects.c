#include "fm1_effects.h"
#include "fm1_output.h"

#include <math.h>
#include <stddef.h>
#include <string.h>

#define FM1_EFFECTS_PI 3.14159265358979323846f
#define FM1_EFFECTS_FEEDBACK_MAX 0.55f

uint32_t fm1_effects_required_delay_samples(uint32_t sample_rate)
{
    if (sample_rate < FM1_EFFECTS_MIN_SAMPLE_RATE ||
        sample_rate > FM1_EFFECTS_MAX_SAMPLE_RATE) return 0u;
    return (uint32_t)((float)sample_rate * FM1_EFFECTS_DELAY_SECONDS);
}

int fm1_effects_configure(Fm1EffectsState *state,
                         uint32_t sample_rate,
                         float *feedback_buffer,
                         uint32_t feedback_buffer_samples)
{
    if (state == NULL || feedback_buffer == NULL) return 0;
    const uint32_t required = fm1_effects_required_delay_samples(sample_rate);
    if (required == 0u || feedback_buffer_samples < required) return 0;

    memset(state, 0, sizeof(*state));
    memset(feedback_buffer, 0, (size_t)required * sizeof(float));
    state->feedback_buffer = feedback_buffer;
    state->feedback_buffer_samples = required;
    state->sample_rate = sample_rate;
    state->initialized = 1u;
    return 1;
}

void fm1_effects_reset(Fm1EffectsState *state)
{
    if (state == NULL || state->initialized == 0u) return;
    if (state->feedback_buffer != NULL) {
        memset(state->feedback_buffer, 0,
               (size_t)state->feedback_buffer_samples * sizeof(float));
    }
    state->feedback_index = 0u;
    state->robot_phase = 0.0f;
    state->telephone_high = 0.0f;
    state->telephone_low = 0.0f;
    state->telephone_input = 0.0f;
}

float fm1_effects_process(Fm1EffectsState *state,
                          float input,
                          unsigned algorithm,
                          unsigned output_level,
                          unsigned feedback_enabled,
                          unsigned bypass)
{
    float effected = isfinite(input) ? input : 0.0f;
    if (state == NULL || state->initialized == 0u ||
        state->feedback_buffer == NULL || state->feedback_buffer_samples == 0u) {
        return fm1_output_apply_gain(effected, output_level);
    }

    const int is_bypassed = bypass != 0u;
    const int feedback_active = !is_bypassed && feedback_enabled != 0u;

    if (!is_bypassed && algorithm == 1u) {
        effected *= sinf(state->robot_phase);
        state->robot_phase += 2.0f * FM1_EFFECTS_PI * 42.0f /
                              (float)state->sample_rate;
        if (state->robot_phase >= 2.0f * FM1_EFFECTS_PI) {
            state->robot_phase -= 2.0f * FM1_EFFECTS_PI;
        }
    } else if (!is_bypassed && algorithm == 2u) {
        const float hp_coefficient =
            expf(-2.0f * FM1_EFFECTS_PI * 280.0f / (float)state->sample_rate);
        const float lp_coefficient =
            1.0f - expf(-2.0f * FM1_EFFECTS_PI * 3400.0f /
                        (float)state->sample_rate);
        state->telephone_high = hp_coefficient *
            (state->telephone_high + effected - state->telephone_input);
        state->telephone_input = effected;
        state->telephone_low += lp_coefficient *
            (state->telephone_high - state->telephone_low);
        effected = state->telephone_low;
    }

    float capture = fm1_output_apply_gain(effected, output_level);
    const float delayed = state->feedback_buffer[state->feedback_index];
    if (feedback_active) {
        const unsigned level = output_level > 127u ? 127u : output_level;
        const float feedback = ((float)level / 127.0f) *
                               FM1_EFFECTS_FEEDBACK_MAX;
        capture += delayed * feedback;
        float next = effected + delayed * feedback;
        if (next > 1.0f) next = 1.0f;
        if (next < -1.0f) next = -1.0f;
        state->feedback_buffer[state->feedback_index] = next;
    } else {
        state->feedback_buffer[state->feedback_index] = 0.0f;
    }
    state->feedback_index++;
    if (state->feedback_index >= state->feedback_buffer_samples) {
        state->feedback_index = 0u;
    }

    if (!is_bypassed) {
        const float drive = algorithm == 1u ? 2.8f :
                            (feedback_active ? 1.35f : 1.15f);
        capture = tanhf(capture * drive) / drive;
    }
    return isfinite(capture) ? capture : 0.0f;
}
