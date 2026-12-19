#include "fm1_output.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>

int main(void)
{
    assert(fm1_output_gain(0u) == 0.0f);
    assert(fm1_output_gain(127u) == 1.0f);
    assert(fm1_output_gain(255u) == 1.0f);
    assert(fabsf(fm1_output_gain(64u) - 64.0f / 127.0f) < 1e-7f);

    assert(fm1_output_process(0.5f, 127u) == 0.5f);
    assert(fabsf(fm1_output_process(0.5f, 64u) - 0.5f * 64.0f / 127.0f) < 1e-7f);
    assert(fm1_output_process(2.0f, 127u) == FM1_OUTPUT_PEAK_CEILING);
    assert(fm1_output_process(-2.0f, 127u) == -FM1_OUTPUT_PEAK_CEILING);
    assert(fm1_output_process(NAN, 127u) == 0.0f);
    assert(fm1_output_process(INFINITY, 127u) == 0.0f);

    puts("OK: shared output gain and -1 dBFS peak ceiling");
    return 0;
}
