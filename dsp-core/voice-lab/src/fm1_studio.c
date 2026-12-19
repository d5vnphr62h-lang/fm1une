#include "fm1_studio.h"

#include <math.h>

#include "fm1_corrector.h"

#define FM1_PI 3.14159265358979f

static float clampf(float v, float lo, float hi)
{
    if (!isfinite(v)) return lo;
    return v < lo ? lo : (v > hi ? hi : v);
}
static float db2lin(float db) { return powf(10.0f, db * 0.05f); }
static float lin2db(float x) { return 20.0f * log10f(x > 1e-9f ? x : 1e-9f); }
static float coef_ms(float ms, int sr) { return expf(-1.0f / (clampf(ms, 0.05f, 5000.0f) * 0.001f * (float)sr)); }

/* ---------- Biquad ---------- */
void fm1_biquad_set(Fm1Biquad *b, Fm1BiquadType t, float sr, float hz, float q, float gain_db)
{
    hz = clampf(hz, 10.0f, sr * 0.45f);
    q = clampf(q, 0.1f, 20.0f);
    const float A = powf(10.0f, clampf(gain_db, -24.0f, 24.0f) / 40.0f);
    const float w = 2.0f * FM1_PI * hz / sr, cw = cosf(w), sw = sinf(w), al = sw / (2.0f * q);
    float b0, b1, b2, a0, a1, a2;
    switch (t) {
    case FM1_BQ_HP: b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
    case FM1_BQ_LP: b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
    case FM1_BQ_BP: b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
    case FM1_BQ_PEAK:
        b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; break;
    case FM1_BQ_LOWSHELF: {
        const float s = 2.0f * sqrtf(A) * al;
        b0 = A * ((A + 1) - (A - 1) * cw + s); b1 = 2 * A * ((A - 1) - (A + 1) * cw);
        b2 = A * ((A + 1) - (A - 1) * cw - s); a0 = (A + 1) + (A - 1) * cw + s;
        a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - s; break;
    }
    default: {
        const float s = 2.0f * sqrtf(A) * al;
        b0 = A * ((A + 1) + (A - 1) * cw + s); b1 = -2 * A * ((A - 1) + (A + 1) * cw);
        b2 = A * ((A + 1) + (A - 1) * cw - s); a0 = (A + 1) - (A - 1) * cw + s;
        a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - s; break;
    }
    }
    b->b0 = b0 / a0; b->b1 = b1 / a0; b->b2 = b2 / a0; b->a1 = a1 / a0; b->a2 = a2 / a0;
}

void fm1_biquad_process(Fm1Biquad *b, const float *in, float *out, int n)
{
    for (int i = 0; i < n; ++i) {
        const float x = in[i], y = b->b0 * x + b->z1;
        b->z1 = b->b1 * x - b->a1 * y + b->z2;
        b->z2 = b->b2 * x - b->a2 * y;
        out[i] = y;
    }
}

void fm1_eq_defaults(Fm1EqParams *p)
{
    p->hp_hz = 80.0f; p->low_gain_db = 0; p->lowmid_gain_db = 0; p->presence_gain_db = 0; p->air_gain_db = 0;
}

void fm1_eq_update(Fm1Eq *e, const Fm1EqParams *p, int sr)
{
    const float s = (float)sr;
    fm1_biquad_set(&e->hp, FM1_BQ_HP, s, p->hp_hz, 0.707f, 0);
    fm1_biquad_set(&e->low, FM1_BQ_LOWSHELF, s, 120.0f, 0.707f, p->low_gain_db);
    fm1_biquad_set(&e->lowmid, FM1_BQ_PEAK, s, 350.0f, 1.0f, p->lowmid_gain_db);
    fm1_biquad_set(&e->presence, FM1_BQ_PEAK, s, 3500.0f, 1.0f, p->presence_gain_db);
    fm1_biquad_set(&e->air, FM1_BQ_HIGHSHELF, s, 10000.0f, 0.707f, p->air_gain_db);
}

void fm1_eq_process(Fm1Eq *e, const float *in, float *out, int n)
{
    fm1_biquad_process(&e->hp, in, out, n);
    fm1_biquad_process(&e->low, out, out, n);
    fm1_biquad_process(&e->lowmid, out, out, n);
    fm1_biquad_process(&e->presence, out, out, n);
    fm1_biquad_process(&e->air, out, out, n);
}

