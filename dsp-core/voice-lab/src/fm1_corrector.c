#include "fm1_corrector.h"

#include <math.h>

#define FM1_PI 3.14159265358979f

static int in_scale(int note, int root, uint16_t mask)
{
    int rel = (note - root) % 12;
    if (rel < 0) rel += 12;
    return mask == 0u || ((mask >> rel) & 1u) != 0u;
}

float fm1_quantize_midi(float midi, int root_pc, uint16_t scale_mask, float *last)
{
    const int base = (int)floorf(midi);
    float best = (float)base, bd = 1e9f;
    for (int n = base - 6; n <= base + 7; ++n) {
        if (!in_scale(n, root_pc, scale_mask)) continue;
        const float d = fabsf((float)n - midi);
        if (d < bd) {
            bd = d;
            best = (float)n;
        }
    }
    if (last != 0) { /* hysterese: blijf op vorige doelnoot tot de nieuwe duidelijk dichterbij is */
        if (in_scale((int)*last, root_pc, scale_mask) && fabsf(*last - midi) <= bd + 0.12f) best = *last;
        *last = best;
    }
    return best;
}

int fm1_scale_step(int note, int root, uint16_t mask, int steps)
{
    int dir = steps < 0 ? -1 : 1, left = steps < 0 ? -steps : steps, guard = 0;
    while (left > 0 && guard++ < 96) {
        note += dir;
        if (in_scale(note, root, mask)) --left;
    }
    return note;
}

void fm1_corrector_defaults(Fm1CorrectorParams *p)
{
    p->enabled = 1;
    p->root_pc = 0;
    p->scale_mask = 0x0AB5u; /* majeur */
    p->target_midi = -1;
    p->retune_ms = 60.0f;
    p->flex_cents = 0.0f;
    p->humanize_cents = 0.0f;
    p->vibrato_depth_cents = 0.0f;
    p->vibrato_rate_hz = 5.5f;
    p->a4_hz = 440.0f;
    p->amount = 1.0f;
}

int fm1_corrector_init(Fm1Corrector *c, int sr)
{
    if (c == 0) return -1;
    __builtin_memset(c, 0, sizeof *c);
    if (fm1_f0_init(&c->f0, sr) != 0 || fm1_shift_init(&c->sh, sr) != 0) return -1;
    c->sr = sr;
    c->hop = sr / 200; /* 5 ms controlestap */
    c->last_tgt = 60.0f;
    return 0;
}

int fm1_corrector_latency_samples(const Fm1Corrector *c)
{
    return fm1_shift_latency_samples(&c->sh);
}

static float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

static void control_step(Fm1Corrector *c, const Fm1CorrectorParams *p, float dt)
{
    c->voiced = fm1_f0_estimate(&c->f0);
    c->conf = c->f0.conf;
    float want = 0.0f;
    if (c->voiced && c->f0.conf >= 0.6f) {
        const float a4 = clampf(p->a4_hz, 400.0f, 480.0f);
        const float m = fm1_hz_to_midi(c->f0.hz, a4);
        c->det_midi = m;
        float tgt = (p->target_midi >= 0) ? (float)p->target_midi
                                          : fm1_quantize_midi(m, p->root_pc, p->scale_mask, &c->last_tgt);
        c->tgt_midi = tgt;
        c->cents_off = (m - tgt) * 100.0f;
        c->lfo_ph += 2.0f * FM1_PI * clampf(p->vibrato_rate_hz, 0.0f, 10.0f) * dt;
        c->lfo2_ph += 2.0f * FM1_PI * 0.37f * dt;
        if (c->lfo_ph > 2.0f * FM1_PI) c->lfo_ph -= 2.0f * FM1_PI;
        if (c->lfo2_ph > 2.0f * FM1_PI) c->lfo2_ph -= 2.0f * FM1_PI;
        const float mod = (p->vibrato_depth_cents * sinf(c->lfo_ph) +
                           p->humanize_cents * sinf(c->lfo2_ph) * 0.7f) * 0.01f;
        float dev = tgt + mod - m; /* benodigde correctie in semitonen */
        const float w = clampf(p->flex_cents, 0.0f, 100.0f) * 0.01f;
        const float a = fabsf(dev);
        if (w > 0.0f && a < w) dev *= (a / w) * (a / w); /* flex-zone: nauwelijks corrigeren */
        want = dev * clampf(p->amount, 0.0f, 1.0f);
    }
    const float tau = clampf(p->retune_ms, 1.0f, 400.0f) * 0.001f;
    const float rate = c->voiced ? tau : 0.05f; /* stemloos: relax naar 0 */
    c->corr_semi += (1.0f - expf(-dt / rate)) * (want - c->corr_semi);
}

void fm1_corrector_process(Fm1Corrector *c, const Fm1CorrectorParams *p, const float *in, float *out, int n)
{
    if (!p->enabled) { /* click-safe bypass: ratio glijdt naar 1, shifter blijft meelopen */
        fm1_f0_push(&c->f0, in, n);
        c->corr_semi = 0.0f;
        fm1_shift_process(&c->sh, in, out, n, 1.0f);
        return;
    }
    const float dt = (float)c->hop / (float)c->sr;
    int done = 0;
    while (done < n) {
        int chunk = c->hop - c->since;
        if (chunk > n - done) chunk = n - done;
        fm1_f0_push(&c->f0, in + done, chunk);
        fm1_shift_process(&c->sh, in + done, out + done, chunk, exp2f(c->corr_semi / 12.0f));
        c->since += chunk;
        done += chunk;
        if (c->since >= c->hop) {
            c->since = 0;
            control_step(c, p, dt);
        }
    }
}
