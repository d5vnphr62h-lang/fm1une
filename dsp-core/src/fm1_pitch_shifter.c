#include "fm1_pitch_shifter.h"

#include <math.h>
#include <stddef.h>
#include <string.h>

#define FM1_PITCH_SHIFTER_MIN_SAMPLE_RATE 8000u
#define FM1_PITCH_SHIFTER_MAX_SAMPLE_RATE 88000u
#define FM1_PITCH_SHIFTER_PI 3.14159265358979323846f

int fm1_pitch_shifter_init(Fm1PitchShifter *state, uint32_t sample_rate)
{
    if (state == NULL || sample_rate < FM1_PITCH_SHIFTER_MIN_SAMPLE_RATE ||
        sample_rate > FM1_PITCH_SHIFTER_MAX_SAMPLE_RATE) {
        return 0;
    }

    memset(state, 0, sizeof(*state));
    state->sample_rate = sample_rate;
    state->delay_span = (uint32_t)((float)sample_rate * 0.040f);
    state->minimum_delay = (uint32_t)((float)sample_rate * 0.005f);
    state->buffer_length = state->delay_span + state->minimum_delay + 8u;
    if (state->delay_span == 0u || state->minimum_delay == 0u ||
        state->buffer_length > FM1_PITCH_SHIFTER_BUFFER_CAPACITY) {
        memset(state, 0, sizeof(*state));
        return 0;
    }

    state->initialized = 1u;
    return 1;
}

void fm1_pitch_shifter_reset(Fm1PitchShifter *state)
{
    if (state == NULL || state->initialized == 0u) return;
    memset(state->buffer, 0, sizeof(state->buffer));
    state->write_index = 0u;
    state->phase = 0.0f;
}

static float read_interpolated(const Fm1PitchShifter *state, float delay)
{
    float position = (float)state->write_index - delay;
    if (position < 0.0f) position += (float)state->buffer_length;

    const uint32_t index = (uint32_t)floorf(position);
    const uint32_t next = (index + 1u) % state->buffer_length;
    const float fraction = position - (float)index;
    const float a = state->buffer[index];
    const float b = state->buffer[next];
    return a + (b - a) * fraction;
}

float fm1_pitch_shifter_process(Fm1PitchShifter *state,
                                float input,
                                float ratio)
{
    if (state == NULL || state->initialized == 0u) {
        return isfinite(input) ? input : 0.0f;
    }

    const float x = isfinite(input) ? input : 0.0f;
    float safe_ratio = isfinite(ratio) ? ratio : 1.0f;
    if (safe_ratio < 0.25f) safe_ratio = 0.25f;
    else if (safe_ratio > 4.0f) safe_ratio = 4.0f;

    const float difference = safe_ratio - 1.0f;
    const float absolute_difference = fabsf(difference);
    const uint32_t write = state->write_index;
    state->buffer[write] = x;

    float shifted = x;
    if (absolute_difference > 0.0005f) {
        const float phase_a = state->phase;
        float phase_b = phase_a + 0.5f;
        if (phase_b >= 1.0f) phase_b -= 1.0f;

        const float span = (float)state->delay_span;
        const float minimum = (float)state->minimum_delay;
        const float delay_a = minimum +
            (difference > 0.0f ? 1.0f - phase_a : phase_a) * span;
        const float delay_b = minimum +
            (difference > 0.0f ? 1.0f - phase_b : phase_b) * span;

        const float sample_a = read_interpolated(state, delay_a);
        const float sample_b = read_interpolated(state, delay_b);
        const float weight_a = sinf(FM1_PITCH_SHIFTER_PI * phase_a);
        const float weight_a_squared = weight_a * weight_a;
        shifted = sample_a * weight_a_squared +
                  sample_b * (1.0f - weight_a_squared);

        state->phase = phase_a + absolute_difference / span;
        if (state->phase >= 1.0f) state->phase -= floorf(state->phase);
    }

    state->write_index = (write + 1u) % state->buffer_length;
    return isfinite(shifted) ? shifted : 0.0f;
}
