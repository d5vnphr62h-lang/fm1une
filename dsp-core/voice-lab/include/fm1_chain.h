#ifndef FM1_CHAIN_H
#define FM1_CHAIN_H

/* Volledige stemketen in de volgorde van docs/VOICE_ENGINE_SPEC.md:
 * trim -> gate -> pitch -> EQ -> comp -> de-esser -> saturatie -> vocoder -> delay -> reverb
 * (+ doubler/harmonie parallel) -> output-level -> limiter. Mono in, stereo uit. */

#include "fm1_corrector.h"
#include "fm1_studio.h"

#ifdef __cplusplus
extern "C" {
#endif

#define FM1_CHAIN_DELAY 65536

typedef struct {
    int bypass;                 /* system.bypass: droog signaal, alleen limiter actief */
    float input_gain_db;        /* input.gain_db -24..24 */
    int gate_on, eq_on, comp_on, deesser_on;
    Fm1GateParams gate;
    Fm1CorrectorParams pitch;
    Fm1EqParams eq;
    Fm1CompParams comp;
    Fm1DeesserParams deesser;
    float sat_drive, sat_mix;   /* character.saturation */
    float vocoder_mix;          /* 0 = uit */
    float double_mix, double_detune_cents, double_delay_ms, stereo_width;
    int harm_intervals[FM1_HARM_VOICES];
    float harm_levels[FM1_HARM_VOICES], harm_pans[FM1_HARM_VOICES];
    float delay_time_ms, delay_feedback, delay_mix;
    float reverb_decay_s, reverb_predelay_ms, reverb_mix;
    float output_level_db;      /* output.level_db -48..12 */
    float limiter_ceiling_db;   /* dynamics.limiter.ceiling_db -12..0 */
} Fm1ChainParams;

typedef struct {
    int sr;
    Fm1Corrector pitch;
    Fm1Eq eq;
    Fm1Gate gate;
    Fm1Comp comp;
    Fm1Deesser deesser;
    Fm1Vocoder vocoder;
    Fm1Delay delay;
    float delay_buf[FM1_CHAIN_DELAY];
    Fm1Reverb reverb;
    Fm1Doubler doubler;
    Fm1Harmony harmony;
    Fm1Limiter lim_l, lim_r;
    float carrier_hz;
    /* telemetrie */
    float in_peak, out_peak, comp_gr_db, deesser_gr_db;
} Fm1Chain;

void fm1_chain_defaults(Fm1ChainParams *p);
int fm1_chain_init(Fm1Chain *c, int sample_rate_hz);
int fm1_chain_latency_samples(const Fm1Chain *c);
/* n willekeurig; interne verwerking in blokken van <= 256. in en outl/outr mogen niet overlappen. */
void fm1_chain_process(Fm1Chain *c, const Fm1ChainParams *p, const float *in, float *outl, float *outr, int n);

#ifdef __cplusplus
}
#endif
#endif
