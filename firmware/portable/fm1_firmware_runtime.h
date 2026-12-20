#ifndef FM1_FIRMWARE_RUNTIME_H
#define FM1_FIRMWARE_RUNTIME_H

#include "fm1_pitch.h"
#include "fm1_sequence.h"
#include "fm1_pitch_shifter.h"
#include "fm1_dynamics.h"
#include "fm1_eq.h"
#include "fm1_pitch_profile.h"
#include "fm1_midi_router.h"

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
    Fm1PitchProfileConfig pitch_profile;
    uint64_t step_elapsed_samples;
    uint8_t step_index;
    uint8_t running;
    int16_t active_note;
    int16_t last_note;
    int16_t midi_target_note;
    int16_t pending_bypass_note[FM1_MIDI_SOURCE_COUNT];
    uint8_t midi_held_notes[16];
    uint8_t midi_held_sources[16];
    uint8_t midi_held_count;
} Fm1FirmwareRuntime;

/* Pure C adapter; no FM-1 SDK or hardware headers are required. */
void fm1_fw_runtime_init(Fm1FirmwareRuntime *runtime,
                         const Fm1ScaleContext *scale_context);
int fm1_fw_runtime_set_sequence(Fm1FirmwareRuntime *runtime,
                                const Fm1Sequence *sequence);
int fm1_fw_runtime_start(Fm1FirmwareRuntime *runtime);
void fm1_fw_runtime_stop(Fm1FirmwareRuntime *runtime);
int fm1_fw_runtime_set_pitch_profile(Fm1FirmwareRuntime *runtime, const Fm1PitchProfileConfig *config);
int fm1_fw_runtime_resolve_pitch_target(const Fm1FirmwareRuntime *runtime, int detected_midi, int scale_target_midi, int midi_target, int *target_out);
/* Apply a normalized router event to firmware MIDI targets and pitch controls. */
int fm1_fw_runtime_apply_midi_event(Fm1FirmwareRuntime *runtime, const Fm1MidiEvent *event);

/* Returns 1 when a step boundary or stop transition occurred. */
int fm1_fw_runtime_tick(Fm1FirmwareRuntime *runtime,
                        uint32_t frames,
                        uint32_t sample_rate,
                        int16_t *note_out,
                        uint8_t *fx_out,
                        uint16_t *retune_ms_out);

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
