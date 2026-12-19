#include "fm1_eq.h"

#include <math.h>
#include <stddef.h>
#include <string.h>
#include <string.h>

#define FM1_EQ_PI 3.14159265358979323846f
#define FM1_EQ_Q_HIGH_PASS 0.70710678f
#define FM1_EQ_Q_LOW_MID 0.85f
#define FM1_EQ_Q_PRESENCE 0.9f
#define FM1_EQ_SHELF_S 0.70710678f

void fm1_eq_init(Fm1EqState *state)
{
    if (state == NULL) return;
    memset(state, 0, sizeof(*state));
}

static float clamp_control(unsigned value)
{
    return (float)(value > 127u ? 127u : value);
}

static float db_to_a(float db)
{
    return powf(10.0f, db / 40.0f);
}

static void set_biquad(Fm1Biquad *band,
                       float b0, float b1, float b2,
                       float a0, float a1, float a2)
{
    if (band == NULL || !isfinite(a0) || fabsf(a0) < 1e-12f) return;
    band->b0 = b0 / a0;
    band->b1 = b1 / a0;
    band->b2 = b2 / a0;
    band->a1 = a1 / a0;
    band->a2 = a2 / a0;
}

static float omega(uint32_t sample_rate, float hz)
{
    const float max_hz = (float)sample_rate * 0.45f;
    const float safe_hz = hz < max_hz ? hz : max_hz;
    return 2.0f * FM1_EQ_PI * safe_hz / (float)sample_rate;
}

static void set_highpass(Fm1Biquad *band, uint32_t sample_rate, float hz)
{
    const float w = omega(sample_rate, hz);
    const float cosine = cosf(w);
    const float alpha = sinf(w) / (2.0f * FM1_EQ_Q_HIGH_PASS);
    const float b0 = (1.0f + cosine) / 2.0f;
    set_biquad(band, b0, -(1.0f + cosine), b0,
               1.0f + alpha, -2.0f * cosine, 1.0f - alpha);
}

static void set_peak(Fm1Biquad *band,
                     uint32_t sample_rate,
                     float hz,
                     float gain_db,
                     float q)
{
    const float w = omega(sample_rate, hz);
    const float cosine = cosf(w);
    const float alpha = sinf(w) / (2.0f * q);
    const float a = db_to_a(gain_db);
    set_biquad(band,
               1.0f + alpha * a, -2.0f * cosine, 1.0f - alpha * a,
               1.0f + alpha / a, -2.0f * cosine, 1.0f - alpha / a);
}

static void set_high_shelf(Fm1Biquad *band,
                           uint32_t sample_rate,
                           float hz,
                           float gain_db)
{
    const float w = omega(sample_rate, hz);
    const float cosine = cosf(w);
    const float a = db_to_a(gain_db);
    const float alpha = sinf(w) / 2.0f *
        sqrtf((a + 1.0f / a) * (1.0f / FM1_EQ_SHELF_S - 1.0f) + 2.0f);
    const float beta = 2.0f * sqrtf(a) * alpha;

    set_biquad(band,
        a * ((a + 1.0f) + (a - 1.0f) * cosine + beta),
        -2.0f * a * ((a - 1.0f) + (a + 1.0f) * cosine),
        a * ((a + 1.0f) + (a - 1.0f) * cosine - beta),
        (a + 1.0f) - (a - 1.0f) * cosine + beta,
        2.0f * ((a - 1.0f) - (a + 1.0f) * cosine),
        (a + 1.0f) - (a - 1.0f) * cosine - beta);
}

int fm1_eq_configure(Fm1EqState *state,
                     uint32_t sample_rate,
                     unsigned highpass,
                     unsigned low_mid,
                     unsigned presence,
                     unsigned air)
{
    if (state == NULL || sample_rate < 8000u || sample_rate > 192000u) {
        return 0;
    }

    const uint8_t first_config = (uint8_t)(state->initialized == 0u);
    const uint8_t sample_rate_changed =
        (uint8_t)(state->sample_rate != sample_rate);

    const float hp_hz = 55.0f + clamp_control(highpass) * (125.0f / 127.0f);
    const float low_mid_db = (clamp_control(low_mid) - 64.0f) * (6.0f / 63.0f);
    const float presence_db = (clamp_control(presence) - 64.0f) * (6.0f / 63.0f);
    const float air_db = clamp_control(air) * (8.0f / 127.0f);

    set_highpass(&state->bands[0], sample_rate, hp_hz);
    set_peak(&state->bands[1], sample_rate, 260.0f,
             low_mid_db, FM1_EQ_Q_LOW_MID);
    set_peak(&state->bands[2], sample_rate, 3600.0f,
             presence_db, FM1_EQ_Q_PRESENCE);
    set_high_shelf(&state->bands[3], sample_rate, 9000.0f, air_db);

    state->sample_rate = sample_rate;
    state->initialized = 1u;
    if (first_config != 0u || sample_rate_changed != 0u) {
        fm1_eq_reset(state);
    }
    return 1;
}

void fm1_eq_reset(Fm1EqState *state)
{
    if (state == NULL) return;
    for (unsigned i = 0u; i < FM1_EQ_BANDS; ++i) {
        state->bands[i].x1 = 0.0f;
        state->bands[i].x2 = 0.0f;
        state->bands[i].y1 = 0.0f;
        state->bands[i].y2 = 0.0f;
    }
}

float fm1_eq_process(Fm1EqState *state, float input)
{
    float output = isfinite(input) ? input : 0.0f;
    if (state == NULL || state->initialized == 0u) return output;

    for (unsigned i = 0u; i < FM1_EQ_BANDS; ++i) {
        Fm1Biquad *band = &state->bands[i];
        const float y = band->b0 * output +
                        band->b1 * band->x1 +
                        band->b2 * band->x2 -
                        band->a1 * band->y1 -
                        band->a2 * band->y2;
        band->x2 = band->x1;
        band->x1 = output;
        band->y2 = band->y1;
        band->y1 = isfinite(y) ? y : 0.0f;
        output = band->y1;
    }
    return isfinite(output) ? output : 0.0f;
}
