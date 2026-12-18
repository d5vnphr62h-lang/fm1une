#include "fm1_pitch.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>

static int near(float a, float b, float epsilon)
{
    return fabsf(a - b) <= epsilon;
}

int main(void)
{
    const uint16_t c_major = (uint16_t)((1u << 0) | (1u << 2) | (1u << 4) |
                                        (1u << 5) | (1u << 7) | (1u << 9) |
                                        (1u << 11));
    const Fm1ScaleContext context = {.root_pc = 0u, .scale_mask = c_major, .dt_s = 0.005f};

    assert(fm1_quantize_pitch_class(1, &context) == 0); /* C# -> C on tie */
    assert(fm1_quantize_pitch_class(3, &context) == 2); /* D# -> D */
    assert(fm1_quantize_pitch_class(14, &context) == 2); /* wrap and snap */

    Fm1PitchSlew octave = {0};
    float ratio = 1.0f;
    for (int i = 0; i < 80; ++i) {
        ratio = fm1_pitch_slew_ratio(&octave, &context, 60u, 0, 1, 0u, 0.0f);
    }
    assert(near(ratio, 2.0f, 0.001f));

    Fm1PitchSlew vibrato = {0};
    float minimum = 10.0f;
    float maximum = 0.0f;
    for (int i = 0; i < 200; ++i) {
        const float cents = 15.0f * sinf((2.0f * 3.14159265358979323846f * (float)i) / 40.0f);
        ratio = fm1_pitch_slew_ratio(&vibrato, &context, 60u, 0, 0, 40u, cents);
        if (ratio < minimum) minimum = ratio;
        if (ratio > maximum) maximum = ratio;
    }
    assert(minimum < 1.0f && maximum > 1.0f);
    assert((maximum - minimum) < 0.05f);

    puts("OK: quantizer, octave ratio and modulation slew");
    return 0;
}
