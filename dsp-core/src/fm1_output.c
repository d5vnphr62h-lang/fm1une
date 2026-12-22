#include "fm1_output.h"

#include <math.h>

#define FM1_OUTPUT_CEILING 0.89125f

float fm1_output_apply_gain(float input, unsigned output_level)
{
    if (!isfinite(input)) return 0.0f;
    if (output_level > 127u) output_level = 127u;
    const float gain = (float)output_level / 127.0f;
    const float output = input * gain;
    return isfinite(output) ? output : 0.0f;
}

float fm1_output_apply_ceiling(float input)
{
    if (!isfinite(input)) return 0.0f;
    if (input > FM1_OUTPUT_CEILING) return FM1_OUTPUT_CEILING;
    if (input < -FM1_OUTPUT_CEILING) return -FM1_OUTPUT_CEILING;
    return input;
}
