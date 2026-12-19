#include <math.h>
#include <stdio.h>
#include <stdlib.h>

#include "fm1_corrector.h"
#include "fm1_studio.h"

#define SR 48000
#define PI 3.14159265358979f
#define N (SR * 2)

static int fails;
#define CHECK(cond, ...)                                          \
    do {                                                          \
        if (!(cond)) {                                            \
            printf("FAIL %s:%d: ", __FILE__, __LINE__);           \
            printf(__VA_ARGS__);                                  \
            printf("\n");                                         \
            ++fails;                                              \
        }                                                         \
    } while (0)

static float in[N], a[N], b[N];
static Fm1Eq eq;
static Fm1Gate gate;
static Fm1Comp comp;
static Fm1Deesser des;
static Fm1Limiter lim;
static Fm1Reverb rev;
static Fm1Doubler dbl;
static Fm1Harmony harm;
static Fm1Vocoder voc;
static float delbuf[SR * 2];
static Fm1Delay del;

static void sine(float *x, int n, float hz, float amp)
{
    for (int i = 0; i < n; ++i) x[i] = amp * sinf(2.0f * PI * hz * (float)i / (float)SR);
}
static float rms(const float *x, int from, int to)
{
    double s = 0;
    for (int i = from; i < to; ++i) s += (double)x[i] * x[i];
    return (float)sqrt(s / (double)(to - from));
}
static float db(float x) { return 20.0f * log10f(x > 1e-9f ? x : 1e-9f); }
static int finite(const float *x, int n)
{
    for (int i = 0; i < n; ++i) if (!isfinite(x[i])) return 0;
    return 1;
}

