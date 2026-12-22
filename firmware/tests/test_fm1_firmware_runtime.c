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

    assert(fm1_fw_runtime_output_gain(0.5f, 127u) == 0.5f);
    assert(fm1_fw_runtime_output_gain(0.5f, 0u) == 0.0f);
    assert(fabsf(fm1_fw_runtime_output_gain(0.5f, 64u) -
                 (0.5f * 64.0f / 127.0f)) < 1e-7f);
    assert(fm1_fw_runtime_output_ceiling(2.0f) == 0.89125f);
    assert(fm1_fw_runtime_output_ceiling(-2.0f) == -0.89125f);
    assert(fm1_fw_runtime_output_ceiling(NAN) == 0.0f);

    static float effects_delay[13440];
    /* FM-1 nominal 44.1 kHz hardware rate: 44,118 Hz rounded for the API. */
    assert(fm1_fw_runtime_effects_configure(&runtime, 44118u,
                                             effects_delay, 12352u) == 0);
    assert(fm1_fw_runtime_effects_configure(&runtime, 44118u,
                                             effects_delay, 12353u) == 1);
    assert(fm1_fw_runtime_effects_configure(&runtime, 48000u,
                                             effects_delay, 13439u) == 0);
    assert(fm1_fw_runtime_effects_configure(&runtime, 48000u,
                                             effects_delay, 13440u) == 1);
    fm1_fw_runtime_effects_reset(&runtime);
    assert(fm1_fw_runtime_effects_process(&runtime, 0.5f, 1u, 127u, 0u, 1u) == 0.5f);
    fm1_fw_runtime_effects_reset(&runtime);
    assert(fm1_fw_runtime_effects_process(&runtime, 0.5f, 1u, 127u, 0u, 0u) == 0.0f);
    assert(isfinite(fm1_fw_runtime_effects_process(&runtime, 0.5f, 2u, 127u, 0u, 0u)));

    float ratio = 1.0f;
    for (unsigned i = 0u; i < 300u; ++i) {
        ratio = fm1_fw_runtime_pitch_ratio(&runtime, 69u, 72, 0u, 0.0f);
    }
    assert(fabsf(ratio - exp2f(3.0f / 12.0f)) < 0.001f);
    assert(fm1_fw_runtime_pitch_ratio(&runtime, 69u, -1, 0u, 0.0f) == 1.0f);

    return 0;
}
