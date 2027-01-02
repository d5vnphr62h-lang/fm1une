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
    static Fm1PitchDetectWorkspace pitch_workspace;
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

    float detector_frame[2048];
    for (unsigned i = 0u; i < 2048u; ++i) {
        detector_frame[i] = 0.5f * sinf(2.0f * 3.14159265358979323846f *
                                        220.0f * (float)i / 48000.0f);
    }
    Fm1PitchEstimate estimate;
    assert(fm1_fw_runtime_detect_pitch(&runtime, &pitch_workspace, detector_frame, 2048u,
                                       48000u, &estimate) == 1);
    assert(estimate.voiced == 1u);
    assert(fabsf(estimate.frequency_hz - 220.0f) < 2.0f);
    assert(estimate.confidence > 0.85f);
    /* Runtime workspace is intentionally limited to 2048-frame blocks. */
    assert(fm1_fw_runtime_detect_pitch(&runtime, &pitch_workspace,
                                       detector_frame, 4096u, 48000u,
                                       &estimate) == 0);
    assert(estimate.voiced == 0u);
    assert(estimate.frequency_hz == 0.0f);
    assert(estimate.confidence == 0.0f);
    assert(estimate.rms == 0.0f);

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
    /* Non-finite input is sanitized to zero; reset state to isolate that
       contract from the legitimate high-pass/envelope filter tail. */
    fm1_dynamics_reset(&runtime.dynamics);
    assert(fm1_fw_runtime_dynamics_process(&runtime, NAN) == 0.0f);
    fm1_dynamics_reset(&runtime.dynamics);
    assert(fm1_fw_runtime_dynamics_process(&runtime, INFINITY) == 0.0f);

    assert(fm1_fw_runtime_eq_configure(&runtime, 48000u,
                                          90u, 100u, 80u, 100u) == 1);
    assert(isfinite(fm1_fw_runtime_eq_process(&runtime, 0.25f)));
    assert(isfinite(fm1_fw_runtime_eq_process(&runtime, NAN)));
    /* As above, verify input sanitization from a known zero-state filter. */
    fm1_eq_reset(&runtime.eq);
    assert(fm1_fw_runtime_eq_process(&runtime, NAN) == 0.0f);
    fm1_eq_reset(&runtime.eq);
    assert(fm1_fw_runtime_eq_process(&runtime, INFINITY) == 0.0f);

    float ratio = 1.0f;
    for (unsigned i = 0u; i < 300u; ++i) {
        ratio = fm1_fw_runtime_pitch_ratio(&runtime, 69u, 72, 0u, 0.0f);
    }
    assert(fabsf(ratio - exp2f(3.0f / 12.0f)) < 0.001f);
    assert(fm1_fw_runtime_pitch_ratio(&runtime, 69u, -1, 0u, 0.0f) == 1.0f);


    /* Firmware note ownership is keyed by source + channel + note. */
    fm1_fw_runtime_init(&runtime, &c_major);
    Fm1MidiEvent midi = {0u, FM1_MIDI_SOURCE_USB, FM1_MIDI_EVENT_NOTE_ON, 0u, 60u, 100u};
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.channel = 1u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.source = FM1_MIDI_SOURCE_BLE;
    midi.channel = 0u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_held_count == 3u);
    midi.source = FM1_MIDI_SOURCE_USB;
    midi.channel = 0u;
    midi.type = FM1_MIDI_EVENT_NOTE_OFF;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_held_count == 2u);
    assert(runtime.midi_held_sources[0] == FM1_MIDI_SOURCE_USB && runtime.midi_held_channels[0] == 1u);
    assert(runtime.midi_held_sources[1] == FM1_MIDI_SOURCE_BLE && runtime.midi_held_channels[1] == 0u);

    /* CC123 on USB channel 1 must not release BLE channel 0. */
    midi.type = FM1_MIDI_EVENT_CONTROL_CHANGE;
    midi.channel = 1u;
    midi.data1 = 123u;
    midi.data2 = 0u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_held_count == 1u);
    assert(runtime.midi_held_sources[0] == FM1_MIDI_SOURCE_BLE);
    midi.type = FM1_MIDI_EVENT_NOTE_OFF;
    midi.source = FM1_MIDI_SOURCE_BLE;
    midi.channel = 0u;
    midi.data1 = 60u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_held_count == 0u && runtime.midi_target_note == -1);

    /* A repeated note on another channel remains independent. */
    midi.type = FM1_MIDI_EVENT_NOTE_ON;
    midi.source = FM1_MIDI_SOURCE_USB;
    midi.channel = 2u;
    midi.data1 = 64u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.channel = 3u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.type = FM1_MIDI_EVENT_CONTROL_CHANGE;
    midi.channel = 2u;
    midi.data1 = 120u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_held_count == 1u && runtime.midi_held_channels[0] == 3u);
    midi.type = FM1_MIDI_EVENT_ALL_NOTES_OFF;
    midi.source = FM1_MIDI_SOURCE_ALL;
    midi.channel = 0u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_held_count == 0u);

    /* Held-note capacity overflow triggers an explicit fail-safe resync. */
    midi.type = FM1_MIDI_EVENT_NOTE_ON;
    for (unsigned i = 0u; i < 17u; ++i) {
        midi.source = (uint8_t)(i % FM1_MIDI_SOURCE_COUNT);
        midi.channel = (uint8_t)(i % FM1_MIDI_CHANNEL_COUNT);
        midi.data1 = (uint8_t)(40u + i);
        assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    }
    assert(runtime.midi_held_overflow_resyncs == 1u);
    assert(runtime.midi_held_count == 1u);
    assert(runtime.midi_target_note == 56);

    /* A source-wide disconnect event releases every channel for that source. */
    midi.type = FM1_MIDI_EVENT_ALL_NOTES_OFF;
    midi.source = FM1_MIDI_SOURCE_BLE;
    midi.channel = FM1_MIDI_CHANNEL_ALL;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.midi_held_count == 0u && runtime.midi_target_note == -1);

    /* End-to-end router -> runtime disconnect: release one transport source only. */
    Fm1MidiRouter integrated_router;
    fm1_midi_router_init(&integrated_router);
    fm1_fw_runtime_init(&runtime, &c_major);
    assert(fm1_midi_router_feed(&integrated_router, FM1_MIDI_SOURCE_USB, 0x90u, 100u) == 0);
    assert(fm1_midi_router_feed(&integrated_router, FM1_MIDI_SOURCE_USB, 60u, 101u) == 0);
    assert(fm1_midi_router_feed(&integrated_router, FM1_MIDI_SOURCE_USB, 100u, 102u) == 1);
    Fm1MidiEvent routed;
    assert(fm1_midi_router_pop(&integrated_router, &routed) == 1);
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &routed) == 1);
    assert(fm1_midi_router_feed(&integrated_router, FM1_MIDI_SOURCE_BLE, 0x90u, 103u) == 0);
    assert(fm1_midi_router_feed(&integrated_router, FM1_MIDI_SOURCE_BLE, 62u, 104u) == 0);
    assert(fm1_midi_router_feed(&integrated_router, FM1_MIDI_SOURCE_BLE, 100u, 105u) == 1);
    assert(fm1_midi_router_pop(&integrated_router, &routed) == 1);
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &routed) == 1);
    assert(runtime.midi_held_count == 2u);
    assert(fm1_midi_router_disconnect_source(&integrated_router, FM1_MIDI_SOURCE_USB, 200u) == 1);
    assert(fm1_midi_router_pop(&integrated_router, &routed) == 1);
    assert(routed.type == FM1_MIDI_EVENT_ALL_NOTES_OFF);
    assert(routed.source == FM1_MIDI_SOURCE_USB && routed.channel == FM1_MIDI_CHANNEL_ALL);
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &routed) == 1);
    assert(runtime.midi_held_count == 1u);
    assert(runtime.midi_held_sources[0] == FM1_MIDI_SOURCE_BLE);
    assert(fm1_midi_router_is_note_owned(&integrated_router, FM1_MIDI_SOURCE_BLE, 0u, 62u) == 1);
    assert(fm1_midi_router_is_note_owned(&integrated_router, FM1_MIDI_SOURCE_USB, 0u, 60u) == 0);

    /* Disconnect also clears partial running-status/parser state before reconnect. */
    assert(fm1_midi_router_feed(&integrated_router, FM1_MIDI_SOURCE_USB, 0x90u, 210u) == 0);
    assert(fm1_midi_router_feed(&integrated_router, FM1_MIDI_SOURCE_USB, 64u, 211u) == 0);
    assert(fm1_midi_router_disconnect_source(&integrated_router, FM1_MIDI_SOURCE_USB, 212u) == 1);
    assert(fm1_midi_router_pop(&integrated_router, &routed) == 1);
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &routed) == 1);
    assert(fm1_midi_router_feed(&integrated_router, FM1_MIDI_SOURCE_USB, 100u, 213u) == 0);
    assert(integrated_router.count == 0u);

    /* Router queue overflow panic is consumed by the runtime as the same global resync. */
    fm1_midi_router_init(&integrated_router);
    fm1_fw_runtime_init(&runtime, &c_major);
    Fm1MidiEvent owned = {0u, FM1_MIDI_SOURCE_USB, FM1_MIDI_EVENT_NOTE_ON, 0u, 65u, 100u};
    assert(fm1_midi_router_note_on(&integrated_router, owned.source, owned.channel, owned.data1) == 1);
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &owned) == 1);
    owned.source = FM1_MIDI_SOURCE_BLE;
    owned.data1 = 66u;
    assert(fm1_midi_router_note_on(&integrated_router, owned.source, owned.channel, owned.data1) == 1);
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &owned) == 1);
    Fm1MidiEvent filler = {0u, FM1_MIDI_SOURCE_USB, FM1_MIDI_EVENT_CONTROL_CHANGE, 0u, 1u, 2u};
    for (unsigned i = 0u; i < FM1_MIDI_QUEUE_CAPACITY; ++i) {
        assert(fm1_midi_router_push(&integrated_router, &filler) == 1);
    }
    assert(fm1_midi_router_push(&integrated_router, &filler) == 0);
    assert(fm1_midi_router_pop(&integrated_router, &routed) == 1);
    assert(routed.type == FM1_MIDI_EVENT_ALL_NOTES_OFF && routed.source == FM1_MIDI_SOURCE_ALL);
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &routed) == 1);
    assert(runtime.midi_held_count == 0u && runtime.midi_target_note == -1);
    assert(fm1_midi_router_is_note_owned(&integrated_router, FM1_MIDI_SOURCE_USB, 0u, 65u) == 0);
    assert(fm1_midi_router_is_note_owned(&integrated_router, FM1_MIDI_SOURCE_BLE, 0u, 66u) == 0);

    /* Pitch-profile CC controls and range gate are part of the portable runtime. */
    Fm1PitchProfileConfig profile;
    fm1_pitch_profile_defaults(&profile);
    profile.source_range = FM1_SOURCE_LOW_VOICE;
    profile.tracking = 100u;
    assert(fm1_fw_runtime_set_pitch_profile(&runtime, &profile) == 1);
    assert(fm1_fw_runtime_filter_pitch(&runtime, 80.0f, 0.60f, &guarded_hz) == 1);
    assert(fabsf(guarded_hz - 80.0f) < 0.001f);
    assert(fm1_fw_runtime_filter_pitch(&runtime, 500.0f, 0.95f, &guarded_hz) == 0);
    midi.type = FM1_MIDI_EVENT_CONTROL_CHANGE;
    midi.source = FM1_MIDI_SOURCE_USB;
    midi.channel = 0u;
    midi.data1 = 58u;
    midi.data2 = 127u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(runtime.pitch_profile.mode == FM1_PITCH_PROFILE_EDGE);
    midi.data1 = 42u;
    midi.data2 = 127u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(fabsf(runtime.pitch_profile.detune_cents - 100.0f) < 0.001f);
    midi.data1 = 61u;
    midi.data2 = 69u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    midi.data1 = 62u;
    midi.data2 = 127u;
    assert(fm1_fw_runtime_apply_midi_event(&runtime, &midi) == 1);
    assert(fm1_pitch_profile_is_note_bypassed(&runtime.pitch_profile, 69));

    return 0;
}