/* ---------- Gate ---------- */
void fm1_gate_defaults(Fm1GateParams *p)
{
    p->threshold_db = -55.0f; p->ratio = 2.0f; p->attack_ms = 2.0f; p->hold_ms = 40.0f; p->release_ms = 150.0f;
    p->range_db = -30.0f;
}

void fm1_gate_process(Fm1Gate *g, const Fm1GateParams *p, int sr, const float *in, float *out, int n)
{
    const float thr = clampf(p->threshold_db, -90.0f, 0.0f), ratio = clampf(p->ratio, 1.0f, 20.0f);
    const float range = clampf(p->range_db, -80.0f, 0.0f);
    const float ar = coef_ms(0.5f, sr), rr = coef_ms(50.0f, sr);
    const float ga = coef_ms(p->attack_ms, sr), gr = coef_ms(p->release_ms, sr);
    const int hold = (int)(clampf(p->hold_ms, 0.0f, 1000.0f) * 0.001f * (float)sr);
    for (int i = 0; i < n; ++i) {
        const float a = fabsf(in[i]);
        g->env = a > g->env ? a + ar * (g->env - a) : a + rr * (g->env - a);
        const float db = lin2db(g->env);
        float target_db = 0.0f;
        if (db < thr) {
            if (g->hold > 0) { g->hold--; } else { target_db = (db - thr) * (ratio - 1.0f); if (target_db < range) target_db = range; }
        } else {
            g->hold = hold;
        }
        const float tg = db2lin(target_db);
        g->gain = tg > g->gain ? tg + ga * (g->gain - tg) : tg + gr * (g->gain - tg);
        out[i] = in[i] * g->gain;
    }
}

/* ---------- Compressor ---------- */
void fm1_comp_defaults(Fm1CompParams *p)
{
    p->threshold_db = -18.0f; p->ratio = 3.0f; p->attack_ms = 8.0f; p->release_ms = 120.0f; p->knee_db = 6.0f;
    p->makeup_db = 3.0f;
}

void fm1_comp_process(Fm1Comp *c, const Fm1CompParams *p, int sr, const float *in, float *out, int n)
{
    const float thr = clampf(p->threshold_db, -60.0f, 0.0f), ratio = clampf(p->ratio, 1.0f, 20.0f);
    const float knee = clampf(p->knee_db, 0.0f, 24.0f), mk = db2lin(clampf(p->makeup_db, 0.0f, 24.0f));
    const float at = coef_ms(p->attack_ms, sr), rl = coef_ms(p->release_ms, sr);
    for (int i = 0; i < n; ++i) {
        const float xdb = lin2db(fabsf(in[i]));
        const float over = xdb - thr;
        float gr_db = 0.0f; /* gewenste reductie (>=0) */
        if (2.0f * over > knee) gr_db = over * (1.0f - 1.0f / ratio);
        else if (2.0f * over > -knee) { const float t = over + knee * 0.5f; gr_db = (1.0f - 1.0f / ratio) * t * t / (2.0f * (knee > 0 ? knee : 1.0f)); }
        c->gr_db = gr_db > c->gr_db ? gr_db + at * (c->gr_db - gr_db) : gr_db + rl * (c->gr_db - gr_db);
        out[i] = in[i] * db2lin(-c->gr_db) * mk;
    }
}

/* ---------- De-esser ---------- */
void fm1_deesser_defaults(Fm1DeesserParams *p) { p->threshold_db = -30.0f; p->frequency_hz = 6500.0f; p->amount = 0.5f; }

void fm1_deesser_process(Fm1Deesser *d, const Fm1DeesserParams *p, int sr, const float *in, float *out, int n)
{
    fm1_biquad_set(&d->band, FM1_BQ_BP, (float)sr, clampf(p->frequency_hz, 3000.0f, 10000.0f), 1.2f, 0);
    const float thr = clampf(p->threshold_db, -60.0f, 0.0f), amt = clampf(p->amount, 0.0f, 1.0f);
    const float at = coef_ms(0.5f, sr), rl = coef_ms(40.0f, sr);
    for (int i = 0; i < n; ++i) {
        float band;
        fm1_biquad_process(&d->band, &in[i], &band, 1);
        const float a = fabsf(band);
        d->env = a > d->env ? a + at * (d->env - a) : a + rl * (d->env - a);
        const float over = lin2db(d->env) - thr;
        const float want = over > 0.0f ? over * 0.75f * amt : 0.0f; /* ~4:1 op het sibilantiebandje */
        d->gr_db = want > d->gr_db ? want + at * (d->gr_db - want) : want + rl * (d->gr_db - want);
        out[i] = in[i] - band * (1.0f - db2lin(-d->gr_db));
    }
}

