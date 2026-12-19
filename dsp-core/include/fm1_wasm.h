#ifndef FM1_WASM_H
#define FM1_WASM_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

int fm1_wasm_character_configure(unsigned sample_rate, unsigned mode);
void fm1_wasm_character_reset(void);
float fm1_wasm_character_process(float input);

int fm1_wasm_deesser_configure(unsigned sample_rate, unsigned threshold, unsigned frequency, unsigned amount, unsigned enabled);
void fm1_wasm_deesser_reset(void);
float fm1_wasm_deesser_process(float input);


int fm1_wasm_pitch_detector_init(unsigned sample_rate);
void fm1_wasm_pitch_detector_reset(void);
void fm1_wasm_pitch_detector_push(float sample);
float fm1_wasm_pitch_detector_estimate(void);
float fm1_wasm_pitch_detector_confidence(void);


/* Stable scalar-only ABI shared by browser WebAssembly and native adapters. */
int fm1_wasm_dynamics_configure(unsigned sample_rate,
                                    unsigned input_gain,
                                    unsigned gate_threshold,
                                    unsigned compressor_threshold,
                                    unsigned compressor_ratio,
                                    unsigned compressor_makeup,
                                    unsigned enabled);
void fm1_wasm_dynamics_reset(void);
float fm1_wasm_dynamics_process(float input);

int fm1_wasm_eq_configure(unsigned sample_rate,
                              unsigned highpass,
                              unsigned low_mid,
                              unsigned presence,
                              unsigned air);
void fm1_wasm_eq_reset(void);
float fm1_wasm_eq_process(float input);

int fm1_wasm_quantize_midi(int midi_note, unsigned root_pc, unsigned scale_mask);

int fm1_wasm_pitch_shifter_init(unsigned sample_rate);
void fm1_wasm_pitch_shifter_reset(void);
float fm1_wasm_pitch_shifter_process(float input, float ratio);

void fm1_wasm_pitch_guard_reset(void);
float fm1_wasm_pitch_guard_update(float hz, float confidence);

void fm1_wasm_pitch_ratio_reset(void);
float fm1_wasm_pitch_ratio_update(unsigned source_midi_note,
                                  int target_midi_note,
                                  unsigned retune,
                                  float dt_s,
                                  float modulation_cents);

int fm1_wasm_sequence_resolve_note(int last_note, int step_note, unsigned tie);

uint32_t fm1_wasm_sequence_step_samples(float bpm,
                                        float swing,
                                        unsigned length,
                                        unsigned step_index,
                                        uint32_t sample_rate);

/* Returns the next step index, or -1 for invalid input / sequence end. */
int fm1_wasm_sequence_next_index(unsigned length,
                                 unsigned loop,
                                 unsigned current_index);

#ifdef __cplusplus
}
#endif

#endif