int main(void)
{
    /* EQ */
    Fm1EqParams ep;
    fm1_eq_defaults(&ep);
    ep.presence_gain_db = 6.0f;
    fm1_eq_update(&eq, &ep, SR);
    sine(in, N, 20.0f, 0.5f); fm1_eq_process(&eq, in, a, N);
    CHECK(db(rms(a, SR, N)) - db(rms(in, SR, N)) < -12.0f, "HP 80Hz demping 20Hz");
    sine(in, N, 1000.0f, 0.5f); fm1_eq_process(&eq, in, a, N);
    CHECK(fabsf(db(rms(a, SR, N)) - db(rms(in, SR, N))) < 1.0f, "1k vlak");
    sine(in, N, 3500.0f, 0.1f); fm1_eq_process(&eq, in, a, N);
    CHECK(fabsf(db(rms(a, SR, N)) - db(rms(in, SR, N)) - 6.0f) < 0.7f, "presence +6 dB");

    /* Gate */
    Fm1GateParams gp;
    fm1_gate_defaults(&gp);
    gp.ratio = 4.0f; /* 2:1 geeft bij -11 dB onder drempel slechts ~11 dB reductie */
    srand(3);
    for (int i = 0; i < N; ++i) in[i] = 0.0005f * ((float)rand() / (float)RAND_MAX - 0.5f) * 2.0f;
    fm1_gate_process(&gate, &gp, SR, in, a, N);
    CHECK(db(rms(a, SR, N)) - db(rms(in, SR, N)) < -15.0f, "gate sluit op ruis");
    sine(in, N, 220.0f, 0.3f);
    fm1_gate_process(&gate, &gp, SR, in, a, N);
    CHECK(fabsf(db(rms(a, SR, N)) - db(rms(in, SR, N))) < 0.5f, "gate open bij signaal");

    /* Compressor: -6 dBFS, thr -18, 4:1, knee 0 -> -15 dB uit */
    Fm1CompParams cp;
    fm1_comp_defaults(&cp);
    cp.ratio = 4.0f; cp.knee_db = 0.0f; cp.makeup_db = 0.0f; cp.threshold_db = -18.0f;
    sine(in, N, 440.0f, 0.5f); /* piek -6 dBFS */
    fm1_comp_process(&comp, &cp, SR, in, a, N);
    float pk = 0;
    for (int i = SR; i < N; ++i) if (fabsf(a[i]) > pk) pk = fabsf(a[i]);
    CHECK(fabsf(db(pk) - (-15.0f)) < 1.5f, "compressor piek %.1f dB", db(pk));

    /* De-esser */
    Fm1DeesserParams dp;
    fm1_deesser_defaults(&dp);
    dp.amount = 1.0f; dp.threshold_db = -35.0f;
    sine(in, N, 6500.0f, 0.3f); fm1_deesser_process(&des, &dp, SR, in, a, N);
    CHECK(db(rms(a, SR, N)) - db(rms(in, SR, N)) < -3.0f, "sibilant gedempt");
    sine(in, N, 200.0f, 0.3f); fm1_deesser_process(&des, &dp, SR, in, a, N);
    CHECK(fabsf(db(rms(a, SR, N)) - db(rms(in, SR, N))) < 0.3f, "lage tonen ongemoeid");

    /* Limiter: harde garantie op plafond */
    fm1_limiter_init(&lim, SR);
    srand(5);
    for (int i = 0; i < N; ++i) in[i] = 3.0f * sinf(2.0f * PI * 300.0f * (float)i / SR) * ((i / 4000) % 2 ? 1.0f : 0.1f) + 0.5f * ((float)rand() / (float)RAND_MAX - 0.5f);
    for (int i = 0; i < N; i += 100) fm1_limiter_process(&lim, -1.0f, in + i, a + i, 100);
    pk = 0;
    for (int i = 0; i < N; ++i) if (fabsf(a[i]) > pk) pk = fabsf(a[i]);
    CHECK(pk <= powf(10.0f, -1.0f / 20.0f) + 1e-4f, "limiter piek %.4f > plafond", pk);
    fm1_limiter_init(&lim, SR);
    sine(in, N, 440.0f, 0.2f);
    fm1_limiter_process(&lim, -1.0f, in, a, N);
    CHECK(fabsf(db(rms(a, SR, N)) - db(rms(in, SR, N))) < 0.1f, "limiter transparant onder plafond");

    /* Saturatie */
    sine(in, N, 220.0f, 1.0f);
    fm1_saturate(1.0f, 1.0f, in, a, N);
    pk = 0; for (int i = 0; i < N; ++i) if (fabsf(a[i]) > pk) pk = fabsf(a[i]);
    CHECK(pk <= 1.0001f, "saturatie begrensd");
    fm1_saturate(0.7f, 0.0f, in, a, N);
    CHECK(a[1234] == in[1234], "mix 0 = identiteit");

    /* Delay: echo na 100 ms; feedback 5.0 wordt begrensd */
    fm1_delay_init(&del, delbuf, SR * 2);
    for (int i = 0; i < N; ++i) in[i] = 0.0f;
    in[0] = 1.0f;
    fm1_delay_process(&del, SR, 100.0f, 5.0f, 0.5f, in, a, N);
    CHECK(fabsf(a[4800] - 0.5f) < 0.01f, "echo %.3f", a[4800]);
    CHECK(rms(a, N - SR / 2, N) < 0.01f && finite(a, N), "delay-feedback stabiel");

    /* Reverb */
    fm1_reverb_init(&rev, SR);
    fm1_reverb_process(&rev, 2.0f, 10.0f, 1.0f, in, a, N);
    const float e1 = rms(a, 2000, 20000), e2 = rms(a, SR, SR + 18000);
    CHECK(finite(a, N) && e1 > 1e-4f && e2 < e1 * 0.5f, "reverb tail e1=%g e2=%g", e1, e2);
    float rt = db(rms(a, SR / 2 + 1, SR / 2 + 4800));
    float r0 = db(rms(a, 1, 4800));
    CHECK(rt < r0, "reverb daalt");

    /* Doubler */
    sine(in, N, 220.0f, 0.4f);
    fm1_doubler_process(&dbl, SR, 0.0f, 10.0f, 18.0f, 1.0f, in, a, b, N);
    CHECK(fabsf(a[777] - in[777]) < 1e-6f, "doubler mix0 = dry");
    fm1_doubler_process(&dbl, SR, 1.0f, 12.0f, 18.0f, 1.0f, in, a, b, N);
    float diff = 0; for (int i = SR; i < N; ++i) diff += fabsf(a[i] - b[i]);
    CHECK(finite(a, N) && diff / (float)SR > 0.01f, "doubler stereo-verschil %.4f", diff / (float)SR);

    /* Harmonie: A3 (57) + 2 schaalgraden in C-majeur = C4 (261.6 Hz), links gepand */
    fm1_harmony_init(&harm, SR);
    const int iv[3] = {2, 0, 0};
    const float lv[3] = {1, 0, 0}, pn[3] = {-1, 0, 0};
    for (int i = 0; i < N; ++i) { float s = 0; for (int h = 1; h <= 6; ++h) s += sinf(2 * PI * 220.0f * (float)(h * i) / SR) / (float)h; in[i] = 0.25f * s; }
    fm1_harmony_process(&harm, 0, 0x0AB5u, iv, lv, pn, 57.0f, 57.0f, 1, in, a, b, N);
    static Fm1F0 f0;
    fm1_f0_init(&f0, SR); fm1_f0_push(&f0, a + N - 8192, 8192);
    int ok = fm1_f0_estimate(&f0);
    CHECK(ok && fabsf(f0.hz - 261.63f) < 3.0f, "harmonie hz=%.2f", f0.hz);
    CHECK(rms(b, SR, N) < 1e-5f, "pan volledig links");

    /* Vocoder */
    fm1_vocoder_init(&voc, SR);
    fm1_vocoder_process(&voc, 110.0f, 1.0f, in, a, N);
    CHECK(finite(a, N) && rms(a, SR, N) > 0.01f, "vocoder produceert klank %.4f", rms(a, SR, N));
    for (int i = 0; i < N; ++i) in[i] = 0.0f;
    fm1_vocoder_process(&voc, 110.0f, 1.0f, in, a, N);
    CHECK(rms(a, N - 4800, N) < 1e-4f, "vocoder stil bij stille modulator");

    printf(fails ? "FAILED (%d)\n" : "OK: eq, gate, comp, deesser, limiter, sat, delay, reverb, doubler, harmony, vocoder\n", fails);
    return fails != 0;
}