/* ---------- Limiter ---------- */
int fm1_limiter_init(Fm1Limiter *l, int sr)
{
    if (l == 0 || sr < 8000 || sr > 96000) return -1;
    __builtin_memset(l, 0, sizeof *l);
    l->sr = sr;
    l->n_look = (int)(0.0015f * (float)sr);
    if (l->n_look < 2) l->n_look = 2;
    if (l->n_look > FM1_LIM_MAX) l->n_look = FM1_LIM_MAX;
    l->gain = 1.0f;
    for (int i = 0; i < FM1_LIM_MAX; ++i) { l->gt[i] = 1.0f; l->mn[i] = 1.0f; }
    l->msum = (float)l->n_look;
    return 0;
}
int fm1_limiter_latency(const Fm1Limiter *l) { return l->n_look - 1; }

void fm1_limiter_process(Fm1Limiter *l, float ceiling_db, const float *in, float *out, int n)
{
    const float ceil_lin = db2lin(clampf(ceiling_db, -24.0f, 0.0f)) * 0.999f;
    const int N = l->n_look;
    for (int i = 0; i < n; ++i) {
        float x = isfinite(in[i]) ? in[i] : 0.0f;
        const int p = l->pos;
        l->dly[p] = x;
        const float a = fabsf(x);
        l->gt[p] = a > ceil_lin ? ceil_lin / a : 1.0f;
        float m = 1.0f; /* min over laatste N doelwaarden */
        for (int k = 0; k < N; ++k) { const float v = l->gt[(p - k + FM1_LIM_MAX) % FM1_LIM_MAX]; if (v < m) m = v; }
        l->msum += m - l->mn[(p - N + FM1_LIM_MAX) % FM1_LIM_MAX];
        l->mn[p] = m;
        const float g = l->msum / (float)N; /* gemiddelde van N minima: nooit boven doel */
        const int dp = (p - (N - 1) + FM1_LIM_MAX) % FM1_LIM_MAX;
        out[i] = l->dly[dp] * g;
        l->pos = (p + 1) % FM1_LIM_MAX;
    }
}

/* ---------- Saturatie ---------- */
void fm1_saturate(float drive, float mix, const float *in, float *out, int n)
{
    drive = clampf(drive, 0.0f, 1.0f);
    mix = clampf(mix, 0.0f, 1.0f);
    const float k = 1.0f + drive * 9.0f, norm = 1.0f / tanhf(k);
    for (int i = 0; i < n; ++i) out[i] = (1.0f - mix) * in[i] + mix * tanhf(k * in[i]) * norm;
}

/* ---------- Delay ---------- */
void fm1_delay_init(Fm1Delay *d, float *buf, unsigned len)
{
    d->buf = buf; d->len = len; d->w = 0; d->damp_z = 0.0f;
    for (unsigned i = 0; i < len; ++i) buf[i] = 0.0f;
}

void fm1_delay_process(Fm1Delay *d, int sr, float time_ms, float feedback, float mix, const float *in, float *out, int n)
{
    feedback = clampf(feedback, 0.0f, 0.92f); /* begrensd: onstabiele feedback onmogelijk */
    mix = clampf(mix, 0.0f, 1.0f);
    unsigned dl = (unsigned)(clampf(time_ms, 1.0f, 4000.0f) * 0.001f * (float)sr);
    if (dl >= d->len) dl = d->len - 1u;
    for (int i = 0; i < n; ++i) {
        const float wet = d->buf[(d->w + d->len - dl) % d->len];
        d->damp_z += 0.4f * (wet - d->damp_z); /* demping in de feedbacklus */
        d->buf[d->w] = in[i] + feedback * d->damp_z;
        d->w = (d->w + 1u) % d->len;
        out[i] = in[i] + mix * wet;
    }
}

/* ---------- Reverb ---------- */
static const int kComb[8] = {1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617};
static const int kAp[4] = {556, 441, 341, 225};

