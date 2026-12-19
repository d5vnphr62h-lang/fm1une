#include "fm1_f0.h"

#include <math.h>

#define FM1_F0_THRESHOLD 0.15f
#define FM1_F0_MIN_HZ 60.0f
#define FM1_F0_MAX_HZ 1000.0f
#define FM1_F0_MIN_RMS 0.003f

int fm1_f0_init(Fm1F0 *f, int sr)
{
    if (f == 0 || sr < 8000 || sr > 96000) return -1;
    __builtin_memset(f, 0, sizeof *f);
    f->sr = sr;
    f->decim = (sr + 6000) / 12000;
    if (f->decim < 1) f->decim = 1;
    f->dsr = sr / f->decim;
    f->tau_max = (int)((float)f->dsr / FM1_F0_MIN_HZ);
    if (f->tau_max > FM1_F0_TAU_MAX) f->tau_max = FM1_F0_TAU_MAX;
    f->tau_min = (int)((float)f->dsr / FM1_F0_MAX_HZ);
    if (f->tau_min < 2) f->tau_min = 2;
    f->w = (int)(0.04f * (float)f->dsr);
    if (f->w + f->tau_max > FM1_F0_FRAME_MAX) f->w = FM1_F0_FRAME_MAX - f->tau_max;
    f->frame = f->w + f->tau_max;
    return 0;
}

void fm1_f0_push(Fm1F0 *f, const float *in, int n)
{
    for (int i = 0; i < n; ++i) {
        f->acc += in[i];
        if (++f->acc_n >= f->decim) {
            f->ring[f->wpos & (FM1_F0_RING - 1)] = f->acc / (float)f->decim;
            f->wpos++;
            if (f->filled < FM1_F0_RING) f->filled++;
            f->acc = 0.0f;
            f->acc_n = 0;
        }
    }
}

int fm1_f0_estimate(Fm1F0 *f)
{
    if ((int)f->filled < f->frame) {
        f->hz = 0.0f;
        f->conf = 0.0f;
        return 0;
    }
    const uint32_t start = f->wpos - (uint32_t)f->frame;
    float energy = 0.0f;
    for (int i = 0; i < f->frame; ++i) f->frame_buf[i] = f->ring[(start + (uint32_t)i) & (FM1_F0_RING - 1)];
    for (int i = 0; i < f->w; ++i) energy += f->frame_buf[i] * f->frame_buf[i];
    f->level = sqrtf(energy / (float)f->w);
    if (f->level < FM1_F0_MIN_RMS) {
        f->hz = 0.0f;
        f->conf = 0.0f;
        return 0;
    }

    float *d = f->d, *c = f->cmnd;
    const float *x = f->frame_buf;
    d[0] = 0.0f;
    for (int tau = 1; tau <= f->tau_max; ++tau) {
        float s = 0.0f;
        for (int j = 0; j < f->w; ++j) {
            const float diff = x[j] - x[j + tau];
            s += diff * diff;
        }
        d[tau] = s;
    }
    c[0] = 1.0f;
    float run = 0.0f;
    for (int tau = 1; tau <= f->tau_max; ++tau) {
        run += d[tau];
        c[tau] = (run > 1e-12f) ? d[tau] * (float)tau / run : 1.0f;
    }
    int best = -1;
    for (int tau = f->tau_min; tau < f->tau_max; ++tau) {
        if (c[tau] < FM1_F0_THRESHOLD) {
            while (tau + 1 < f->tau_max && c[tau + 1] < c[tau]) ++tau;
            best = tau;
            break;
        }
    }
    if (best < 0) { /* geen duidelijke dip: stemloos */
        f->hz = 0.0f;
        f->conf = 0.0f;
        return 0;
    }
    float tau_f = (float)best;
    if (best > 1 && best < f->tau_max) { /* parabolische interpolatie */
        const float a = c[best - 1], b = c[best], g = c[best + 1];
        const float den = a - 2.0f * b + g;
        if (fabsf(den) > 1e-9f) tau_f += 0.5f * (a - g) / den;
    }
    f->hz = (float)f->dsr / tau_f;
    f->conf = 1.0f - c[best];
    if (f->conf < 0.0f) f->conf = 0.0f;
    return 1;
}

float fm1_hz_to_midi(float hz, float a4_hz)
{
    if (!(hz > 0.0f) || !(a4_hz > 0.0f)) return 0.0f;
    return 69.0f + 12.0f * log2f(hz / a4_hz);
}

float fm1_midi_to_hz(float midi, float a4_hz)
{
    return a4_hz * exp2f((midi - 69.0f) / 12.0f);
}
