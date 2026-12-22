#include "fm1_output.h"

#include <assert.h>
#include <math.h>

static int nearf(float a, float b, float tolerance)
{
    return fabsf(a - b) <= tolerance;
}

int main(void)
{
    assert(fm1_output_apply_gain(0.5f, 127u) == 0.5f);
    assert(fm1_output_apply_gain(0.5f, 0u) == 0.0f);
    assert(nearf(fm1_output_apply_gain(0.5f, 64u), 0.5f * 64.0f / 127.0f, 1e-7f));
    assert(fm1_output_apply_gain(0.5f, 255u) == 0.5f);
    assert(fm1_output_apply_gain(NAN, 127u) == 0.0f);
    assert(fm1_output_apply_gain(INFINITY, 127u) == 0.0f);

    assert(fm1_output_apply_ceiling(0.5f) == 0.5f);
    assert(fm1_output_apply_ceiling(2.0f) == 0.89125f);
    assert(fm1_output_apply_ceiling(-2.0f) == -0.89125f);
    assert(fm1_output_apply_ceiling(NAN) == 0.0f);
    assert(fm1_output_apply_ceiling(-INFINITY) == 0.0f);

    /* Preserve the WebPlayer order: trim first, final ceiling after effects. */
    assert(nearf(fm1_output_apply_ceiling(fm1_output_apply_gain(2.0f, 64u)),
                 0.89125f, 1e-6f));
    return 0;
}
