#include "fm1_output.h"

#include <math.h>

float fm1_output_gain(unsigned output_level)
{
    const unsigned bounded = output_level > 127u ? 127u : output_level;
    return (float)bounded / 127.0f;
}

float fm1_output_peak_limit(float input)
{
    float sample = isfinite(input) ? input : 0.0f;
    if (sample > FM1_OUTPUT_PEAK_CEILING) sample = FM1_OUTPUT_PEAK_CEILING;
    else if (sample < -FM1_OUTPUT_PEAK_CEILING) sample = -FM1_OUTPUT_PEAK_CEILING;
    return isfinite(sample) ? sample : 0.0f;
}

float fm1_output_process(float input, unsigned output_level)
{
    const float sample = (isfinite(input) ? input : 0.0f) *
                         fm1_output_gain(output_level);
    return fm1_output_peak_limit(sample);
}
