#include "fm1_firmware_runtime.h"
#include "fm1_dynamics.h"
#include "fm1_eq.h"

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
    runtime->midi_target_note = -1;
    for (unsigned source = 0u; source < FM1_MIDI_SOURCE_COUNT; ++source) {
        runtime->pending_bypass_note[source] = -1;
    }
    fm1_pitch_guard_init(&runtime->pitch_guard);
    fm1_pitch_profile_defaults(&runtime->pitch_profile);
}

int fm1_fw_runtime_set_pitch_profile(Fm1FirmwareRuntime *runtime, const Fm1PitchProfileConfig *config)
{
    if (runtime == NULL || config == NULL) return 0;
    runtime->pitch_profile = *config;
    return fm1_pitch_profile_validate(&runtime->pitch_profile);
}

int fm1_fw_runtime_resolve_pitch_target(const Fm1FirmwareRuntime *runtime, int detected_midi, int scale_target_midi, int midi_target, int *target_out)
{
    if (runtime == NULL) return 0;
    return fm1_pitch_profile_resolve_target(&runtime->pitch_profile, detected_midi, scale_target_midi, midi_target, target_out);
}


static void remove_held_midi_note(Fm1FirmwareRuntime *runtime, unsigned index)
{
    if (index >= runtime->midi_held_count) return;
    for (unsigned i = index + 1u; i < runtime->midi_held_count; ++i) {
        runtime->midi_held_notes[i - 1u] = runtime->midi_held_notes[i];
        runtime->midi_held_sources[i - 1u] = runtime->midi_held_sources[i];
    }
    runtime->midi_held_count--;
    runtime->midi_target_note = runtime->midi_held_count == 0u
        ? -1 : (int16_t)runtime->midi_held_notes[runtime->midi_held_count - 1u];
}

static void release_midi_source(Fm1FirmwareRuntime *runtime, uint8_t source)
{
    unsigned i = 0u;
    while (i < runtime->midi_held_count) {
        if (source == FM1_MIDI_SOURCE_ALL || runtime->midi_held_sources[i] == source) {
            remove_held_midi_note(runtime, i);
        } else {
            i++;
        }
    }
}

