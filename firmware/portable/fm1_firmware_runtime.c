#include "fm1_firmware_runtime.h"
#include "fm1_dynamics.h"
#include "fm1_eq.h"
#include "fm1_deesser.h"
#include "fm1_pitch_detector.h"
#include "fm1_character.h"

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

int fm1_fw_runtime_character_configure(Fm1FirmwareRuntime *runtime,
                                               uint32_t sample_rate,
                                               unsigned mode)
{
    if (runtime == NULL) return 0;
    return fm1_character_configure(&runtime->character, sample_rate, mode);
}

void fm1_fw_runtime_character_reset(Fm1FirmwareRuntime *runtime)
{
    if (runtime == NULL) return;
    fm1_character_reset(&runtime->character);
}

float fm1_fw_runtime_character_process(Fm1FirmwareRuntime *runtime, float input)
{
    if (runtime == NULL) return isfinite(input) ? input : 0.0f;
    return fm1_character_process(&runtime->character, input);
}

int fm1_fw_runtime_pitch_detector_configure(Fm1FirmwareRuntime *runtime,
                                                       uint32_t sample_rate)
{
    if (runtime == NULL) return 0;
    return fm1_pitch_detector_init(&runtime->pitch_detector, sample_rate);
}

void fm1_fw_runtime_pitch_detector_reset(Fm1FirmwareRuntime *runtime)
{
    if (runtime == NULL) return;
    fm1_pitch_detector_reset(&runtime->pitch_detector);
}

void fm1_fw_runtime_pitch_detector_push(Fm1FirmwareRuntime *runtime, float sample)
{
    if (runtime == NULL) return;
    fm1_pitch_detector_push(&runtime->pitch_detector, sample);
}

int fm1_fw_runtime_pitch_detector_estimate(Fm1FirmwareRuntime *runtime,
                                           float *frequency_hz,
                                           float *confidence)
{
    if (runtime == NULL) {
        if (frequency_hz != NULL) *frequency_hz = 0.0f;
        if (confidence != NULL) *confidence = 0.0f;
        return 0;
    }
    return fm1_pitch_detector_estimate(&runtime->pitch_detector,
                                       frequency_hz, confidence);
}

int fm1_fw_runtime_deesser_configure(Fm1FirmwareRuntime *runtime,
                                               uint32_t sample_rate,
                                               unsigned threshold,
                                               unsigned frequency,
                                               unsigned amount,
                                               unsigned enabled)
{
    if (runtime == NULL) return 0;
    if (runtime->deesser.initialized == 0u) {
        fm1_deesser_init(&runtime->deesser);
    }
    return fm1_deesser_configure(&runtime->deesser, sample_rate,
                                 threshold, frequency, amount, enabled);
}

