#include <math.h>
#include <stdio.h>
#include <stdlib.h>

#include "fm1_chain.h"

#define SR 48000
#define PI 3.14159265358979f
#define N (SR * 3)

static Fm1Chain chain;
static float in[N], l[N], r[N];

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

int main(void)
{
    /* Testsignaal: zingende stem 226 Hz (sharp A3) met sibilantieburst en luide uitschieter */
    srand(9);
    for (int i = 0; i < N; ++i) {
        float s = 0;
        for (int h = 1; h <= 6; ++h) s += sinf(2 * PI * 226.0f * (float)(h * i) / SR) / (float)h;
        in[i] = 0.3f * s;
        if (i > SR && i < SR + 4800) in[i] += 0.2f * ((float)rand() / (float)RAND_MAX - 0.5f) * sinf(2 * PI * 7000.0f * (float)i / SR) * 4.0f;
        if (i > 2 * SR && i < 2 * SR + 2000) in[i] *= 8.0f; /* clipping-uitschieter */
    }
    Fm1ChainParams p;
    fm1_chain_defaults(&p);
    p.pitch.retune_ms = 5.0f;
    p.double_mix = 0.4f; p.reverb_mix = 0.2f; p.delay_mix = 0.15f; p.sat_drive = 0.2f; p.sat_mix = 0.3f;
    p.harm_intervals[0] = 2; p.harm_intervals[1] = 4;
    CHECK(fm1_chain_init(&chain, SR) == 0, "init");
    for (int i = 0; i < N; i += 123) { /* onregelmatige blokgrootte */
        const int len = (N - i < 123) ? N - i : 123;
        fm1_chain_process(&chain, &p, in + i, l + i, r + i, len);
    }
    float pk = 0;
    int bad = 0;
    for (int i = 0; i < N; ++i) {
        bad += !isfinite(l[i]) || !isfinite(r[i]);
        if (fabsf(l[i]) > pk) pk = fabsf(l[i]);
        if (fabsf(r[i]) > pk) pk = fabsf(r[i]);
    }
    CHECK(bad == 0, "niet-eindige samples");
    CHECK(pk <= powf(10.0f, -1.0f / 20.0f) + 1e-3f, "plafond geschonden: %.4f", pk);
    CHECK(pk > 0.05f, "keten geeft geen signaal (%.4f)", pk);
    CHECK(chain.pitch.voiced, "stem niet gedetecteerd");

    /* Bypass en NaN-invoer */
    p.bypass = 1;
    in[1000] = NAN;
    fm1_chain_process(&chain, &p, in, l, r, 4096);
    bad = 0;
    for (int i = 0; i < 4096; ++i) bad += !isfinite(l[i]);
    CHECK(bad == 0, "bypass/NaN-invoer");

    printf(fails ? "FAILED (%d)\n" : "OK: volledige keten, latency %d samples (%.1f ms)\n",
           fails ? fails : fm1_chain_latency_samples(&chain), 1000.0f * (float)fm1_chain_latency_samples(&chain) / SR);
    return fails != 0;
}
