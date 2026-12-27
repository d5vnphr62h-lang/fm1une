/* PI32v2-only compatibility header for the T0 CI probe.
 * fm1-base intentionally provides no libm; map the portable source's float
 * math calls to fm1-base's audited single-precision fastmath implementation.
 */
#pragma once
#include "fastmath.h"
#define fabsf  fm_fabsf
#define fminf  fm_minf
#define fmaxf  fm_maxf
#define floorf fm_floorf
#define sqrtf  fm_sqrtf
#define sinf   fm_sinf
#define cosf   fm_cosf
#define expf   fm_expf
#define exp2f  fm_exp2f
#define powf   fm_powf
#ifndef isfinite
#define isfinite(x) __builtin_isfinite(x)
#endif