int fm1_fw_runtime_apply_midi_event(Fm1FirmwareRuntime *runtime,
                                    const Fm1MidiEvent *event)
{
    if (runtime == NULL || event == NULL) return 0;
    if (event->type == FM1_MIDI_EVENT_ALL_NOTES_OFF) {
        release_midi_source(runtime, event->source);
        if (event->source == FM1_MIDI_SOURCE_ALL) {
            for (unsigned source = 0u; source < FM1_MIDI_SOURCE_COUNT; ++source) {
                runtime->pending_bypass_note[source] = -1;
            }
        } else if (event->source < FM1_MIDI_SOURCE_COUNT) {
            runtime->pending_bypass_note[event->source] = -1;
        }
        return 1;
    }
    if (event->type == FM1_MIDI_EVENT_NOTE_ON ||
        event->type == FM1_MIDI_EVENT_NOTE_OFF) {
        if (event->source >= FM1_MIDI_SOURCE_COUNT || event->data1 > 127u) return 0;
        if (event->type == FM1_MIDI_EVENT_NOTE_ON) {
            if (runtime->pitch_profile.midi_target == 0u) return 1;
            for (unsigned i = 0u; i < runtime->midi_held_count; ++i) {
                if (runtime->midi_held_sources[i] == event->source &&
                    runtime->midi_held_notes[i] == event->data1) {
                    remove_held_midi_note(runtime, i);
                    break;
                }
            }
            if (runtime->midi_held_count >= 16u) remove_held_midi_note(runtime, 0u);
            const unsigned slot = runtime->midi_held_count++;
            runtime->midi_held_notes[slot] = event->data1;
            runtime->midi_held_sources[slot] = event->source;
            runtime->midi_target_note = (int16_t)event->data1;
            return 1;
        }
        for (unsigned i = 0u; i < runtime->midi_held_count; ++i) {
            if (runtime->midi_held_sources[i] == event->source &&
                runtime->midi_held_notes[i] == event->data1) {
                remove_held_midi_note(runtime, i);
                break;
            }
        }
        return 1;
    }
    if (event->type != FM1_MIDI_EVENT_CONTROL_CHANGE ||
        event->channel != 0u || event->source >= FM1_MIDI_SOURCE_COUNT) return 0;

    Fm1PitchProfileConfig *profile = &runtime->pitch_profile;
    switch (event->data1) {
    case 40u:
        profile->source_range = event->data2 > 3u ? 3u : event->data2;
        break;
    case 41u:
        profile->tracking = event->data2 > 100u ? 100u : event->data2;
        break;
    case 42u:
        profile->detune_cents = ((float)event->data2 * (200.0f / 127.0f)) - 100.0f;
        break;
    case 43u:
        profile->octave_sync = event->data2 >= 64u ? 1u : 0u;
        break;
    case 44u:
        profile->transpose_st = (int8_t)(((int)event->data2 * 24 + 63) / 127 - 12);
        break;
    case 52u:
        profile->bypass_mask = (uint16_t)(((uint32_t)event->data2 * 4095u + 63u) / 127u);
        break;
    case 53u:
        profile->midi_target = event->data2 >= 64u ? 1u : 0u;
        if (profile->midi_target == 0u) {
            release_midi_source(runtime, FM1_MIDI_SOURCE_ALL);
            for (unsigned source = 0u; source < FM1_MIDI_SOURCE_COUNT; ++source) {
                runtime->pending_bypass_note[source] = -1;
            }
        }
        break;
    case 58u:
        profile->mode = event->data2 >= 64u
            ? FM1_PITCH_PROFILE_EDGE : FM1_PITCH_PROFILE_SMOOTH;
        break;
    case 61u:
        runtime->pending_bypass_note[event->source] = (int16_t)event->data2;
        break;
    case 62u:
        if (runtime->pending_bypass_note[event->source] >= 0) {
            (void)fm1_pitch_profile_set_note_bypassed(
                profile, runtime->pending_bypass_note[event->source], event->data2 >= 64u);
            runtime->pending_bypass_note[event->source] = -1;
        }
        break;
    case 120u:
    case 123u:
        release_midi_source(runtime, event->source);
        runtime->pending_bypass_note[event->source] = -1;
        break;
    default:
        return 0;
    }
    (void)fm1_pitch_profile_validate(profile);
    return 1;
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
    float min_hz = 0.0f, max_hz = 0.0f;
    (void)fm1_pitch_profile_range_bounds(runtime->pitch_profile.source_range, &min_hz, &max_hz);
    if (!isfinite(hz) || hz < min_hz || hz > max_hz) {
        /*
         * A candidate outside the selected source range is not evidence of
         * silence. Preserve the voiced/jump history so a brief octave
         * excursion cannot force a fresh pitch acquisition on the next frame.
         * A true unvoiced decision is still handled by fm1_pitch_guard_filter.
         */
        if (out_hz != NULL) *out_hz = 0.0f;
        return 0;
    }
    const float tracking = (float)runtime->pitch_profile.tracking / 100.0f;
    runtime->pitch_guard.enter_confidence = 0.90f - tracking * 0.40f;
    runtime->pitch_guard.exit_confidence = runtime->pitch_guard.enter_confidence - 0.15f;
    return fm1_pitch_guard_filter(&runtime->pitch_guard, hz,
                                  confidence, out_hz);
}

int fm1_fw_runtime_quantize_midi(const Fm1FirmwareRuntime *runtime,
                                 int midi_note)
{
    if (runtime == NULL || midi_note < 0 || midi_note > 127) return midi_note;
    int target = fm1_quantize_midi_note(midi_note, &runtime->scale_context);
    if (!fm1_pitch_profile_resolve_target(&runtime->pitch_profile, midi_note, target, -1, &target)) return midi_note;
    return target;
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
    if (target_midi_note < 0 || target_midi_note > 127) return 1.0f;
    int resolved_target = target_midi_note;
    if (!fm1_pitch_profile_resolve_target(&runtime->pitch_profile,
            (int)source_midi_note, target_midi_note, -1, &resolved_target)) return 1.0f;
    if (resolved_target == (int)source_midi_note &&
        fm1_pitch_profile_is_note_bypassed(&runtime->pitch_profile, (int)source_midi_note)) return 1.0f;
    const float base_ratio = fm1_pitch_slew_note_ratio(&runtime->pitch_slew,
                                     &runtime->scale_context,
                                     (uint8_t)source_midi_note,
                                     resolved_target, retune,
                                     modulation_cents);
    return fm1_pitch_profile_apply_ratio(&runtime->pitch_profile, base_ratio, 0.0f);
}
