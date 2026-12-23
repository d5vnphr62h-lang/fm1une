#ifndef FM1_FIRMWARE_RUNTIME_H
#define FM1_FIRMWARE_RUNTIME_H

#include "fm1_pitch.h"
#include "fm1_sequence.h"
#include "fm1_pitch_shifter.h"
#include "fm1_dynamics.h"
#include "fm1_eq.h"
#include "fm1_deesser.h"
#include "fm1_pitch_detector.h"
#include "fm1_character.h"

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    Fm1Sequence sequence;
    Fm1ScaleContext scale_context;
    Fm1PitchSlew pitch_slew;
    Fm1PitchGuard pitch_guard;
    Fm1PitchShifter pitch_shifter;
    Fm1DynamicsState dynamics;
    Fm1EqState eq;
    Fm1DeEsserState deesser;
    Fm1PitchDetectorState pitch_detector;
    Fm1CharacterState character;
    uint64_t step_elapsed_samples;
    uint8_t step_index;
    uint8_t running;
    int16_t active_note;
    int16_t last_note;
} Fm1FirmwareRuntime;

/* Bounded mono block contract. 256 frames is a portable API ceiling, not a
 * claim about the FM-1 hardware callback quantum. A target adapter must split
 * larger buffers and must provide one runtime per independent audio channel.
 */
#define FM1_FW_RUNTIME_MAX_BLOCK_FRAMES 256u

enum {
    FM1_FW_BLOCK_DYNAMICS = 1u << 0,
    FM1_FW_BLOCK_EQ = 1u << 1,
    FM1_FW_BLOCK_DEESSER = 1u << 2,
    FM1_FW_BLOCK_CHARACTER = 1u << 3,
    FM1_FW_BLOCK_PITCH_SHIFT = 1u << 4,
    FM1_FW_BLOCK_FEED_PITCH_DETECTOR = 1u << 5
};

typedef struct {
    uint32_t sample_rate;
    uint32_t flags;
    float pitch_ratio;
} Fm1FirmwareBlockConfig;

/* Single-owner contract: configure/reset and process calls for one runtime
 * must be serialized by the integrating application. No allocation, locks,
 * logging, or detector estimation occurs in this block function.
 *
 * Mono float32 only. input/output may alias for in-place processing.
 * Returns 1 on success, 0 on invalid pointers, frame count, configuration,
 * or stage/sample-rate mismatch. On failure output is left untouched.
 */
int fm1_fw_runtime_process_block(Fm1FirmwareRuntime *runtime,
                                 const float *input,
                                 float *output,
                                 uint32_t frames,
                                 const Fm1FirmwareBlockConfig *config,
                                 int16_t *note_out,
                                 uint8_t *fx_out,
                                 uint16_t *retune_ms_out);

/* Pure C adapter; no FM-1 SDK or hardware headers are required. */
void fm1_fw_runtime_init(Fm1FirmwareRuntime *runtime,
                         const Fm1ScaleContext *scale_context);
int fm1_fw_runtime_set_sequence(Fm1FirmwareRuntime *runtime,
                                const Fm1Sequence *sequence);
int fm1_fw_runtime_start(Fm1FirmwareRuntime *runtime);
void fm1_fw_runtime_stop(Fm1FirmwareRuntime *runtime);

/* Returns 1 when a step boundary or stop transition occurred. */
int fm1_fw_runtime_tick(Fm1FirmwareRuntime *runtime,
                        uint32_t frames,
                        uint32_t sample_rate,
                        int16_t *note_out,
                        uint8_t *fx_out,
                        uint16_t *retune_ms_out);

int fm1_fw_runtime_character_configure(Fm1FirmwareRuntime *runtime, uint32_t sample_rate, unsigned mode);
void fm1_fw_runtime_character_reset(Fm1FirmwareRuntime *runtime);
float fm1_fw_runtime_character_process(Fm1FirmwareRuntime *runtime, float input);

int fm1_fw_runtime_pitch_detector_configure(Fm1FirmwareRuntime *runtime, uint32_t sample_rate);
void fm1_fw_runtime_pitch_detector_reset(Fm1FirmwareRuntime *runtime);
void fm1_fw_runtime_pitch_detector_push(Fm1FirmwareRuntime *runtime, float sample);
int fm1_fw_runtime_pitch_detector_estimate(Fm1FirmwareRuntime *runtime, float *frequency_hz, float *confidence);

int fm1_fw_runtime_deesser_configure(Fm1FirmwareRuntime *runtime, uint32_t sample_rate, unsigned threshold, unsigned frequency, unsigned amount, unsigned enabled);
float fm1_fw_runtime_deesser_process(Fm1FirmwareRuntime *runtime, float input);

int fm1_fw_runtime_eq_configure(Fm1FirmwareRuntime *runtime,
                                  uint32_t sample_rate,
                                  unsigned highpass,
                                  unsigned low_mid,
                                  unsigned presence,
                                  unsigned air);
float fm1_fw_runtime_eq_process(Fm1FirmwareRuntime *runtime,
                                float input);

int fm1_fw_runtime_dynamics_configure(Fm1FirmwareRuntime *runtime,
                                       uint32_t sample_rate,
                                       unsigned input_gain,
                                       unsigned gate_threshold,
                                       unsigned compressor_threshold,
                                       unsigned compressor_ratio,
                                       unsigned compressor_makeup,
                                       unsigned enabled);
float fm1_fw_runtime_dynamics_process(Fm1FirmwareRuntime *runtime,
                                      float input);

int fm1_fw_runtime_filter_pitch(Fm1FirmwareRuntime *runtime,
                               float hz,
                               float confidence,
                               float *out_hz);

int fm1_fw_runtime_quantize_midi(const Fm1FirmwareRuntime *runtime,
                                 int midi_note);

/* Configure/reset outside the real-time audio callback. */
int fm1_fw_runtime_pitch_shifter_configure(Fm1FirmwareRuntime *runtime,
                                           uint32_t sample_rate);
/* Process-only: passes input through unless the shifter is configured for sample_rate. */
float fm1_fw_runtime_pitch_shift_sample(Fm1FirmwareRuntime *runtime,
                                        float input,
                                        float ratio,
                                        uint32_t sample_rate);

float fm1_fw_runtime_pitch_ratio(Fm1FirmwareRuntime *runtime,
                                 unsigned source_midi_note,
                                 int target_midi_note,
                                 uint8_t retune,
                                 float modulation_cents);

#ifdef __cplusplus
}
#endif

#endif
