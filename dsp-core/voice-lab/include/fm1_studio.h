#ifndef FM1_STUDIO_H
#define FM1_STUDIO_H

/* Studio-modules voor stem: EQ, gate, compressor, de-esser, limiter, saturatie,
 * doubler, delay, reverb, harmonie, vocoder. Allocatie-vrij (vaste buffers of door
 * de aanroeper geleverd geheugen), mono per module tenzij anders vermeld.
 * Parameternamen/units volgen docs/VOICE_ENGINE_SPEC.md. Alle modules: niet-eindige
 * of buiten-bereik parameters worden begrensd, nooit doorgegeven. */

#include <stdint.h>

#include "fm1_shift.h"

#ifdef __cplusplus
extern "C" {
#endif

/* ---------- Biquad / EQ (RBJ cookbook) ---------- */
typedef enum { FM1_BQ_HP, FM1_BQ_LP, FM1_BQ_LOWSHELF, FM1_BQ_HIGHSHELF, FM1_BQ_PEAK, FM1_BQ_BP } Fm1BiquadType;
typedef struct { float b0, b1, b2, a1, a2, z1, z2; } Fm1Biquad;
void fm1_biquad_set(Fm1Biquad *b, Fm1BiquadType t, float sr, float hz, float q, float gain_db);
void fm1_biquad_process(Fm1Biquad *b, const float *in, float *out, int n);

typedef struct { /* eq.* */
    float hp_hz, low_gain_db, lowmid_gain_db, presence_gain_db, air_gain_db;
} Fm1EqParams;
typedef struct { Fm1Biquad hp, low, lowmid, presence, air; } Fm1Eq;
void fm1_eq_defaults(Fm1EqParams *p);
void fm1_eq_update(Fm1Eq *e, const Fm1EqParams *p, int sr);
void fm1_eq_process(Fm1Eq *e, const float *in, float *out, int n);

/* ---------- Gate / expander ---------- */
typedef struct { float threshold_db, ratio, attack_ms, hold_ms, release_ms, range_db; } Fm1GateParams;
typedef struct { float env, gain; int hold; } Fm1Gate;
void fm1_gate_defaults(Fm1GateParams *p);
void fm1_gate_process(Fm1Gate *g, const Fm1GateParams *p, int sr, const float *in, float *out, int n);

/* ---------- Compressor (feed-forward, soft knee) ---------- */
typedef struct { float threshold_db, ratio, attack_ms, release_ms, knee_db, makeup_db; } Fm1CompParams;
typedef struct { float env_db, gr_db; } Fm1Comp;
void fm1_comp_defaults(Fm1CompParams *p);
void fm1_comp_process(Fm1Comp *c, const Fm1CompParams *p, int sr, const float *in, float *out, int n);

/* ---------- De-esser (split-band) ---------- */
typedef struct { float threshold_db, frequency_hz, amount; } Fm1DeesserParams;
typedef struct { Fm1Biquad band; float env; float gr_db; } Fm1Deesser;
void fm1_deesser_defaults(Fm1DeesserParams *p);
void fm1_deesser_process(Fm1Deesser *d, const Fm1DeesserParams *p, int sr, const float *in, float *out, int n);

/* ---------- Lookahead-limiter (digitaal plafond, gegarandeerd) ---------- */
#define FM1_LIM_MAX 256
typedef struct {
    float dly[FM1_LIM_MAX], gt[FM1_LIM_MAX], mn[FM1_LIM_MAX];
    float gain, msum;
    int pos, n_look, sr;
} Fm1Limiter;
int fm1_limiter_init(Fm1Limiter *l, int sr);
int fm1_limiter_latency(const Fm1Limiter *l);
void fm1_limiter_process(Fm1Limiter *l, float ceiling_db, const float *in, float *out, int n);

/* ---------- Saturatie ---------- */
void fm1_saturate(float drive, float mix, const float *in, float *out, int n); /* drive 0..1 */

/* ---------- Delay (caller-geleverd buffer, begrensde feedback) ---------- */
typedef struct { float *buf; unsigned len, w; float damp_z; } Fm1Delay;
void fm1_delay_init(Fm1Delay *d, float *buf, unsigned len);
void fm1_delay_process(Fm1Delay *d, int sr, float time_ms, float feedback, float mix, const float *in, float *out, int n);

/* ---------- Reverb (Freeverb-achtig; Schroeder-comb/allpass, publiek domein-algoritme) ---------- */
#define FM1_REV_COMB 4096
#define FM1_REV_PRE 8192
typedef struct {
    float comb[8][FM1_REV_COMB], ap[4][1024], pre[FM1_REV_PRE], cz[8];
    int ci[8], cl[8], ai[4], al[4];
    unsigned pw;
    int sr;
} Fm1Reverb;
int fm1_reverb_init(Fm1Reverb *r, int sr);
void fm1_reverb_process(Fm1Reverb *r, float decay_s, float pre_delay_ms, float mix, const float *in, float *out, int n);

/* ---------- Doubler (stereo uit mono) ---------- */
typedef struct { float buf[4096]; unsigned w; float ph1, ph2; } Fm1Doubler;
void fm1_doubler_process(Fm1Doubler *d, int sr, float mix, float detune_cents, float delay_ms, float width,
                         const float *in, float *outl, float *outr, int n);

/* ---------- Harmonie (scale-gebonden, tot 3 stemmen) ---------- */
#define FM1_HARM_VOICES 3
typedef struct {
    Fm1Shifter sh[FM1_HARM_VOICES];
    float ratio_smooth[FM1_HARM_VOICES];
} Fm1Harmony;
int fm1_harmony_init(Fm1Harmony *h, int sr);
/* intervals: schaalgraden (bv. +2 = terts, +4 = kwint, -3), 0 = stem uit.
 * det_midi/tgt_midi: gedetecteerde en (gecorrigeerde) doelnoot; levels 0..1, pan -1..1. */
void fm1_harmony_process(Fm1Harmony *h, int root_pc, uint16_t scale_mask, const int intervals[FM1_HARM_VOICES],
                         const float levels[FM1_HARM_VOICES], const float pans[FM1_HARM_VOICES], float det_midi,
                         float tgt_midi, int voiced, const float *in, float *outl, float *outr, int n);

/* ---------- Vocoder (16 banden, interne saw-carrier op doelnoot) ---------- */
#define FM1_VOC_BANDS 16
typedef struct {
    Fm1Biquad mod[FM1_VOC_BANDS][2], car[FM1_VOC_BANDS][2];
    float env[FM1_VOC_BANDS], phase;
    int sr;
} Fm1Vocoder;
int fm1_vocoder_init(Fm1Vocoder *v, int sr);
/* carrier_hz <= 0 -> stil. mix 0..1 (1 = alleen vocoder). */
void fm1_vocoder_process(Fm1Vocoder *v, float carrier_hz, float mix, const float *in, float *out, int n);

#ifdef __cplusplus
}
#endif
#endif
