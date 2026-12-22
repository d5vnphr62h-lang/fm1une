#include "fm1_firmware_runtime.h"
#include "fm1_dynamics.h"
#include "fm1_eq.h"
#include "fm1_output.h"
#include "fm1_effects.h"

#include <math.h>
#include <stddef.h>
#include <string.h>

static void write_step_outputs(const Fm1FirmwareRuntime *runtime,
                               int16_t *note_out,
                               uint8_t *fx_out,
                               uint16_t *retune_ms_out)
{
    if (runtime == NULL || runtime->running == 0u ||
        runtime->step_index >= runtime->sequence.length) {
        if (note_out != NULL) *note_out = -1;
        if (fx_out != NULL) *fx_out = (uint8_t)FM1_SEQUENCE_FX_NONE;
        if (retune_ms_out != NULL) *retune_ms_out = 0u;
        return;
    }

    const Fm1SequenceStep *step =
        &runtime->sequence.steps[runtime->step_index];
    if (note_out != NULL) *note_out = runtime->active_note;
    if (fx_out != NULL) *fx_out = step->fx_punch;
    if (retune_ms_out != NULL) *retune_ms_out = step->retune_ms;
}

static void set_active_step(Fm1FirmwareRuntime *runtime)
{
    const Fm1SequenceStep *step =
        &runtime->sequence.steps[runtime->step_index];
    runtime->active_note = fm1_sequence_resolve_note(
        runtime->last_note, step->note, step->tie, &runtime->last_note
    );
}

void fm1_fw_runtime_init(Fm1FirmwareRuntime *runtime,
                         const Fm1ScaleContext *scale_context)
{
    if (runtime == NULL) return;
    memset(runtime, 0, sizeof(*runtime));
    if (scale_context != NULL) {
        runtime->scale_context = *scale_context;
    } else {
        runtime->scale_context.root_pc = 0u;
        runtime->scale_context.scale_mask = 0x0AB5u;
        runtime->scale_context.dt_s = 0.005f;
    }
    runtime->active_note = -1;
    runtime->last_note = -1;
    fm1_pitch_guard_init(&runtime->pitch_guard);
}

int fm1_fw_runtime_set_sequence(Fm1FirmwareRuntime *runtime,
                                const Fm1Sequence *sequence)
{
    if (runtime == NULL || sequence == NULL) return 0;

    runtime->sequence = *sequence;
    fm1_sequence_sanitize(&runtime->sequence);
    runtime->step_index = 0u;
    runtime->step_elapsed_samples = 0u;
    runtime->running = 0u;
    runtime->active_note = -1;
    runtime->last_note = -1;
    return 1;
}

int fm1_fw_runtime_start(Fm1FirmwareRuntime *runtime)
{
    if (runtime == NULL || runtime->sequence.length == 0u ||
        runtime->sequence.length > FM1_SEQUENCE_MAX_STEPS) {
        return 0;
    }

    runtime->step_index = 0u;
    runtime->step_elapsed_samples = 0u;
    runtime->running = 1u;
    runtime->last_note = -1;
    set_active_step(runtime);
    return 1;
}

void fm1_fw_runtime_stop(Fm1FirmwareRuntime *runtime)
{
    if (runtime == NULL) return;
    runtime->running = 0u;
    runtime->step_index = 0u;
    runtime->step_elapsed_samples = 0u;
    runtime->active_note = -1;
    runtime->last_note = -1;
}

int fm1_fw_runtime_tick(Fm1FirmwareRuntime *runtime,
                        uint32_t frames,
                        uint32_t sample_rate,
                        int16_t *note_out,
                        uint8_t *fx_out,
                        uint16_t *retune_ms_out)
{
    if (runtime == NULL) return 0;

    int changed = 0;
    if (runtime->running != 0u && sample_rate != 0u) {
        uint64_t remaining = frames;
        while (remaining > 0u && runtime->running != 0u) {
            const uint32_t step_samples =
                fm1_sequence_step_samples(&runtime->sequence, sample_rate,
                                          runtime->step_index);
            if (step_samples == 0u) {
                fm1_fw_runtime_stop(runtime);
                changed = 1;
                break;
            }

            const uint64_t until_boundary =
                (uint64_t)step_samples - runtime->step_elapsed_samples;
            if (remaining < until_boundary) {
                runtime->step_elapsed_samples += remaining;
                remaining = 0u;
                break;
            }

            remaining -= until_boundary;
            runtime->step_elapsed_samples = 0u;
            uint8_t next_index = 0u;
            if (!fm1_sequence_next_index(&runtime->sequence,
                                         runtime->step_index, &next_index)) {
                runtime->running = 0u;
                runtime->active_note = -1;
                changed = 1;
                break;
            }

            runtime->step_index = next_index;
            set_active_step(runtime);
            changed = 1;
        }
    }

    write_step_outputs(runtime, note_out, fx_out, retune_ms_out);
    return changed;
}

int fm1_fw_runtime_eq_configure(Fm1FirmwareRuntime *runtime,
                                  uint32_t sample_rate,
                                  unsigned highpass,
                                  unsigned low_mid,
                                  unsigned presence,
                                  unsigned air)
{
    if (runtime == NULL) return 0;
    if (runtime->eq.initialized == 0u) fm1_eq_init(&runtime->eq);
    return fm1_eq_configure(&runtime->eq, sample_rate,
                            highpass, low_mid, presence, air);
}

