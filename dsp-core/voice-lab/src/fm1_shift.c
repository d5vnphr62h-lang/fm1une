#include "fm1_shift.h"

#include <math.h>

int fm1_shift_init(Fm1Shifter *s, int sr)
{
    if (s == 0 || sr < 8000 || sr > 96000) return -1;
    __builtin_memset(s, 0, sizeof *s);
    s->win = (int)(0.03f * (float)sr);
    if (s->win > FM1_SHIFT_BUF / 2 - 8) s->win = FM1_SHIFT_BUF / 2 - 8;
    s->ratio = 1.0f;
    s->smooth_k = 1.0f / (0.005f * (float)sr);
    return 0;
}

int fm1_shift_latency_samples(const Fm1Shifter *s) { return s->win / 2 + 2; }

static float tap(const Fm1Shifter *s, float delay)
{
    const int di = (int)delay;
    const float fr = delay - (float)di;
    const float a = s->buf[(s->w - (unsigned)di) & (FM1_SHIFT_BUF - 1)];
    const float b = s->buf[(s->w - (unsigned)di - 1u) & (FM1_SHIFT_BUF - 1)];
    return a + fr * (b - a);
}

static float smoothstep(float t) { return t * t * (3.0f - 2.0f * t); }

void fm1_shift_process(Fm1Shifter *s, const float *in, float *out, int n, float ratio_target)
{
    if (!isfinite(ratio_target)) ratio_target = 1.0f;
    if (ratio_target < 0.25f) ratio_target = 0.25f;
    if (ratio_target > 4.0f) ratio_target = 4.0f;
    const float win = (float)s->win;
    for (int i = 0; i < n; ++i) {
        s->w++;
        s->buf[s->w & (FM1_SHIFT_BUF - 1)] = in[i];
        s->ratio += s->smooth_k * (ratio_target - s->ratio);
        s->phase += (1.0f - s->ratio) / win;
        s->phase -= (float)(int)s->phase;
        if (s->phase < 0.0f) s->phase += 1.0f;
        float pb = s->phase + 0.5f;
        if (pb >= 1.0f) pb -= 1.0f;
        const float ta = 1.0f - fabsf(2.0f * s->phase - 1.0f); /* 0..1..0 */
        const float wa = smoothstep(ta);
        out[i] = wa * tap(s, s->phase * win + 2.0f) + (1.0f - wa) * tap(s, pb * win + 2.0f);
    }
}
