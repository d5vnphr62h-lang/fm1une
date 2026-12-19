#ifndef FM1_SHIFT_H
#define FM1_SHIFT_H

/* Hoorbare pitch shifter (v0.1): dual-tap crossfading delay line.
 * Bekende beperking: geen formant-behoud en lichte modulatie bij ratio-rust;
 * PSOLA/formant-preserving variant staat op de roadmap. Latentie ~ win/2. */

#ifdef __cplusplus
extern "C" {
#endif

#define FM1_SHIFT_BUF 8192

typedef struct {
    float buf[FM1_SHIFT_BUF];
    unsigned w;
    float phase;
    int win;
    float ratio;      /* per sample geslewd */
    float smooth_k;
} Fm1Shifter;

int fm1_shift_init(Fm1Shifter *s, int sample_rate_hz);
/* ratio_target = f_out/f_in, begrensd tot 0.25..4. in/out mogen gelijk zijn. */
void fm1_shift_process(Fm1Shifter *s, const float *in, float *out, int n, float ratio_target);
int fm1_shift_latency_samples(const Fm1Shifter *s);

#ifdef __cplusplus
}
#endif
#endif