int fm1_reverb_init(Fm1Reverb *r, int sr)
{
    if (r == 0 || sr < 8000 || sr > 96000) return -1;
    __builtin_memset(r, 0, sizeof *r);
    r->sr = sr;
    const float sc = (float)sr / 44100.0f;
    for (int i = 0; i < 8; ++i) { r->cl[i] = (int)((float)kComb[i] * sc); if (r->cl[i] > FM1_REV_COMB) r->cl[i] = FM1_REV_COMB; }
    for (int i = 0; i < 4; ++i) { r->al[i] = (int)((float)kAp[i] * sc); if (r->al[i] > 1024) r->al[i] = 1024; }
    return 0;
}

void fm1_reverb_process(Fm1Reverb *r, float decay_s, float pre_ms, float mix, const float *in, float *out, int n)
{
    decay_s = clampf(decay_s, 0.2f, 8.0f);
    mix = clampf(mix, 0.0f, 1.0f);
    int pre = (int)(clampf(pre_ms, 0.0f, 100.0f) * 0.001f * (float)r->sr);
    if (pre > FM1_REV_PRE - 1) pre = FM1_REV_PRE - 1;
    const float damp = 0.35f;
    for (int i = 0; i < n; ++i) {
        r->pre[r->pw & (FM1_REV_PRE - 1)] = in[i];
        const float x = r->pre[(r->pw - (unsigned)pre) & (FM1_REV_PRE - 1)] * 0.015f;
        r->pw++;
        float acc = 0.0f;
        for (int c = 0; c < 8; ++c) {
            const float fb = powf(10.0f, -3.0f * (float)r->cl[c] / ((float)r->sr * decay_s)); /* RT60-gebaseerd */
            const float y = r->comb[c][r->ci[c]];
            r->cz[c] = y * (1.0f - damp) + r->cz[c] * damp;
            r->comb[c][r->ci[c]] = x + r->cz[c] * fb;
            if (++r->ci[c] >= r->cl[c]) r->ci[c] = 0;
            acc += y;
        }
        for (int a = 0; a < 4; ++a) {
            const float b = r->ap[a][r->ai[a]];
            r->ap[a][r->ai[a]] = acc + b * 0.5f;
            acc = b - acc;
            if (++r->ai[a] >= r->al[a]) r->ai[a] = 0;
        }
        out[i] = in[i] + mix * acc * 3.0f;
    }
}

/* ---------- Doubler ---------- */
void fm1_doubler_process(Fm1Doubler *d, int sr, float mix, float detune_cents, float delay_ms, float width,
                         const float *in, float *outl, float *outr, int n)
{
    mix = clampf(mix, 0.0f, 1.0f); width = clampf(width, 0.0f, 1.0f);
    const float base = clampf(delay_ms, 5.0f, 35.0f) * 0.001f * (float)sr;
    const float r1 = 0.43f, r2 = 0.57f;
    const float dev = clampf(detune_cents, 0.0f, 40.0f) / 1731.0f; /* relatieve snelheidsafwijking */
    const float depth1 = dev * (float)sr / (2.0f * FM1_PI * r1), depth2 = dev * (float)sr / (2.0f * FM1_PI * r2);
    for (int i = 0; i < n; ++i) {
        d->w++;
        d->buf[d->w & 4095u] = in[i];
        d->ph1 += r1 / (float)sr; d->ph2 += r2 / (float)sr;
        d->ph1 -= floorf(d->ph1); d->ph2 -= floorf(d->ph2);
        float v[2], dl[2] = {base + depth1 * sinf(2.0f * FM1_PI * d->ph1), base * 1.15f + depth2 * sinf(2.0f * FM1_PI * d->ph2)};
        for (int k = 0; k < 2; ++k) {
            if (dl[k] > 4090.0f) dl[k] = 4090.0f;
            const int di = (int)dl[k]; const float fr = dl[k] - (float)di;
            const float a = d->buf[(d->w - (unsigned)di) & 4095u], b = d->buf[(d->w - (unsigned)di - 1u) & 4095u];
            v[k] = a + fr * (b - a);
        }
        const float dry = in[i] * (1.0f - 0.35f * mix);
        outl[i] = dry + mix * (v[0] + (1.0f - width) * v[1]) * 0.7f;
        outr[i] = dry + mix * (v[1] + (1.0f - width) * v[0]) * 0.7f;
    }
}

