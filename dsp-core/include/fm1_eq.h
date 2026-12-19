#ifndef FM1_EQ_H
#define FM1_EQ_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define FM1_EQ_BANDS 4u

typedef struct {
    float b0, b1, b2;
    float a1, a2;
    float x1, x2, y1, y2;
} Fm1Biquad;

typedef struct {
    Fm1Biquad bands[FM1_EQ_BANDS];
    uint32_t sample_rate;
    uint8_t initialized;
} Fm1EqState;

/*
 * Four-band EQ control mapping:
 * high-pass: 55–180 Hz; low-mid peaking: -6..+6 dB at 260 Hz (Q .85);
 * presence peaking: -6..+6 dB at 3.6 kHz (Q .9);
 * high shelf: 0..+8 dB at 9 kHz.
 */
void fm1_eq_init(Fm1EqState *state);
int fm1_eq_configure(Fm1EqState *state,
                     uint32_t sample_rate,
                     unsigned highpass,
                     unsigned low_mid,
                     unsigned presence,
                     unsigned air);
void fm1_eq_reset(Fm1EqState *state);
float fm1_eq_process(Fm1EqState *state, float input);

#ifdef __cplusplus
}
#endif

#endif