float fm1_fw_runtime_eq_process(Fm1FirmwareRuntime *runtime,
                                float input)
{
    if (!isfinite(input)) input = 0.0f;
    if (runtime == NULL) return input;
    const float output = fm1_eq_process(&runtime->eq, input);
    return isfinite(output) ? output : 0.0f;
}

float fm1_fw_runtime_output_gain(float input, unsigned output_level)
{
    return fm1_output_apply_gain(input, output_level);
}

float fm1_fw_runtime_output_ceiling(float input)
{
    return fm1_output_apply_ceiling(input);
}

int fm1_fw_runtime_effects_configure(Fm1FirmwareRuntime *runtime,
                                     uint32_t sample_rate,
                                     float *feedback_buffer,
                                     uint32_t feedback_buffer_samples)
{
    if (runtime == NULL) return 0;
    return fm1_effects_configure(&runtime->effects, sample_rate,
                                 feedback_buffer, feedback_buffer_samples);
}

void fm1_fw_runtime_effects_reset(Fm1FirmwareRuntime *runtime)
{
    if (runtime == NULL) return;
    fm1_effects_reset(&runtime->effects);
}

float fm1_fw_runtime_effects_process(Fm1FirmwareRuntime *runtime,
                                     float input,
                                     unsigned algorithm,
                                     unsigned output_level,
                                     unsigned feedback_enabled,
                                     unsigned bypass)
{
    if (runtime == NULL) return fm1_output_apply_gain(input, output_level);
    return fm1_effects_process(&runtime->effects, input, algorithm,
                               output_level, feedback_enabled, bypass);
}

int fm1_fw_runtime_dynamics_configure(Fm1FirmwareRuntime *runtime,
                                       uint32_t sample_rate,
                                       unsigned input_gain,
                                       unsigned gate_threshold,
                                       unsigned compressor_threshold,
                                       unsigned compressor_ratio,
                                       unsigned compressor_makeup,
                                       unsigned enabled)
{
    if (runtime == NULL) return 0;
    if (runtime->dynamics.initialized == 0u) {
        fm1_dynamics_init(&runtime->dynamics);
    }
    return fm1_dynamics_configure(&runtime->dynamics, sample_rate,
                                  input_gain, gate_threshold,
                                  compressor_threshold, compressor_ratio,
                                  compressor_makeup, enabled);
}

float fm1_fw_runtime_dynamics_process(Fm1FirmwareRuntime *runtime,
                                      float input)
{
    if (!isfinite(input)) input = 0.0f;
    if (runtime == NULL) return input;
    const float output = fm1_dynamics_process(&runtime->dynamics, input);
    return isfinite(output) ? output : 0.0f;
}

int fm1_fw_runtime_detect_pitch(Fm1FirmwareRuntime *runtime,
                                Fm1PitchDetectWorkspace *workspace,
                                const float *samples,
                                uint32_t sample_count,
                                uint32_t sample_rate,
                                Fm1PitchEstimate *estimate)
{
    if (estimate == NULL) return 0;
    estimate->frequency_hz = 0.0f;
    estimate->confidence = 0.0f;
    estimate->rms = 0.0f;
    estimate->voiced = 0u;
    if (runtime == NULL || workspace == NULL || sample_count > 2048u) return 0;
    return fm1_pitch_detect_yin(samples, sample_count, sample_rate,
                                workspace->difference,
                                workspace->cmnd, 1024u, estimate);
}

int fm1_fw_runtime_filter_pitch(Fm1FirmwareRuntime *runtime,
                               float hz,
                               float confidence,
                               float *out_hz)
{
    if (runtime == NULL) {
        if (out_hz != NULL) *out_hz = 0.0f;
        return 0;
    }
    return fm1_pitch_guard_filter(&runtime->pitch_guard, hz,
                                  confidence, out_hz);
}

int fm1_fw_runtime_quantize_midi(const Fm1FirmwareRuntime *runtime,
                                 int midi_note)
{
    if (runtime == NULL) return midi_note;
    return fm1_quantize_midi_note(midi_note, &runtime->scale_context);
}

float fm1_fw_runtime_pitch_shift_sample(Fm1FirmwareRuntime *runtime,
                                           float input,
                                           float ratio,
                                           uint32_t sample_rate)
{
    if (runtime == NULL) return input;
    if (runtime->pitch_shifter.initialized == 0u ||
        runtime->pitch_shifter.sample_rate != sample_rate) {
        if (!fm1_pitch_shifter_init(&runtime->pitch_shifter, sample_rate)) {
            return input;
        }
    }
    return fm1_pitch_shifter_process(&runtime->pitch_shifter, input, ratio);
}

float fm1_fw_runtime_pitch_ratio(Fm1FirmwareRuntime *runtime,
                                 unsigned source_midi_note,
                                 int target_midi_note,
                                 uint8_t retune,
                                 float modulation_cents)
{
    if (runtime == NULL || source_midi_note > 127u) return 1.0f;
    return fm1_pitch_slew_note_ratio(&runtime->pitch_slew,
                                     &runtime->scale_context,
                                     (uint8_t)source_midi_note,
                                     target_midi_note, retune,
                                     modulation_cents);
}
