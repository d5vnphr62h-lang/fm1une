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
    if (rms < 0.0025f) return 0;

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

    /* Use every sample in the difference function. A coarse fixed stride can
     * alias higher-frequency waveforms and bias the selected period. */
    for (size_t lag = 1u; lag <= max_lag; ++lag) {
        double sum = 0.0;
        for (size_t i = 0; i < sample_count - max_lag; ++i) {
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

    /* Select the strongest periodicity first, then choose the earliest
     * local minimum close to that global minimum. A first-threshold-crossing
     * rule can lock to a strong upper harmonic (half/double-period error)
     * when the fundamental is weaker. The small tolerance preserves the
     * shortest equivalent period for clean tones while preferring a clearly
     * stronger longer-period fundamental when harmonics dominate. */
    size_t best_lag = min_lag;
    float best = cmnd[min_lag];
    for (size_t lag = min_lag + 1u; lag <= max_lag; ++lag) {
        if (cmnd[lag] < best) {
            best = cmnd[lag];
            best_lag = lag;
        }
    }
    if (best > 0.35f) return 0;
    size_t candidate = best_lag;
    const float candidate_tolerance = 0.02f;
    for (size_t lag = min_lag; lag < max_lag; ++lag) {
        /* Non-strict comparison on both sides accepts the leading edge of a
         * flat CMND minimum. Strict '<' on the right skipped plateaus. */
        const float left_cmnd = lag > min_lag ? cmnd[lag - 1u] : cmnd[lag];
        const int is_local_minimum =
            cmnd[lag] <= left_cmnd &&
            cmnd[lag] <= cmnd[lag + 1u];
        if (is_local_minimum && cmnd[lag] <= best + candidate_tolerance) {
            candidate = lag;
            break;
        }
    }

    /* Apply the minimum-cycle guard to the selected local minimum, not the
     * global CMND minimum. A clean tone can have a slightly deeper later
     * multiple-period minimum; rejecting on that deeper minimum incorrectly
     * discards a valid earlier candidate with enough observed cycles. */
    if ((double)sample_count / (double)candidate < 3.5) return 0;

    const float left = cmnd[candidate > min_lag ? candidate - 1u : min_lag];
    const float center = cmnd[candidate];
    const float right = cmnd[candidate < max_lag ? candidate + 1u : max_lag];
    const float denominator = left - 2.0f * center + right;
    float correction = 0.0f;
    if (fabsf(denominator) > 1.0e-12f)
        correction = 0.5f * (left - right) / denominator;
    if (correction < -1.0f) correction = -1.0f;
    if (correction > 1.0f) correction = 1.0f;
    float period = (float)candidate + correction;
    if (!isfinite(period)) return 0;

    /* Keep interpolation inside the lag search band. The band is already
     * derived from sample_rate and the frame-limited max_lag, so a second
     * hard-coded 65–1000 Hz gate could disagree with the actual search range. */
    if (period < (float)min_lag) period = (float)min_lag;
    if (period > (float)max_lag) period = (float)max_lag;
    const float hz = (float)sample_rate / period;
    if (!isfinite(hz) || !(hz > 0.0f)) return 0;

    estimate->frequency_hz = hz;
    estimate->confidence = fmaxf(0.0f, fminf(1.0f, 1.0f - center));
    estimate->voiced = 1u;
    return 1;
}