float fm1_fw_runtime_deesser_process(Fm1FirmwareRuntime *runtime, float input)
{
    if (runtime == NULL) return isfinite(input) ? input : 0.0f;
    return fm1_deesser_process(&runtime->deesser, input);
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
    if (runtime == NULL) return isfinite(input) ? input : 0.0f;
    return fm1_eq_process(&runtime->eq, input);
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
    if (runtime == NULL) return isfinite(input) ? input : 0.0f;
    return fm1_dynamics_process(&runtime->dynamics, input);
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

int fm1_fw_runtime_pitch_shifter_configure(Fm1FirmwareRuntime *runtime,
                                           uint32_t sample_rate)
{
    if (runtime == NULL) return 0;
    /* Call only during setup/control reconfiguration, never in the audio callback. */
    return fm1_pitch_shifter_init(&runtime->pitch_shifter, sample_rate);
}

float fm1_fw_runtime_pitch_shift_sample(Fm1FirmwareRuntime *runtime,
                                        float input,
                                        float ratio,
                                        uint32_t sample_rate)
{
    if (runtime == NULL) return isfinite(input) ? input : 0.0f;
    /* Processing is deliberately side-effect-free with respect to setup:
       no lazy init, memset, or sample-rate reconfiguration is allowed here. */
    if (runtime->pitch_shifter.initialized == 0u ||
        runtime->pitch_shifter.sample_rate != sample_rate) {
        return isfinite(input) ? input : 0.0f;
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

int fm1_fw_runtime_process_block(Fm1FirmwareRuntime *runtime,
                                 const float *input,
                                 float *output,
                                 uint32_t frames,
                                 const Fm1FirmwareBlockConfig *config,
                                 int16_t *note_out,
                                 uint8_t *fx_out,
                                 uint16_t *retune_ms_out)
{
    if (runtime == NULL || config == NULL ||
        config->sample_rate < 8000u || config->sample_rate > 192000u ||
        frames > FM1_FW_RUNTIME_MAX_BLOCK_FRAMES ||
        (frames > 0u && (input == NULL || output == NULL)) ||
        !isfinite(config->pitch_ratio)) {
        return 0;
    }

    const uint32_t flags = config->flags;
    const uint32_t known_flags =
        FM1_FW_BLOCK_DYNAMICS | FM1_FW_BLOCK_EQ | FM1_FW_BLOCK_DEESSER |
        FM1_FW_BLOCK_CHARACTER | FM1_FW_BLOCK_PITCH_SHIFT |
        FM1_FW_BLOCK_FEED_PITCH_DETECTOR;
    if ((flags & ~known_flags) != 0u ||
        ((flags & FM1_FW_BLOCK_DYNAMICS) != 0u &&
         (runtime->dynamics.initialized == 0u ||
          runtime->dynamics.sample_rate != config->sample_rate)) ||
        ((flags & FM1_FW_BLOCK_EQ) != 0u &&
         (runtime->eq.initialized == 0u ||
          runtime->eq.sample_rate != config->sample_rate)) ||
        ((flags & FM1_FW_BLOCK_DEESSER) != 0u &&
         (runtime->deesser.initialized == 0u ||
          runtime->deesser.sample_rate != config->sample_rate)) ||
        ((flags & FM1_FW_BLOCK_CHARACTER) != 0u &&
         (runtime->character.initialized == 0u ||
          runtime->character.sample_rate != config->sample_rate)) ||
        ((flags & FM1_FW_BLOCK_PITCH_SHIFT) != 0u &&
         (runtime->pitch_shifter.initialized == 0u ||
          runtime->pitch_shifter.sample_rate != config->sample_rate)) ||
        ((flags & FM1_FW_BLOCK_FEED_PITCH_DETECTOR) != 0u &&
         (runtime->pitch_detector.initialized == 0u ||
          runtime->pitch_detector.sample_rate != config->sample_rate))) {
        return 0;
    }

    for (uint32_t i = 0u; i < frames; ++i) {
        const float dry = isfinite(input[i]) ? input[i] : 0.0f;
        if ((flags & FM1_FW_BLOCK_FEED_PITCH_DETECTOR) != 0u) {
            fm1_pitch_detector_push(&runtime->pitch_detector, dry);
        }

        float sample = dry;
        if ((flags & FM1_FW_BLOCK_DYNAMICS) != 0u) {
            sample = fm1_dynamics_process(&runtime->dynamics, sample);
        }
        if ((flags & FM1_FW_BLOCK_EQ) != 0u) {
            sample = fm1_eq_process(&runtime->eq, sample);
        }
        if ((flags & FM1_FW_BLOCK_DEESSER) != 0u) {
            sample = fm1_deesser_process(&runtime->deesser, sample);
        }
        if ((flags & FM1_FW_BLOCK_CHARACTER) != 0u) {
            sample = fm1_character_process(&runtime->character, sample);
        }
        if ((flags & FM1_FW_BLOCK_PITCH_SHIFT) != 0u) {
            sample = fm1_pitch_shifter_process(&runtime->pitch_shifter,
                                               sample, config->pitch_ratio);
        }
        output[i] = isfinite(sample) ? sample : 0.0f;
    }

    if (frames > 0u) {
        (void)fm1_fw_runtime_tick(runtime, frames, config->sample_rate,
                                  note_out, fx_out, retune_ms_out);
    } else {
        write_step_outputs(runtime, note_out, fx_out, retune_ms_out);
    }
    return 1;
}
