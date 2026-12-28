#ifndef FM1_DEESSER_H
#define FM1_DEESSER_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    float split_lowpass;
    float detector_envelope;
    float reduction_gain;
    float split_coefficient;
    float threshold_linear;
    float amount;
    float detector_attack;
    float detector_release;
    float gain_attack;
    float gain_release;
    uint32_t sample_rate;
    uint8_t enabled;
    uint8_t initialized;
} Fm1DeEsserState;

/*
 * Controls use the canonical 0..127 range:
 * threshold: -48..-12 dBFS; frequency: 2.5..6 kHz;
 * amount: 0..100 percent. The stage only attenuates the detected
 * high band and caps maximum attenuation at approximately 12 dB.
 */
void fm1_deesser_init(Fm1DeEsserState *state);
int fm1_deesser_configure(Fm1DeEsserState *state,
                          uint32_t sample_rate,
                          unsigned threshold,
                          unsigned frequency,
                          unsigned amount,
                          unsigned enabled);
void fm1_deesser_reset(Fm1DeEsserState *state);
float fm1_deesser_process(Fm1DeEsserState *state, float input);

#ifdef __cplusplus
}
#endif

#endif
