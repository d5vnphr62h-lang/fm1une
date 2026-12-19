#include "fm1_dynamics.h"

#include <math.h>
#include <stddef.h>
#include <string.h>

#define FM1_DYNAMICS_PI 3.14159265358979323846f

void fm1_dynamics_init(Fm1DynamicsState *state)
{
    if (state == NULL) return;
    memset(state, 0, sizeof(*state));
    state->gate_gain = 1.0f;
    state->compressor_gain = 1.0f;
}

static float clamp_control(unsigned value)
{
    return (float)(value > 127u ? 127u : value);
}

static float db_to_linear(float db)
{
    return powf(10.0f, db / 20.0f);
}

static void reset_envelopes(Fm1DynamicsState *state)
{
    state->gate_envelope = 0.0f;
    state->gate_gain = 1.0f;
    state->compressor_envelope = 0.0f;
    state->compressor_gain = 1.0f;
}

static void reset_all(Fm1DynamicsState *state)
{
    state->hp_previous_input = 0.0f;
    state->hp_previous_output = 0.0f;
    reset_envelopes(state);
}

int fm1_dynamics_configure(Fm1DynamicsState *state,
                           uint32_t sample_rate,
                           unsigned input_gain,
                           unsigned gate_threshold,
                           unsigned compressor_threshold,
                           unsigned compressor_ratio,
                           unsigned compressor_makeup,
                           unsigned enabled)
{
    if (state == NULL || sample_rate < 8000u || sample_rate > 192000u) {
        return 0;
    }

    const uint8_t was_initialized = state->initialized;
    const uint8_t was_enabled = state->enabled;
    const uint32_t old_sample_rate = state->sample_rate;

    const float input_control = clamp_control(input_gain);
    const float gate_control = clamp_control(gate_threshold);
    const float threshold_control = clamp_control(compressor_threshold);
    const float ratio_control = clamp_control(compressor_ratio);
    const float makeup_control = clamp_control(compressor_makeup);

    state->input_gain = input_control / 127.0f;
    state->highpass_coefficient =
        expf(-2.0f * FM1_DYNAMICS_PI * 70.0f / (float)sample_rate);

    const float gate_db = -60.0f + gate_control * (42.0f / 127.0f);
    state->gate_threshold = db_to_linear(gate_db);
    state->gate_detector_attack = expf(-1.0f / ((float)sample_rate * 0.003f));
    state->gate_detector_release = expf(-1.0f / ((float)sample_rate * 0.080f));
    state->gate_open_coefficient = expf(-1.0f / ((float)sample_rate * 0.004f));
    state->gate_close_coefficient = expf(-1.0f / ((float)sample_rate * 0.075f));

    const float compressor_db =
        -36.0f + threshold_control * (30.0f / 127.0f);
    state->compressor_threshold = db_to_linear(compressor_db);
    state->compressor_ratio = 1.0f + ratio_control * (7.0f / 127.0f);
    state->compressor_attack = expf(-1.0f / ((float)sample_rate * 0.008f));
    state->compressor_release = expf(-1.0f / ((float)sample_rate * 0.120f));
    state->compressor_detector_attack = state->compressor_attack;
    state->compressor_detector_release = state->compressor_release;

    const float makeup_db = makeup_control * (12.0f / 127.0f);
    state->makeup_gain = db_to_linear(makeup_db);
    state->sample_rate = sample_rate;
    state->enabled = (uint8_t)(enabled != 0u);
    state->initialized = 1u;

    if (was_initialized == 0u || old_sample_rate != sample_rate) {
        reset_all(state);
    } else if (was_enabled != state->enabled) {
        reset_envelopes(state);
    }
    return 1;
}

void fm1_dynamics_reset(Fm1DynamicsState *state)
{
    if (state == NULL || state->initialized == 0u) return;
    reset_all(state);
}

float fm1_dynamics_process(Fm1DynamicsState *state, float input)
{
    const float finite_input = isfinite(input) ? input : 0.0f;
    if (state == NULL || state->initialized == 0u) return finite_input;

    float sample = finite_input * state->input_gain;
    if (state->enabled == 0u) {
        state->hp_previous_input = sample;
        state->hp_previous_output = 0.0f;
        reset_envelopes(state);
        return sample;
    }

    const float highpass =
        state->highpass_coefficient *
        (state->hp_previous_output + sample - state->hp_previous_input);
    state->hp_previous_input = sample;
    state->hp_previous_output = highpass;
    sample = highpass;

    const float gate_detector = fabsf(sample);
    const float gate_detector_coefficient =
        gate_detector > state->gate_envelope
            ? state->gate_detector_attack : state->gate_detector_release;
    state->gate_envelope =
        gate_detector_coefficient * state->gate_envelope +
        (1.0f - gate_detector_coefficient) * gate_detector;
    const int gate_open =
        state->gate_envelope >= state->gate_threshold ||
        (state->gate_gain > 0.5f &&
         state->gate_envelope >= state->gate_threshold * 0.72f);
    const float gate_target = gate_open ? 1.0f : 0.025f;
    const float gate_coefficient =
        gate_open ? state->gate_open_coefficient : state->gate_close_coefficient;
    state->gate_gain = gate_coefficient * state->gate_gain +
                       (1.0f - gate_coefficient) * gate_target;
    sample *= state->gate_gain;

    const float detector = fabsf(sample);
    const float detector_coefficient =
        detector > state->compressor_envelope
            ? state->compressor_detector_attack
            : state->compressor_detector_release;
    state->compressor_envelope =
        detector_coefficient * state->compressor_envelope +
        (1.0f - detector_coefficient) * detector;
    const float over_db =
        state->compressor_envelope > state->compressor_threshold
            ? 20.0f * log10f(state->compressor_envelope /
                             state->compressor_threshold)
            : 0.0f;
    const float reduction_db =
        over_db * (1.0f - 1.0f / state->compressor_ratio);
    const float target_compressor_gain = db_to_linear(-reduction_db);
    const float compressor_coefficient =
        target_compressor_gain < state->compressor_gain
            ? state->compressor_attack : state->compressor_release;
    state->compressor_gain =
        compressor_coefficient * state->compressor_gain +
        (1.0f - compressor_coefficient) * target_compressor_gain;
    sample *= state->compressor_gain * state->makeup_gain;

    return isfinite(sample) ? sample : 0.0f;
}
