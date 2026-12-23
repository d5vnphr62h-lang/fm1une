#include "fm1_pitch.h"

#include <assert.h>
#include <limits.h>
#include <math.h>
#include <stdio.h>

static int near(float a, float b, float epsilon)
{
    return fabsf(a - b) <= epsilon;
}

static float settle_ratio(Fm1PitchSlew *state, const Fm1ScaleContext *context,
                          uint8_t source_note, int target_pc, int octave_offset)
{
    float ratio = 1.0f;
    for (int i = 0; i < 300; ++i)
        ratio = fm1_pitch_slew_ratio(state, context, source_note, target_pc,
                                     octave_offset, 0u, 0.0f);
    return ratio;
}

int main(void)
{
    const uint16_t c_major = (uint16_t)((1u << 0) | (1u << 2) | (1u << 4) |
                                        (1u << 5) | (1u << 7) | (1u << 9) |
                                        (1u << 11));
    const Fm1ScaleContext context = {.root_pc = 0u, .scale_mask = c_major, .dt_s = 0.005f};
    assert(fm1_quantize_pitch_class(1, &context) == 0);
    assert(fm1_quantize_pitch_class(3, &context) == 2);
    assert(fm1_quantize_pitch_class(14, &context) == 2);
    assert(fm1_quantize_midi_note(61, &context) == 60);
    assert(fm1_quantize_midi_note(63, &context) == 62);
    assert(fm1_quantize_midi_note(67, &context) == 67);
    assert(fm1_quantize_midi_note(-1, &context) == -1);

    const Fm1ScaleContext empty = {.root_pc = 0u, .scale_mask = 0x0000u, .dt_s = 0.005f};
    assert(fm1_quantize_midi_note(61, &empty) == 61);
    const Fm1ScaleContext full = {.root_pc = 0u, .scale_mask = 0x0FFFu, .dt_s = 0.005f};
    assert(fm1_quantize_pitch_class(-1, &empty) == 11);
    assert(fm1_quantize_pitch_class(-13, &full) == 11);
    assert(fm1_quantize_pitch_class(-1, 0) == 11);

    Fm1PitchSlew octave_up = {0};
    float ratio = settle_ratio(&octave_up, &context, 60u, 0, 1);
    assert(near(ratio, 2.0f, 0.001f));
    Fm1PitchSlew octave_down = {0};
    ratio = settle_ratio(&octave_down, &context, 60u, 0, -1);
    assert(near(ratio, 0.5f, 0.001f));

    /* target/source: G4 -> nearest C is an upward five-semitone move. */
    Fm1PitchSlew plus_four = {0};
    ratio = settle_ratio(&plus_four, &context, 60u, 0, 4);
    assert(near(ratio, 16.0f, 0.01f));
    Fm1PitchSlew minus_four = {0};
    ratio = settle_ratio(&minus_four, &context, 60u, 0, -4);
    assert(near(ratio, 0.0625f, 0.0001f));

    Fm1PitchSlew absolute_up = {0};
    for (int i = 0; i < 300; ++i) {
        ratio = fm1_pitch_slew_note_ratio(&absolute_up, &context, 69u, 72, 0u, 0.0f);
    }
    assert(near(ratio, exp2f(3.0f / 12.0f), 0.001f));
    Fm1PitchSlew retune_ramp = {0};
    ratio = fm1_pitch_slew_note_ratio(&retune_ramp, &context, 69u, 72, 127u, 0.0f);
    assert(ratio > 1.0f && ratio < exp2f(3.0f / 12.0f));
    Fm1PitchSlew absolute_down = {0};
    for (int i = 0; i < 300; ++i) {
        ratio = fm1_pitch_slew_note_ratio(&absolute_down, &context, 69u, 48, 0u, 0.0f);
    }
    assert(near(ratio, exp2f(-21.0f / 12.0f), 0.001f));

    Fm1PitchSlew g_to_c = {0};
    ratio = settle_ratio(&g_to_c, &context, 67u, 0, 0);
    assert(near(ratio, exp2f(5.0f / 12.0f), 0.001f));

    Fm1PitchSlew vibrato = {0};
    float minimum = 10.0f, maximum = 0.0f;
    for (int i = 0; i < 200; ++i) {
        const float cents = 15.0f * sinf((2.0f * 3.14159265358979323846f * (float)i) / 40.0f);
        ratio = fm1_pitch_slew_ratio(&vibrato, &context, 60u, 0, 0, 40u, cents);
        if (ratio < minimum) minimum = ratio;
        if (ratio > maximum) maximum = ratio;
    }
    assert(minimum < 1.0f && maximum > 1.0f);
    assert((maximum - minimum) < 0.05f);

    Fm1PitchSlew extreme = {0};
    ratio = fm1_pitch_slew_ratio(&extreme, &context, 60u, 0, INT_MAX, 0u, 0.0f);
    assert(isfinite(ratio) && ratio > 0.0f);
    Fm1PitchSlew negative_extreme = {0};
    ratio = fm1_pitch_slew_ratio(&negative_extreme, &context, 60u, 0, INT_MIN, 0u, 0.0f);
    assert(isfinite(ratio) && ratio > 0.0f);

    const float bad_dts[] = {0.0f, -0.01f, NAN, INFINITY};
    for (unsigned i = 0; i < sizeof(bad_dts) / sizeof(bad_dts[0]); ++i) {
        Fm1ScaleContext bad_dt = context;
        bad_dt.dt_s = bad_dts[i];
        Fm1PitchSlew bad_state = {0};
        ratio = fm1_pitch_slew_ratio(&bad_state, &bad_dt, 60u, 0, 0, 0u, 0.0f);
        assert(isfinite(ratio) && ratio > 0.0f);
    }

    Fm1PitchSlew nan_state = {.current_semitones = NAN, .target_semitones = 0.0f, .initialized = 1u};
    ratio = fm1_pitch_slew_ratio(&nan_state, &context, 60u, 0, 0, 0u, 0.0f);
    assert(isfinite(ratio) && ratio > 0.0f && isfinite(nan_state.current_semitones));
    Fm1PitchSlew inf_state = {.current_semitones = 0.0f, .target_semitones = INFINITY, .initialized = 1u};
    ratio = fm1_pitch_slew_ratio(&inf_state, &context, 60u, 0, 0, 0u, 0.0f);
    assert(isfinite(ratio) && ratio > 0.0f);

    assert(fm1_pitch_slew_ratio(0, &context, 60u, 0, 0, 0u, 0.0f) == 1.0f);
    assert(fm1_pitch_slew_ratio(&octave_up, 0, 60u, 0, 0, 0u, 0.0f) == 1.0f);
    assert(fm1_pitch_slew_ratio(&octave_up, &context, 60u, 0, 0, 0u, NAN) == 1.0f);

    Fm1PitchGuard guard;
    fm1_pitch_guard_init(&guard);
    float guarded_hz = -1.0f;
    assert(fm1_pitch_guard_filter(&guard, 220.0f, 0.60f, &guarded_hz) == 0);
    assert(guarded_hz == 0.0f);
    assert(fm1_pitch_guard_filter(&guard, 220.0f, 0.80f, &guarded_hz) == 1);
    assert(near(guarded_hz, 220.0f, 0.001f));
    /* A one-frame octave error is rejected without changing the tracked pitch. */
    assert(fm1_pitch_guard_filter(&guard, 440.0f, 0.95f, &guarded_hz) == 1);
    assert(near(guarded_hz, 220.0f, 0.001f));
    assert(fm1_pitch_guard_filter(&guard, 220.5f, 0.90f, &guarded_hz) == 1);
    assert(near(guarded_hz, 220.5f, 0.001f));
    /* A stable, high-confidence register change is accepted after confirmation. */
    assert(fm1_pitch_guard_filter(&guard, 440.0f, 0.95f, &guarded_hz) == 1);
    assert(near(guarded_hz, 220.5f, 0.001f));
    assert(fm1_pitch_guard_filter(&guard, 441.0f, 0.95f, &guarded_hz) == 1);
    assert(near(guarded_hz, 220.5f, 0.001f));
    assert(fm1_pitch_guard_filter(&guard, 439.5f, 0.95f, &guarded_hz) == 1);
    assert(near(guarded_hz, 439.5f, 0.001f));
    /* Exit threshold has hysteresis; below it the guard releases. */
    assert(fm1_pitch_guard_filter(&guard, 440.0f, 0.50f, &guarded_hz) == 0);
    assert(guarded_hz == 0.0f);
    assert(fm1_pitch_guard_filter(&guard, NAN, 0.99f, &guarded_hz) == 0);
    assert(fm1_pitch_guard_filter(&guard, 440.0f, 0.80f, &guarded_hz) == 1);
    assert(near(guarded_hz, 440.0f, 0.001f));
    assert(fm1_pitch_guard_filter(NULL, 440.0f, 0.9f, &guarded_hz) == 0);
    assert(fm1_pitch_guard_filter(&guard, 440.0f, 0.9f, NULL) == 0);

    /* C minor pentatonic: root, b3, 4, 5, b7 (relative mask 0x4A9). */
    const Fm1ScaleContext c_minor_pentatonic = {
        .root_pc = 0u,
        .scale_mask = (uint16_t)((1u << 0) | (1u << 3) | (1u << 5) |
                                 (1u << 7) | (1u << 10)),
        .dt_s = 0.005f
    };
    assert(fm1_quantize_midi_note(60, &c_minor_pentatonic) == 60); /* C */
    assert(fm1_quantize_midi_note(63, &c_minor_pentatonic) == 63); /* Eb */
    assert(fm1_quantize_midi_note(67, &c_minor_pentatonic) == 67); /* G */
    assert(fm1_quantize_midi_note(62, &c_minor_pentatonic) == 60); /* D -> C on tie */
    assert(fm1_quantize_midi_note(66, &c_minor_pentatonic) == 65); /* F# -> F on tie */

    puts("OK: quantizer, source-relative ratio, slew and edge cases");
    return 0;
}
