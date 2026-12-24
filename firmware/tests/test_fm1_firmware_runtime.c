#include "fm1_firmware_runtime.h"

#include <assert.h>
#include <math.h>
#include <stdint.h>
#include <string.h>

int main(void)
{
    const Fm1ScaleContext c_major = {
        .root_pc = 0u,
        .scale_mask = 0x0AB5u,
        .dt_s = 0.005f
    };
    Fm1FirmwareRuntime runtime;
    fm1_fw_runtime_init(&runtime, &c_major);
    assert(fm1_fw_runtime_quantize_midi(&runtime, 61) == 60);

    Fm1Sequence sequence;
    memset(&sequence, 0, sizeof(sequence));
    sequence.bpm = 120.0f;
    sequence.swing = 0.0f;
    sequence.length = 2u;
    sequence.loop = 0u;
    sequence.steps[0].note = 60;
    sequence.steps[0].fx_punch = FM1_SEQUENCE_FX_NONE;
    sequence.steps[0].retune_ms = 10u;
    sequence.steps[1].note = 64;
    sequence.steps[1].fx_punch = FM1_SEQUENCE_FX_DELAY_THROW;
    sequence.steps[1].retune_ms = 25u;

    assert(fm1_fw_runtime_set_sequence(&runtime, &sequence) == 1);
    assert(fm1_fw_runtime_start(&runtime) == 1);

    int16_t note = -99;
    uint8_t fx = 255u;
    uint16_t retune = 999u;
    assert(fm1_fw_runtime_tick(&runtime, 5999u, 48000u,
                               &note, &fx, &retune) == 0);
    assert(note == 60);
    assert(fx == FM1_SEQUENCE_FX_NONE);
    assert(retune == 10u);

    assert(fm1_fw_runtime_tick(&runtime, 1u, 48000u,
                               &note, &fx, &retune) == 1);
    assert(note == 64);
    assert(fx == FM1_SEQUENCE_FX_DELAY_THROW);
    assert(retune == 25u);

    assert(fm1_fw_runtime_tick(&runtime, 6000u, 48000u,
                               &note, &fx, &retune) == 1);
    assert(note == -1);
    assert(fm1_fw_runtime_tick(&runtime, 6000u, 48000u,
                               &note, &fx, &retune) == 0);

    sequence.loop = 1u;
    assert(fm1_fw_runtime_set_sequence(&runtime, &sequence) == 1);
    assert(fm1_fw_runtime_start(&runtime) == 1);
    assert(fm1_fw_runtime_tick(&runtime, 12000u, 48000u,
                               &note, &fx, &retune) == 1);
    assert(note == 60);
    assert(runtime.step_index == 0u);

    fm1_fw_runtime_stop(&runtime);
    assert(fm1_fw_runtime_tick(&runtime, 128u, 48000u,
                               &note, &fx, &retune) == 0);
    assert(note == -1);

    sequence.loop = 0u;
    sequence.steps[0].note = 60;
    sequence.steps[0].tie = 0u;
    sequence.steps[1].note = 67;
    sequence.steps[1].tie = 1u;
    assert(fm1_fw_runtime_set_sequence(&runtime, &sequence) == 1);
    assert(fm1_fw_runtime_start(&runtime) == 1);
    assert(fm1_fw_runtime_tick(&runtime, 6000u, 48000u,
                               &note, &fx, &retune) == 1);
    assert(note == 60); /* tie holds the preceding note, not step.note */

    fm1_fw_runtime_init(&runtime, &c_major);
    float guarded_hz = 0.0f;
    assert(fm1_fw_runtime_filter_pitch(&runtime, 220.0f, 0.60f, &guarded_hz) == 0);
    assert(guarded_hz == 0.0f);
    assert(fm1_fw_runtime_filter_pitch(&runtime, 220.0f, 0.80f, &guarded_hz) == 1);
    assert(fabsf(guarded_hz - 220.0f) < 0.001f);
    assert(fm1_fw_runtime_filter_pitch(&runtime, 440.0f, 0.95f, &guarded_hz) == 1);
    assert(fabsf(guarded_hz - 220.0f) < 0.001f);

    assert(fm1_fw_runtime_pitch_shift_sample(&runtime, 0.25f, 1.0f, 48000u) == 0.25f);
    float shifted_sample = 0.0f;
    for (unsigned i = 0u; i < 12000u; ++i) {
        const float input = sinf(2.0f * 3.14159265358979323846f *
                                 440.0f * (float)i / 48000.0f);
        shifted_sample = fm1_fw_runtime_pitch_shift_sample(
            &runtime, input, 2.0f, 48000u
        );
    }
    assert(isfinite(shifted_sample));
    assert(fm1_fw_runtime_pitch_shift_sample(&runtime, 0.25f, 2.0f, 96000u) == 0.25f);

    assert(fm1_fw_runtime_dynamics_configure(&runtime, 48000u,
                                                127u, 24u, 127u,
                                                0u, 0u, 0u) == 1);
    assert(fabsf(fm1_fw_runtime_dynamics_process(&runtime, 0.5f) - 0.5f) < 1e-6f);
    assert(fm1_fw_runtime_dynamics_configure(&runtime, 48000u,
                                                127u, 0u, 127u,
                                                0u, 0u, 1u) == 1);
    assert(isfinite(fm1_fw_runtime_dynamics_process(&runtime, 0.25f)));

    assert(fm1_fw_runtime_eq_configure(&runtime, 48000u,
                                          90u, 100u, 80u, 100u) == 1);
    assert(isfinite(fm1_fw_runtime_eq_process(&runtime, 0.25f)));
    assert(isfinite(fm1_fw_runtime_eq_process(&runtime, NAN)));

    float ratio = 1.0f;
    for (unsigned i = 0u; i < 300u; ++i) {
        ratio = fm1_fw_runtime_pitch_ratio(&runtime, 69u, 72, 0u, 0.0f);
    }
    assert(fabsf(ratio - exp2f(3.0f / 12.0f)) < 0.001f);
    assert(fm1_fw_runtime_pitch_ratio(&runtime, 69u, -1, 0u, 0.0f) == 1.0f);


    Fm1PitchProfileConfig profile;
    fm1_fw_runtime_init(&runtime, &c_major);
    fm1_pitch_profile_defaults(&profile);
    profile.tracking = 100u;
    profile.source_range = FM1_SOURCE_LOW_VOICE;
    assert(fm1_fw_runtime_set_pitch_profile(&runtime, &profile) == 1);
    assert(fm1_fw_runtime_filter_pitch(&runtime, 80.0f, 0.60f, &guarded_hz) == 1);
    assert(fabsf(guarded_hz - 80.0f) < 0.001f);
    assert(fm1_fw_runtime_filter_pitch(&runtime, 500.0f, 0.95f, &guarded_hz) == 0);
    /* Out-of-range candidates must not erase the previous voiced pitch.
       A genuine octave transition is accepted only after three confirmations. */
    assert(fm1_fw_runtime_filter_pitch(&runtime, 160.0f, 0.95f, &guarded_hz) == 1);
    assert(fabsf(guarded_hz - 80.0f) < 0.001f);
    assert(fm1_fw_runtime_filter_pitch(&runtime, 160.0f, 0.95f, &guarded_hz) == 1);
    assert(fabsf(guarded_hz - 80.0f) < 0.001f);
    assert(fm1_fw_runtime_filter_pitch(&runtime, 160.0f, 0.95f, &guarded_hz) == 1);
    assert(fabsf(guarded_hz - 160.0f) < 0.001f);

    fm1_fw_runtime_init(&runtime, &c_major);
    fm1_pitch_profile_defaults(&profile);
    profile.transpose_st = 2;
    profile.detune_cents = 25.0f;
    assert(fm1_fw_runtime_set_pitch_profile(&runtime, &profile) == 1);
    for (unsigned i = 0u; i < 300u; ++i) ratio = fm1_fw_runtime_pitch_ratio(&runtime, 69u, 72, 0u, 0.0f);
    assert(fabsf(ratio - exp2f(5.0f * 100.0f / 1200.0f) * exp2f(25.0f / 1200.0f)) < 0.001f);

    profile.mode = FM1_PITCH_PROFILE_EDGE;
    assert(fm1_fw_runtime_set_pitch_profile(&runtime, &profile) == 1);
    fm1_fw_runtime_init(&runtime, &c_major);
    assert(fm1_fw_runtime_set_pitch_profile(&runtime, &profile) == 1);
    for (unsigned i = 0u; i < 300u; ++i) ratio = fm1_fw_runtime_pitch_ratio(&runtime, 69u, 72, 0u, 0.0f);
    assert(fabsf(ratio - exp2f(3.0f * 100.0f / 1200.0f) * exp2f(25.0f / 1200.0f)) < 0.001f);

    profile.octave_sync = 0u;
    assert(fm1_pitch_profile_set_note_bypassed(&profile, 69, 1));
    assert(fm1_fw_runtime_set_pitch_profile(&runtime, &profile) == 1);
    assert(fm1_fw_runtime_pitch_ratio(&runtime, 69u, 72, 0u, 0.0f) == 1.0f);


    Fm1MidiEvent midi = {0u, FM1_MIDI_SOURCE_USB, FM1_MIDI_EVENT_NOTE_ON, 0u, 60u, 100u};
    fm1_fw_runtime_init(&runtime, &c_major);
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_target_note == 60);
    midi.source = FM1_MIDI_SOURCE_LOCAL;
    midi.data1 = 64u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_target_note == 64);
    midi.type = FM1_MIDI_EVENT_NOTE_OFF;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_target_note == 60);
    midi.source = FM1_MIDI_SOURCE_USB;
    midi.data1 = 60u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_target_note == -1);

    midi.type = FM1_MIDI_EVENT_CONTROL_CHANGE;
    midi.data1 = 41u;
    midi.data2 = 100u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.pitch_profile.tracking == 100u);
    midi.data1 = 42u;
    midi.data2 = 127u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(fabsf(runtime.pitch_profile.detune_cents - 100.0f) < 0.001f);
    midi.data1 = 44u;
    midi.data2 = 127u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.pitch_profile.transpose_st == 12);
    midi.data1 = 58u;
    midi.data2 = 127u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.pitch_profile.mode == FM1_PITCH_PROFILE_EDGE);
    midi.data1 = 61u;
    midi.data2 = 69u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.data1 = 62u;
    midi.data2 = 127u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(fm1_pitch_profile_is_note_bypassed(&runtime.pitch_profile, 69));

    /* Paired CC 61/62 note-bypass updates must retain source ownership. */
    midi.source = FM1_MIDI_SOURCE_USB;
    midi.data1 = 61u;
    midi.data2 = 69u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.source = FM1_MIDI_SOURCE_BLE;
    midi.data2 = 72u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.source = FM1_MIDI_SOURCE_USB;
    midi.data1 = 62u;
    midi.data2 = 127u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(fm1_pitch_profile_is_note_bypassed(&runtime.pitch_profile, 69));
    assert(!fm1_pitch_profile_is_note_bypassed(&runtime.pitch_profile, 72));
    midi.source = FM1_MIDI_SOURCE_BLE;
    midi.data2 = 0u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(!fm1_pitch_profile_is_note_bypassed(&runtime.pitch_profile, 72));

    /* A source panic invalidates an incomplete CC 61/62 pair. */
    midi.source = FM1_MIDI_SOURCE_USB;
    midi.data1 = 61u;
    midi.data2 = 74u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.data1 = 120u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.data1 = 62u;
    midi.data2 = 127u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(!fm1_pitch_profile_is_note_bypassed(&runtime.pitch_profile, 74));

    /* ALL_NOTES_OFF from one source also invalidates that source's pending pair. */
    midi.data1 = 61u;
    midi.data2 = 75u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.type = FM1_MIDI_EVENT_ALL_NOTES_OFF;
    midi.source = FM1_MIDI_SOURCE_USB;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.type = FM1_MIDI_EVENT_CONTROL_CHANGE;
    midi.data1 = 62u;
    midi.data2 = 127u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(!fm1_pitch_profile_is_note_bypassed(&runtime.pitch_profile, 75));

    /* Invalid source IDs must be rejected before indexing source-owned state. */
    midi.source = FM1_MIDI_SOURCE_COUNT;
    midi.data1 = 61u;
    midi.data2 = 76u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 0);
    midi.data1 = 62u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 0);

    midi.type = FM1_MIDI_EVENT_ALL_NOTES_OFF;
    midi.source = FM1_MIDI_SOURCE_ALL;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_target_note == -1);
    return 0;
}
