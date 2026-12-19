#include "fm1_pitch_detector.h"

#include <math.h>
#include <stddef.h>
#include <string.h>

#define FM1_PITCH_DETECTOR_MIN_RMS 0.008f
#define FM1_PITCH_DETECTOR_YIN_THRESHOLD 0.15f
#define FM1_PITCH_DETECTOR_MAX_CMND 0.35f
#define FM1_PITCH_DETECTOR_STRIDE 4u

static float frame_sample(const Fm1PitchDetectorState *state,
                          uint32_t start,
                          uint32_t offset)
{
    return state->samples[(start + offset) % FM1_PITCH_DETECTOR_WINDOW];
}

int fm1_pitch_detector_init(Fm1PitchDetectorState *state, uint32_t sample_rate)
{
    /* A 2048-sample frame can represent 65 Hz only up to this rate. */
    if (state == NULL || sample_rate < 8000u || sample_rate > 66495u) {
        return 0;
    }
    memset(state, 0, sizeof(*state));
    state->sample_rate = sample_rate;
    state->initialized = 1u;
    return 1;
}

void fm1_pitch_detector_reset(Fm1PitchDetectorState *state)
{
    if (state == NULL || state->initialized == 0u) return;
    memset(state->samples, 0, sizeof(state->samples));
    memset(state->difference, 0, sizeof(state->difference));
    memset(state->cmnd, 0, sizeof(state->cmnd));
    state->write_index = 0u;
    state->sample_count = 0u;
    state->last_hz = 0.0f;
    state->last_confidence = 0.0f;
}

void fm1_pitch_detector_push(Fm1PitchDetectorState *state, float sample)
{
    if (state == NULL || state->initialized == 0u) return;
    state->samples[state->write_index] = isfinite(sample) ? sample : 0.0f;
    state->write_index =
        (state->write_index + 1u) % FM1_PITCH_DETECTOR_WINDOW;
    if (state->sample_count < FM1_PITCH_DETECTOR_WINDOW) {
        state->sample_count++;
    }
}

static int set_unvoiced(Fm1PitchDetectorState *state,
                        float *frequency_hz,
                        float *confidence)
{
    state->last_hz = 0.0f;
    state->last_confidence = 0.0f;
    if (frequency_hz != NULL) *frequency_hz = 0.0f;
    if (confidence != NULL) *confidence = 0.0f;
    return 0;
}

int fm1_pitch_detector_estimate(Fm1PitchDetectorState *state,
                                float *frequency_hz,
                                float *confidence)
{
    if (frequency_hz != NULL) *frequency_hz = 0.0f;
    if (confidence != NULL) *confidence = 0.0f;
    if (state == NULL || state->initialized == 0u ||
        state->sample_count < FM1_PITCH_DETECTOR_WINDOW) {
        return 0;
    }

    const uint32_t n = FM1_PITCH_DETECTOR_WINDOW;
    const uint32_t start = state->write_index;
    double energy = 0.0;
    for (uint32_t i = 0u; i < n; ++i) {
        const double sample = frame_sample(state, start, i);
        energy += sample * sample;
    }
    const float rms = (float)sqrt(energy / (double)n);
    if (!isfinite(rms) || rms < FM1_PITCH_DETECTOR_MIN_RMS) {
        return set_unvoiced(state, frequency_hz, confidence);
    }

    uint32_t min_lag = state->sample_rate / 1000u;
    if (min_lag < 2u) min_lag = 2u;
    /* Ceiling division keeps the 65 Hz endpoint inside the candidate window. */
    uint32_t max_lag = (state->sample_rate + 64u) / 65u;
    const uint32_t window_limit = (n / 2u) - 1u;
    if (max_lag > window_limit) max_lag = window_limit;
    if (max_lag >= FM1_PITCH_DETECTOR_LAGS) {
        max_lag = FM1_PITCH_DETECTOR_LAGS - 1u;
    }
    if (max_lag <= min_lag + 1u) {
        return set_unvoiced(state, frequency_hz, confidence);
    }

    for (uint32_t lag = 0u; lag <= max_lag; ++lag) {
        state->difference[lag] = 0.0f;
        state->cmnd[lag] = 1.0f;
    }

    const uint32_t compare_count = n - max_lag;
    /* YIN's cumulative mean must include lags below min_lag; otherwise
       the first candidate has a normalized value of 1 and the 1000 Hz
       endpoint can be mistaken for its octave subharmonic. */
    for (uint32_t lag = 1u; lag <= max_lag; ++lag) {
        double sum = 0.0;
        for (uint32_t i = 0u; i < compare_count; i += FM1_PITCH_DETECTOR_STRIDE) {
            const double delta =
                (double)frame_sample(state, start, i) -
                (double)frame_sample(state, start, i + lag);
            sum += delta * delta;
        }
        state->difference[lag] = (float)sum;
    }

    double running = 0.0;
    for (uint32_t lag = 1u; lag <= max_lag; ++lag) {
        running += state->difference[lag];
        state->cmnd[lag] = running > 0.0
            ? (float)((double)state->difference[lag] * (double)lag / running)
            : 1.0f;
    }

    int candidate = -1;
    /* Include min_lag: it is the 1000 Hz endpoint at common sample rates. */
    for (uint32_t lag = min_lag; lag < max_lag; ++lag) {
        if (state->cmnd[lag] < FM1_PITCH_DETECTOR_YIN_THRESHOLD) {
            while (lag + 1u <= max_lag &&
                   state->cmnd[lag + 1u] < state->cmnd[lag]) {
                lag++;
            }
            candidate = (int)lag;
            break;
        }
    }

    if (candidate < 0) {
        float best = 1.0f;
        for (uint32_t lag = min_lag; lag <= max_lag; ++lag) {
            if (state->cmnd[lag] < best) {
                best = state->cmnd[lag];
                candidate = (int)lag;
            }
        }
        if (candidate < 0 || best > FM1_PITCH_DETECTOR_MAX_CMND) {
            return set_unvoiced(state, frequency_hz, confidence);
        }
    }

    const uint32_t selected = (uint32_t)candidate;
    const uint32_t left_index = selected > min_lag ? selected - 1u : min_lag;
    const uint32_t right_index = selected < max_lag ? selected + 1u : max_lag;
    const float left = state->cmnd[left_index];
    const float center = state->cmnd[selected];
    const float right = state->cmnd[right_index];
    const float denominator = left - 2.0f * center + right;
    /* Parabolic interpolation needs both neighbours. At a search boundary,
       keep the integer lag instead of biasing the estimate outside the range. */
    const float correction = selected > min_lag && selected < max_lag &&
                             fabsf(denominator) > 1e-12f
        ? 0.5f * (left - right) / denominator : 0.0f;
    const float bounded_correction =
        fmaxf(-1.0f, fminf(1.0f, correction));
    const float period = (float)selected + bounded_correction;
    const float detected_hz = (float)state->sample_rate / period;
    const float detected_confidence =
        fmaxf(0.0f, fminf(1.0f, 1.0f - center));

    if (!isfinite(detected_hz) || detected_hz < 65.0f ||
        detected_hz > 1000.0f || !isfinite(detected_confidence)) {
        return set_unvoiced(state, frequency_hz, confidence);
    }

    state->last_hz = detected_hz;
    state->last_confidence = detected_confidence;
    if (frequency_hz != NULL) *frequency_hz = detected_hz;
    if (confidence != NULL) *confidence = detected_confidence;
    return 1;
}
