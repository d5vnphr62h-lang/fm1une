#include "fm1_pitch_detect.h"
#include <math.h>
#include <stddef.h>

int fm1_pitch_detect_yin(const float *samples, size_t sample_count,
                         uint32_t sample_rate, float *difference,
                         float *cmnd, size_t scratch_count,
                         Fm1PitchEstimate *estimate)
{
    if (estimate == NULL) return 0;
    estimate->frequency_hz = 0.0f;
    estimate->confidence = 0.0f;
    estimate->rms = 0.0f;
    estimate->voiced = 0u;
    if (samples == NULL || difference == NULL || cmnd == NULL ||
        sample_rate < 8000u || sample_count < 256u || sample_count > 8192u ||
        scratch_count < sample_count / 2u) return 0;

    double energy = 0.0;
    for (size_t i = 0; i < sample_count; ++i) {
        if (!isfinite(samples[i])) return 0;
        energy += (double)samples[i] * (double)samples[i];
        if (!isfinite(energy)) return 0;
    }
    const float rms = (float)sqrt(energy / (double)sample_count);
    if (!isfinite(rms)) return 0;
    estimate->rms = rms;
    if (rms < 0.008f) return 0;

    size_t min_lag = (size_t)(sample_rate / 1000u);
    if (min_lag < 2u) min_lag = 2u;
    size_t max_lag = (size_t)(sample_rate / 65u);
    const size_t frame_limit = sample_count / 2u - 1u;
    if (max_lag > frame_limit) max_lag = frame_limit;
    /* max_lag <= sample_count/2 - 1, so it is in both scratch arrays. */
    if (max_lag <= min_lag + 1u || max_lag >= scratch_count) return 0;

    for (size_t lag = 0; lag <= max_lag; ++lag) {
        difference[lag] = 0.0f;
        cmnd[lag] = 1.0f;
    }

    /* Stride-4 remains a bounded-cost approximation. Compute all lags from
     * one so the CMND denominator covers the full interval [1, tau]. */
    const size_t stride = 4u;
    for (size_t lag = 1u; lag <= max_lag; ++lag) {
        double sum = 0.0;
        for (size_t i = 0; i < sample_count - max_lag; i += stride) {
            const double delta = (double)samples[i] - (double)samples[i + lag];
            sum += delta * delta;
        }
        if (!isfinite(sum)) return 0;
        difference[lag] = (float)sum;
        if (!isfinite(difference[lag])) return 0;
    }

    double cumulative = 0.0;
    cmnd[0] = 1.0f;
    for (size_t lag = 1u; lag <= max_lag; ++lag) {
        cumulative += (double)difference[lag];
        if (!isfinite(cumulative)) return 0;
        cmnd[lag] = cumulative > 0.0
            ? (float)((double)difference[lag] * (double)lag / cumulative)
            : 1.0f;
    }

    size_t candidate = 0u;
    int found = 0;
    for (size_t lag = min_lag + 1u; lag < max_lag; ++lag) {
        if (cmnd[lag] < 0.15f) {
            while (lag + 1u <= max_lag && cmnd[lag + 1u] < cmnd[lag]) ++lag;
            candidate = lag;
            found = 1;
            break;
        }
    }
    if (!found) {
        float best = 1.0f;
        for (size_t lag = min_lag; lag <= max_lag; ++lag) {
            if (cmnd[lag] < best) { best = cmnd[lag]; candidate = lag; }
        }
        if (best > 0.35f) return 0;
    }

    const float left = cmnd[candidate > min_lag ? candidate - 1u : min_lag];
    const float center = cmnd[candidate];
    const float right = cmnd[candidate < max_lag ? candidate + 1u : max_lag];
    const float denominator = left - 2.0f * center + right;
    float correction = 0.0f;
    if (fabsf(denominator) > 1.0e-12f)
        correction = 0.5f * (left - right) / denominator;
    if (correction < -1.0f) correction = -1.0f;
    if (correction > 1.0f) correction = 1.0f;
    const float period = (float)candidate + correction;
    if (!(period > 0.0f)) return 0;
    const float hz = (float)sample_rate / period;
    if (!isfinite(hz) || hz < 65.0f || hz > 1000.0f) return 0;

    estimate->frequency_hz = hz;
    estimate->confidence = fmaxf(0.0f, fminf(1.0f, 1.0f - center));
    estimate->voiced = 1u;
    return 1;
}
