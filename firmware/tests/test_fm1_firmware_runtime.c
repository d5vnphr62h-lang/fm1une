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
    assert(fm1_fw_runtime_pitch_detector_configure(&runtime, 48000u) == 1);
    for (unsigned i = 0u; i < 2048u; ++i) {
        const float sample = 0.25f * sinf(2.0f * 3.14159265358979323846f *
                                         220.0f * (float)i / 48000.0f);
        fm1_fw_runtime_pitch_detector_push(&runtime, sample);
    }
    float detector_hz = 0.0f;
    float detector_confidence = 0.0f;
    assert(fm1_fw_runtime_pitch_detector_estimate(
        &runtime, &detector_hz, &detector_confidence) == 1);
    assert(fabsf(detector_hz - 220.0f) < 4.0f);
    assert(detector_confidence > 0.70f);
    fm1_fw_runtime_pitch_detector_reset(&runtime);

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

    /* No implicit initialization or large memset from the processing call. */
    assert(runtime.pitch_shifter.initialized == 0u);
    assert(fm1_fw_runtime_pitch_shift_sample(&runtime, 0.25f, 2.0f, 48000u) == 0.25f);
    assert(runtime.pitch_shifter.initialized == 0u);

    assert(fm1_fw_runtime_pitch_shifter_configure(&runtime, 48000u) == 1);
    assert(runtime.pitch_shifter.initialized == 1u);
    assert(runtime.pitch_shifter.sample_rate == 48000u);

    float shifted_sample = 0.0f;
    for (unsigned i = 0u; i < 12000u; ++i) {
        const float input = sinf(2.0f * 3.14159265358979323846f *
                                 440.0f * (float)i / 48000.0f);
        shifted_sample = fm1_fw_runtime_pitch_shift_sample(
            &runtime, input, 2.0f, 48000u
        );
    }
    assert(isfinite(shifted_sample));

    /* A rate mismatch is a safe pass-through and must not reconfigure in process(). */
    assert(fm1_fw_runtime_pitch_shift_sample(&runtime, 0.25f, 2.0f, 96000u) == 0.25f);
    assert(runtime.pitch_shifter.sample_rate == 48000u);
    /* Invalid configuration must preserve the previous valid state. */
    assert(fm1_fw_runtime_pitch_shifter_configure(&runtime, 96000u) == 0);
    assert(runtime.pitch_shifter.sample_rate == 48000u);
    /* A valid explicit reconfiguration is allowed outside the callback. */
    assert(fm1_fw_runtime_pitch_shifter_configure(&runtime, 44100u) == 1);
    assert(runtime.pitch_shifter.sample_rate == 44100u);

    assert(fm1_fw_runtime_dynamics_configure(&runtime, 48000u,
                                                127u, 24u, 127u,
                                                0u, 0u, 0u) == 1);
    assert(fabsf(fm1_fw_runtime_dynamics_process(&runtime, 0.5f) - 0.5f) < 1e-6f);
    assert(fm1_fw_runtime_dynamics_configure(&runtime, 48000u,
                                                127u, 0u, 127u,
                                                0u, 0u, 1u) == 1);
    assert(isfinite(fm1_fw_runtime_dynamics_process(&runtime, 0.25f)));

    assert(fm1_fw_runtime_character_configure(&runtime, 48000u, 0u) == 1);
    assert(fabsf(fm1_fw_runtime_character_process(&runtime, 0.25f) - 0.25f) < 1e-7f);
    assert(fm1_fw_runtime_character_configure(&runtime, 48000u, 1u) == 1);
    assert(isfinite(fm1_fw_runtime_character_process(&runtime, 0.25f)));
    assert(fm1_fw_runtime_character_configure(&runtime, 48000u, 2u) == 1);
    assert(isfinite(fm1_fw_runtime_character_process(&runtime, 0.25f)));

    assert(fm1_fw_runtime_deesser_configure(&runtime, 48000u,
                                               64u, 64u, 127u, 1u) == 1);
    assert(isfinite(fm1_fw_runtime_deesser_process(&runtime, 0.25f)));
    assert(fm1_fw_runtime_deesser_configure(&runtime, 7999u,
                                               64u, 64u, 127u, 1u) == 0);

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


    /* Bounded mono block API: deterministic stage order, in-place support,
       detector feed without expensive estimate(), and preflight atomicity. */
    fm1_fw_runtime_init(&runtime, &c_major);
    assert(fm1_fw_runtime_dynamics_configure(&runtime, 48000u,
                                                127u, 24u, 127u,
                                                0u, 0u, 0u) == 1);
    assert(fm1_fw_runtime_eq_configure(&runtime, 48000u,
                                          90u, 64u, 64u, 0u) == 1);
    assert(fm1_fw_runtime_deesser_configure(&runtime, 48000u,
                                               64u, 64u, 0u, 0u) == 1);
    assert(fm1_fw_runtime_character_configure(&runtime, 48000u,
                                                 FM1_CHARACTER_CLEAN) == 1);
    assert(fm1_fw_runtime_pitch_shifter_configure(&runtime, 48000u) == 1);
    assert(fm1_fw_runtime_pitch_detector_configure(&runtime, 48000u) == 1);

    Fm1FirmwareBlockConfig block = {
        .sample_rate = 48000u,
        .flags = FM1_FW_BLOCK_DYNAMICS | FM1_FW_BLOCK_EQ |
                 FM1_FW_BLOCK_DEESSER | FM1_FW_BLOCK_CHARACTER |
                 FM1_FW_BLOCK_PITCH_SHIFT |
                 FM1_FW_BLOCK_FEED_PITCH_DETECTOR,
        .pitch_ratio = 1.0f
    };
    float block_input[FM1_FW_RUNTIME_MAX_BLOCK_FRAMES];
    float block_output[FM1_FW_RUNTIME_MAX_BLOCK_FRAMES];
    for (unsigned i = 0u; i < FM1_FW_RUNTIME_MAX_BLOCK_FRAMES; ++i) {
        block_input[i] = 0.1f * sinf(2.0f * 3.14159265358979323846f *
                                     220.0f * (float)i / 48000.0f);
        block_output[i] = -9.0f;
    }
    Fm1FirmwareRuntime reference;
    fm1_fw_runtime_init(&reference, &c_major);
    assert(fm1_fw_runtime_dynamics_configure(&reference, 48000u,
                                                127u, 24u, 127u,
                                                0u, 0u, 0u) == 1);
    assert(fm1_fw_runtime_eq_configure(&reference, 48000u,
                                          90u, 64u, 64u, 0u) == 1);
    assert(fm1_fw_runtime_deesser_configure(&reference, 48000u,
                                               64u, 64u, 0u, 0u) == 1);
    assert(fm1_fw_runtime_character_configure(&reference, 48000u,
                                                 FM1_CHARACTER_CLEAN) == 1);
    assert(fm1_fw_runtime_pitch_shifter_configure(&reference, 48000u) == 1);

    assert(fm1_fw_runtime_process_block(&runtime, block_input, block_output,
                                        FM1_FW_RUNTIME_MAX_BLOCK_FRAMES,
                                        &block, NULL, NULL, NULL) == 1);
    for (unsigned i = 0u; i < FM1_FW_RUNTIME_MAX_BLOCK_FRAMES; ++i) {
        float expected = block_input[i];
        expected = fm1_fw_runtime_dynamics_process(&reference, expected);
        expected = fm1_fw_runtime_eq_process(&reference, expected);
        expected = fm1_fw_runtime_deesser_process(&reference, expected);
        expected = fm1_fw_runtime_character_process(&reference, expected);
        expected = fm1_fw_runtime_pitch_shift_sample(
            &reference, expected, block.pitch_ratio, block.sample_rate
        );
        assert(isfinite(block_output[i]));
        assert(fabsf(block_output[i] - expected) < 1e-6f);
    }
    assert(runtime.pitch_detector.sample_count ==
           FM1_FW_RUNTIME_MAX_BLOCK_FRAMES);

    /* In-place mono processing is supported. */
    assert(fm1_fw_runtime_process_block(&runtime, block_input, block_input,
                                        64u, &block, NULL, NULL, NULL) == 1);
    for (unsigned i = 0u; i < 64u; ++i) assert(isfinite(block_input[i]));

    /* Preflight failures must not partially write the destination. */
    for (unsigned i = 0u; i < 8u; ++i) block_output[i] = 123.0f;
    assert(fm1_fw_runtime_process_block(&runtime, block_input, block_output,
                                        FM1_FW_RUNTIME_MAX_BLOCK_FRAMES + 1u,
                                        &block, NULL, NULL, NULL) == 0);
    for (unsigned i = 0u; i < 8u; ++i) assert(block_output[i] == 123.0f);

    block.sample_rate = 44100u;
    assert(fm1_fw_runtime_process_block(&runtime, block_input, block_output,
                                        8u, &block, NULL, NULL, NULL) == 0);
    for (unsigned i = 0u; i < 8u; ++i) assert(block_output[i] == 123.0f);

    block.sample_rate = 48000u;
    block.pitch_ratio = NAN;
    assert(fm1_fw_runtime_process_block(&runtime, block_input, block_output,
                                        8u, &block, NULL, NULL, NULL) == 0);
    for (unsigned i = 0u; i < 8u; ++i) assert(block_output[i] == 123.0f);

    block.flags = 1u << 31;
    block.pitch_ratio = 1.0f;
    assert(fm1_fw_runtime_process_block(&runtime, block_input, block_output,
                                        8u, &block, NULL, NULL, NULL) == 0);
    for (unsigned i = 0u; i < 8u; ++i) assert(block_output[i] == 123.0f);

    block.flags = 0u;
    assert(fm1_fw_runtime_process_block(&runtime, block_input, block_output,
                                        0u, &block, NULL, NULL, NULL) == 1);
    assert(fm1_fw_runtime_process_block(&runtime, NULL, NULL, 0u,
                                        &block, NULL, NULL, NULL) == 1);
    assert(fm1_fw_runtime_process_block(&runtime, NULL, block_output, 1u,
                                        &block, NULL, NULL, NULL) == 0);

    /* Null runtime/configuration must fail closed without touching output. */
    for (unsigned i = 0u; i < 8u; ++i) block_output[i] = 321.0f;
    assert(fm1_fw_runtime_process_block(NULL, block_input, block_output,
                                        8u, &block, NULL, NULL, NULL) == 0);
    for (unsigned i = 0u; i < 8u; ++i) assert(block_output[i] == 321.0f);
    assert(fm1_fw_runtime_process_block(&runtime, block_input, block_output,
                                        8u, NULL, NULL, NULL, NULL) == 0);
    for (unsigned i = 0u; i < 8u; ++i) assert(block_output[i] == 321.0f);

    /* Non-finite ingress samples are sanitized before DSP and output. */
    block.flags = 0u;
    block_input[0] = NAN;
    block_input[1] = INFINITY;
    block_input[2] = -INFINITY;
    block_input[3] = 0.25f;
    assert(fm1_fw_runtime_process_block(&runtime, block_input, block_output,
                                        4u, &block, NULL, NULL, NULL) == 1);
    assert(block_output[0] == 0.0f);
    assert(block_output[1] == 0.0f);
    assert(block_output[2] == 0.0f);
    assert(block_output[3] == 0.25f);

    return 0;
}