/* ---------- Harmonie ---------- */
int fm1_harmony_init(Fm1Harmony *h, int sr)
{
    for (int v = 0; v < FM1_HARM_VOICES; ++v) { if (fm1_shift_init(&h->sh[v], sr) != 0) return -1; h->ratio_smooth[v] = 1.0f; }
    return 0;
}

void fm1_harmony_process(Fm1Harmony *h, int root_pc, uint16_t scale_mask, const int intervals[FM1_HARM_VOICES],
                         const float levels[FM1_HARM_VOICES], const float pans[FM1_HARM_VOICES], float det_midi,
                         float tgt_midi, int voiced, const float *in, float *outl, float *outr, int n)
{
    for (int i = 0; i < n; ++i) outl[i] = outr[i] = 0.0f;
    float tmp[512];
    for (int v = 0; v < FM1_HARM_VOICES; ++v) {
        float ratio = 1.0f, lvl = 0.0f;
        if (intervals[v] != 0 && voiced) {
            const int vm = fm1_scale_step((int)floorf(tgt_midi + 0.5f), root_pc, scale_mask, intervals[v]);
            ratio = exp2f(((float)vm - det_midi) / 12.0f);
            lvl = clampf(levels[v], 0.0f, 1.0f);
        }
        const float pan = clampf(pans[v], -1.0f, 1.0f);
        const float gl = lvl * sqrtf(0.5f * (1.0f - pan)), gr = lvl * sqrtf(0.5f * (1.0f + pan));
        for (int off = 0; off < n; off += 512) {
            const int len = (n - off < 512) ? n - off : 512;
            fm1_shift_process(&h->sh[v], in + off, tmp, len, ratio);
            for (int i = 0; i < len; ++i) { outl[off + i] += gl * tmp[i]; outr[off + i] += gr * tmp[i]; }
        }
    }
}

/* ---------- Vocoder ---------- */
int fm1_vocoder_init(Fm1Vocoder *v, int sr)
{
    if (v == 0 || sr < 8000 || sr > 96000) return -1;
    __builtin_memset(v, 0, sizeof *v);
    v->sr = sr;
    for (int b = 0; b < FM1_VOC_BANDS; ++b) {
        const float hz = 120.0f * powf(8000.0f / 120.0f, (float)b / (float)(FM1_VOC_BANDS - 1));
        for (int k = 0; k < 2; ++k) {
            fm1_biquad_set(&v->mod[b][k], FM1_BQ_BP, (float)sr, hz, 4.0f, 0);
            fm1_biquad_set(&v->car[b][k], FM1_BQ_BP, (float)sr, hz, 4.0f, 0);
        }
    }
    return 0;
}

static float polyblep(float t, float dt)
{
    if (t < dt) { t /= dt; return t + t - t * t - 1.0f; }
    if (t > 1.0f - dt) { t = (t - 1.0f) / dt; return t * t + t + t + 1.0f; }
    return 0.0f;
}

void fm1_vocoder_process(Fm1Vocoder *v, float carrier_hz, float mix, const float *in, float *out, int n)
{
    mix = clampf(mix, 0.0f, 1.0f);
    const float dt = clampf(carrier_hz, 0.0f, 2000.0f) / (float)v->sr;
    const float rel = coef_ms(8.0f, v->sr), atk = coef_ms(2.0f, v->sr);
    for (int i = 0; i < n; ++i) {
        float car = 0.0f;
        if (dt > 0.0f) {
            v->phase += dt; v->phase -= floorf(v->phase);
            car = 2.0f * v->phase - 1.0f - polyblep(v->phase, dt); /* band-limited saw */
        }
        float y = 0.0f;
        for (int b = 0; b < FM1_VOC_BANDS; ++b) {
            float m = in[i], c = car;
            fm1_biquad_process(&v->mod[b][0], &m, &m, 1); fm1_biquad_process(&v->mod[b][1], &m, &m, 1);
            fm1_biquad_process(&v->car[b][0], &c, &c, 1); fm1_biquad_process(&v->car[b][1], &c, &c, 1);
            const float a = fabsf(m);
            v->env[b] = a > v->env[b] ? a + atk * (v->env[b] - a) : a + rel * (v->env[b] - a);
            y += c * v->env[b];
        }
        out[i] = (1.0f - mix) * in[i] + mix * y * 6.0f;
    }
}
