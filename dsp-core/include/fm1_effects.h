#ifndef FM1_EFFECTS_H
#define FM1_EFFECTS_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define FM1_EFFECTS_DELAY_SECONDS 0.28f
#define FM1_EFFECTS_MIN_SAMPLE_RATE 8000u
#define FM1_EFFECTS_MAX_SAMPLE_RATE 192000u

typedef struct {
    float *feedback_buffer;
    uint32_t feedback_buffer_samples;
    uint32_t feedback_index;
    uint32_t sample_rate;
    float robot_phase;
    float telephone_high;
    float telephone_low;
    float telephone_input;
    float telephone_hp_coefficient;
    float telephone_lp_coefficient;
    uint8_t initialized;
} Fm1EffectsState;

/*
 * Configure with caller-owned delay memory. Required capacity is
 * floor(sample_rate * 0.28) floats. Keep the buffer in static/BSS or an
 * audio arena, not on a realtime callback stack.
 *
 * algorithm: 0=none, 1=robot (42 Hz ring modulation), 2=telephone
 * feedback_enabled: 0/1; output_level uses the canonical 0..127 control.
 * bypass: 1 disables character, feedback and saturation but retains output trim.
 */
uint32_t fm1_effects_required_delay_samples(uint32_t sample_rate);
int fm1_effects_configure(Fm1EffectsState *state,
                         uint32_t sample_rate,
                         float *feedback_buffer,
                         uint32_t feedback_buffer_samples);
void fm1_effects_reset(Fm1EffectsState *state);
float fm1_effects_process(Fm1EffectsState *state,
                          float input,
                          unsigned algorithm,
                          unsigned output_level,
                          unsigned feedback_enabled,
                          unsigned bypass);

#ifdef __cplusplus
}
#endif

#endif
