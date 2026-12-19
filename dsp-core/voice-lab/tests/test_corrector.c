#include <math.h>
#include <stdio.h>
#include <stdlib.h>

#include "fm1_corrector.h"

#define SR 48000
#define PI 3.14159265358979f

static int fails;
#define CHECK(cond, ...)                                                       \
    do {                                                                       \
        if (!(cond)) {                                                         \
            printf("FAIL %s:%d: ", __FILE__, __LINE__);                        \
            printf(__VA_ARGS__);                                               \
            printf("\n");                                                      \
            ++fails;                                                           \
        }                                                                      \
    } while (0)

static float detect_hz(const float *x, int n)
{
    static Fm1F0 f;
    fm1_f0_init(&f, SR);
    fm1_f0_push(&f, x, n);
    return fm1_f0_estimate(&f) ? f.hz : 0.0f;
}

static void sine(float *x, int n, float hz, float amp)
{
    for (int i = 0; i < n; ++i) x[i] = amp * sinf(2.0f * PI * hz * (float)i / (float)SR);
}

/* Stemachtig signaal: grondtoon + harmonischen */
static void voice(float *x, int n, float hz)
{
    for (int i = 0; i < n; ++i) {
        float s = 0.0f;
        for (int h = 1; h <= 6; ++h) s += sinf(2.0f * PI * hz * (float)(h * i) / (float)SR) / (float)h;
        x[i] = 0.25f * s;
    }
}

static Fm1Corrector cor;

int main(void)
{
    const int n = SR * 2;
    float *in = malloc(sizeof(float) * (size_t)n), *out = malloc(sizeof(float) * (size_t)n);

    /* 1. YIN op zuivere sinus en stemachtig signaal */
    sine(in, 8192, 220.0f, 0.5f);
    float hz = detect_hz(in, 8192);
    CHECK(fabsf(hz - 220.0f) < 0.6f, "yin sinus 220: %.2f", hz);
    voice(in, 8192, 147.0f);
    hz = detect_hz(in, 8192);
    CHECK(fabsf(hz - 147.0f) < 0.8f, "yin voice 147: %.2f", hz);

    /* 2. Stilte en ruis zijn stemloos */
    for (int i = 0; i < 8192; ++i) in[i] = 0.0f;
    CHECK(detect_hz(in, 8192) == 0.0f, "stilte moet stemloos zijn");
    srand(1);
    for (int i = 0; i < 8192; ++i) in[i] = 0.3f * ((float)rand() / (float)RAND_MAX - 0.5f);
    CHECK(detect_hz(in, 8192) == 0.0f, "witte ruis moet stemloos zijn");

    /* 3. Quantizer + scale-stap */
    float last = 60.0f;
    CHECK(fm1_quantize_midi(61.4f, 0, 0x0AB5u, &last) == 62.0f, "C#+40c in C-majeur -> D");
    CHECK(fm1_scale_step(60, 0, 0x0AB5u, 2) == 64, "terts boven C in C-majeur = E");
    CHECK(fm1_scale_step(64, 0, 0x0AB5u, 2) == 67, "terts boven E in C-majeur = G");

    /* 4. Autotune scale: 233 Hz (A#3 +~) in C-majeur -> geclampt op A3 (220) of B3 (246.9) */
    Fm1CorrectorParams p;
    fm1_corrector_defaults(&p);
    p.retune_ms = 5.0f;
    fm1_corrector_init(&cor, SR);
    voice(in, n, 226.0f); /* A3 + ~46 cents sharp -> A3 */
    for (int i = 0; i < n; i += 128) fm1_corrector_process(&cor, &p, in + i, out + i, 128);
    hz = detect_hz(out + n - 8192, 8192);
    CHECK(fabsf(hz - 220.0f) < 2.5f, "autotune 226 -> 220, kreeg %.2f", hz);
    CHECK(cor.voiced && fabsf(cor.tgt_midi - 57.0f) < 0.01f, "doelnoot A3, kreeg %.2f", cor.tgt_midi);

    /* 5. Absolute doelnoot (toets): 220 Hz -> E4 (64, 329.63 Hz) */
    p.target_midi = 64;
    fm1_corrector_init(&cor, SR);
    voice(in, n, 220.0f);
    for (int i = 0; i < n; i += 128) fm1_corrector_process(&cor, &p, in + i, out + i, 128);
    hz = detect_hz(out + n - 8192, 8192);
    CHECK(fabsf(hz - 329.63f) < 4.0f, "toets E4, kreeg %.2f", hz);

    /* 6. Bypass: ratio -> 1, pitch ongewijzigd, nooit NaN */
    p.enabled = 0;
    fm1_corrector_init(&cor, SR);
    voice(in, n, 226.0f);
    int bad = 0;
    for (int i = 0; i < n; i += 100) {
        int len = (n - i < 100) ? n - i : 100; /* oneven blokgrootte */
        fm1_corrector_process(&cor, &p, in + i, out + i, len);
    }
    for (int i = 0; i < n; ++i) bad += !isfinite(out[i]);
    hz = detect_hz(out + n - 8192, 8192);
    CHECK(bad == 0 && fabsf(hz - 226.0f) < 1.5f, "bypass: hz=%.2f bad=%d", hz, bad);

    /* 7. Flex: kleine afwijking (+10 cent) blijft grotendeels behouden */
    fm1_corrector_defaults(&p);
    p.flex_cents = 40.0f;
    p.retune_ms = 5.0f;
    fm1_corrector_init(&cor, SR);
    voice(in, n, 220.0f * powf(2.0f, 10.0f / 1200.0f));
    for (int i = 0; i < n; i += 128) fm1_corrector_process(&cor, &p, in + i, out + i, 128);
    CHECK(fabsf(cor.corr_semi) < 0.02f, "flex: correctie %.4f st te groot", cor.corr_semi);

    printf(fails ? "FAILED (%d)\n" : "OK: f0, quantizer, corrector, bypass, flex (latency %d smp)\n",
           fails ? fails : fm1_corrector_latency_samples(&cor));
    free(in);
    free(out);
    return fails != 0;
}
