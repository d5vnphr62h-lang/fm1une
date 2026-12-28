#include "fm1_deesser.h"

#include <math.h>
#include <stddef.h>
#include <string.h>

#define FM1_DEESSER_PI 3.14159265358979323846f
#define FM1_DEESSER_MIN_GAIN 0.25118864f /* -12 dB */

static float clamp_control(unsigned value)
{
    return (float)(value > 127u ? 127u : value);
}

void fm1_deesser_init(Fm1DeEsserState *state)
{
    if (state == NULL) return;
    memset(state, 0, sizeof(*state));
    state->reduction_gain = 1.0f;
}

static void reset_state(Fm1DeEsserState *state)
{
    state->split_lowpass = 0.0f;
    state->detector_envelope = 0.0f;
    state->reduction_gain = 1.0f;
}

int fm1_deesser_configure(Fm1DeEsserState *state,
                          uint32_t sample_rate,
                          unsigned threshold,
                          unsigned frequency,
                          unsigned amount,
                          unsigned enabled)
{
    if (state == NULL || sample_rate < 8000u || sample_rate > 192000u) {
        return 0;
    }

    const uint8_t was_initialized = state->initialized;
    const uint8_t was_enabled = state->enabled;
    const uint32_t old_sample_rate = state->sample_rate;
    const float threshold_control = clamp_control(threshold);
    const float frequency_control = clamp_control(frequency);
    const float amount_control = clamp_control(amount);
    const float threshold_db = -48.0f + threshold_control * (36.0f / 127.0f);
    const float requested_frequency_hz = 2500.0f + frequency_control * (3500.0f / 127.0f);
    const float maximum_frequency_hz = (float)sample_rate * 0.45f;
    const float frequency_hz = requested_frequency_hz < maximum_frequency_hz
        ? requested_frequency_hz : maximum_frequency_hz;

    state->threshold_linear = powf(10.0f, threshold_db / 20.0f);
    state->split_coefficient =
        1.0f - expf(-2.0f * FM1_DEESSER_PI * frequency_hz / (float)sample_rate);
    state->amount = amount_control / 127.0f;
    state->detector_attack = expf(-1.0f / ((float)sample_rate * 0.0015f));
    state->detector_release = expf(-1.0f / ((float)sample_rate * 0.075f));
    state->gain_attack = expf(-1.0f / ((float)sample_rate * 0.003f));
    state->gain_release = expf(-1.0f / ((float)sample_rate * 0.090f));
    state->sample_rate = sample_rate;
    state->enabled = (uint8_t)(enabled != 0u);
    state->initialized = 1u;

    if (was_initialized == 0u || old_sample_rate != sample_rate ||
        was_enabled != state->enabled) {
        reset_state(state);
    }
    return 1;
}

void fm1_deesser_reset(Fm1DeEsserState *state)
{
    if (state == NULL || state->initialized == 0u) return;
    reset_state(state);
}

float fm1_deesser_process(Fm1DeEsserState *state, float input)
{
    const float finite_input = isfinite(input) ? input : 0.0f;
    if (state == NULL || state->initialized == 0u || state->enabled == 0u) {
        return finite_input;
    }

    state->split_lowpass += state->split_coefficient *
                            (finite_input - state->split_lowpass);
    const float high_band = finite_input - state->split_lowpass;
    const float detector = fabsf(high_band);
    const float detector_coefficient =
        detector > state->detector_envelope
            ? state->detector_attack : state->detector_release;
    state->detector_envelope =
        detector_coefficient * state->detector_envelope +
        (1.0f - detector_coefficient) * detector;

    float target_gain = 1.0f;
    if (state->amount > 0.0f &&
        state->detector_envelope > state->threshold_linear) {
        const float over = state->detector_envelope / state->threshold_linear;
        target_gain = 1.0f /
            (1.0f + state->amount * (over - 1.0f));
        if (target_gain < FM1_DEESSER_MIN_GAIN) {
            target_gain = FM1_DEESSER_MIN_GAIN;
        }
    }

    const float gain_coefficient =
        target_gain < state->reduction_gain
            ? state->gain_attack : state->gain_release;
    state->reduction_gain =
        gain_coefficient * state->reduction_gain +
        (1.0f - gain_coefficient) * target_gain;

    const float output = state->split_lowpass +
                         high_band * state->reduction_gain;
    return isfinite(output) ? output : 0.0f;
}
