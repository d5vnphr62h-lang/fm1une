#include "fm1_chain.h"

#include <math.h>

#define BLK 256

static float db2lin(float db) { return powf(10.0f, db * 0.05f); }
static float clampf(float v, float lo, float hi)
{
    if (!isfinite(v)) return lo;
    return v < lo ? lo : (v > hi ? hi : v);
}

void fm1_chain_defaults(Fm1ChainParams *p)
{
    __builtin_memset(p, 0, sizeof *p);
    p->gate_on = 0; p->eq_on = 1; p->comp_on = 1; p->deesser_on = 1;
    fm1_gate_defaults(&p->gate);
    fm1_corrector_defaults(&p->pitch);
    fm1_eq_defaults(&p->eq);
    fm1_comp_defaults(&p->comp);
    fm1_deesser_defaults(&p->deesser);
    p->double_delay_ms = 18.0f; p->double_detune_cents = 8.0f; p->stereo_width = 0.6f;
    p->delay_time_ms = 250.0f; p->delay_feedback = 0.3f;
    p->reverb_decay_s = 1.6f; p->reverb_predelay_ms = 15.0f;
    p->limiter_ceiling_db = -1.0f;
    for (int v = 0; v < FM1_HARM_VOICES; ++v) p->harm_levels[v] = 0.5f;
    p->harm_pans[0] = -0.6f; p->harm_pans[1] = 0.6f;
}

int fm1_chain_init(Fm1Chain *c, int sr)
{
    if (c == 0) return -1;
    __builtin_memset(c, 0, sizeof *c);
    c->sr = sr;
    Fm1EqParams ep;
    fm1_eq_defaults(&ep);
    if (fm1_corrector_init(&c->pitch, sr) || fm1_vocoder_init(&c->vocoder, sr) || fm1_reverb_init(&c->reverb, sr) ||
        fm1_harmony_init(&c->harmony, sr) || fm1_limiter_init(&c->lim_l, sr) || fm1_limiter_init(&c->lim_r, sr))
        return -1;
    fm1_eq_update(&c->eq, &ep, sr);
    fm1_delay_init(&c->delay, c->delay_buf, FM1_CHAIN_DELAY);
    c->carrier_hz = 110.0f;
    return 0;
}

int fm1_chain_latency_samples(const Fm1Chain *c)
{
    return fm1_corrector_latency_samples(&c->pitch) + fm1_limiter_latency(&c->lim_l);
}

void fm1_chain_process(Fm1Chain *c, const Fm1ChainParams *p, const float *in, float *outl, float *outr, int n)
{
    float x[BLK], pc[BLK], m[BLK], hl[BLK], hr[BLK];
    const float gain = db2lin(clampf(p->input_gain_db, -24.0f, 24.0f));
    const float outg = db2lin(clampf(p->output_level_db, -48.0f, 12.0f));
    for (int off = 0; off < n; off += BLK) {
        const int len = (n - off < BLK) ? n - off : BLK;
        float ipk = 0.0f;
        for (int i = 0; i < len; ++i) {
            x[i] = isfinite(in[off + i]) ? in[off + i] * gain : 0.0f;
            if (fabsf(x[i]) > ipk) ipk = fabsf(x[i]);
        }
        c->in_peak = ipk;
        float *L = outl + off, *R = outr + off;
        if (p->bypass) {
            for (int i = 0; i < len; ++i) L[i] = R[i] = x[i] * outg;
        } else {
            if (p->gate_on) fm1_gate_process(&c->gate, &p->gate, c->sr, x, x, len);
            fm1_corrector_process(&c->pitch, &p->pitch, x, pc, len);
            fm1_eq_update(&c->eq, &p->eq, c->sr); /* goedkoop genoeg per blok; coeffs alleen herberekend bij wijziging is TODO */
            if (p->eq_on) fm1_eq_process(&c->eq, pc, m, len); else for (int i = 0; i < len; ++i) m[i] = pc[i];
            if (p->comp_on) { fm1_comp_process(&c->comp, &p->comp, c->sr, m, m, len); c->comp_gr_db = c->comp.gr_db; }
            if (p->deesser_on) { fm1_deesser_process(&c->deesser, &p->deesser, c->sr, m, m, len); c->deesser_gr_db = c->deesser.gr_db; }
            if (p->sat_drive > 0.0f) fm1_saturate(p->sat_drive, p->sat_mix > 0.0f ? p->sat_mix : 1.0f, m, m, len);
            if (p->vocoder_mix > 0.0f) {
                const Fm1Corrector *k = &c->pitch;
                if (k->voiced && k->tgt_midi > 0.0f) c->carrier_hz = fm1_midi_to_hz(k->tgt_midi - 12.0f, p->pitch.a4_hz);
                fm1_vocoder_process(&c->vocoder, c->carrier_hz, p->vocoder_mix, m, m, len);
            }
            if (p->delay_mix > 0.0f) fm1_delay_process(&c->delay, c->sr, p->delay_time_ms, p->delay_feedback, p->delay_mix, m, m, len);
            if (p->reverb_mix > 0.0f) fm1_reverb_process(&c->reverb, p->reverb_decay_s, p->reverb_predelay_ms, p->reverb_mix, m, m, len);
            fm1_doubler_process(&c->doubler, c->sr, p->double_mix, p->double_detune_cents, p->double_delay_ms,
                                p->stereo_width, m, L, R, len);
            int any = 0;
            for (int v = 0; v < FM1_HARM_VOICES; ++v) any |= p->harm_intervals[v] != 0;
            if (any) {
                fm1_harmony_process(&c->harmony, p->pitch.root_pc, p->pitch.scale_mask, p->harm_intervals, p->harm_levels,
                                    p->harm_pans, c->pitch.det_midi, c->pitch.tgt_midi, c->pitch.voiced, pc, hl, hr, len);
                for (int i = 0; i < len; ++i) { L[i] += hl[i]; R[i] += hr[i]; }
            }
            for (int i = 0; i < len; ++i) { L[i] *= outg; R[i] *= outg; }
        }
        fm1_limiter_process(&c->lim_l, p->limiter_ceiling_db, L, L, len);
        fm1_limiter_process(&c->lim_r, p->limiter_ceiling_db, R, R, len);
        float opk = 0.0f;
        for (int i = 0; i < len; ++i) { const float a = fabsf(L[i]) > fabsf(R[i]) ? fabsf(L[i]) : fabsf(R[i]); if (a > opk) opk = a; }
        c->out_peak = opk;
    }
}
