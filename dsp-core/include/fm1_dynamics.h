#ifndef FM1_DYNAMICS_H
#define FM1_DYNAMICS_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    float hp_previous_input;
    float hp_previous_output;
    float gate_envelope;
    float gate_gain;
    float compressor_envelope;
    float compressor_gain;

    float input_gain;
    float highpass_coefficient;
    float gate_threshold;
    float gate_detector_attack;
    float gate_detector_release;
    float gate_open_coefficient;
    float gate_close_coefficient;
    float compressor_threshold;
    float compressor_ratio;
    float compressor_attack;
    float compressor_release;
    float compressor_detector_attack;
    float compressor_detector_release;
    float makeup_gain;

    uint32_t sample_rate;
    uint8_t enabled;
    uint8_t initialized;
} Fm1DynamicsState;

/*
 * Configure from the canonical FM1UNE 0..127 control ranges.
 * input_gain: linear trim; gate threshold: -60..-18 dB;
 * compressor threshold: -36..-6 dB; ratio: 1:1..8:1;
 * makeup: 0..+12 dB. High-pass is fixed at 70 Hz.
 */
void fm1_dynamics_init(Fm1DynamicsState *state);
int fm1_dynamics_configure(Fm1DynamicsState *state,
                           uint32_t sample_rate,
                           unsigned input_gain,
                           unsigned gate_threshold,
                           unsigned compressor_threshold,
                           unsigned compressor_ratio,
                           unsigned compressor_makeup,
                           unsigned enabled);
void fm1_dynamics_reset(Fm1DynamicsState *state);
float fm1_dynamics_process(Fm1DynamicsState *state, float input);

#ifdef __cplusplus
}
#endif

#endif
