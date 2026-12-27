/* CI-only bridge from portable DSP math names to fm1-base single-precision fastmath.
 * Compile/link probe only: this does not establish numerical parity.
 */
#pragma once
#include "fastmath.h"
static inline float fabsf(float x) { return fm_fabsf(x); }
static inline float fminf(float a, float b) { return fm_minf(a, b); }
static inline float fmaxf(float a, float b) { return fm_maxf(a, b); }
static inline float floorf(float x) { return fm_floorf(x); }
static inline float sqrtf(float x) { return fm_sqrtf(x); }
static inline float sinf(float x) { return fm_sinf(x); }
static inline float cosf(float x) { return fm_cosf(x); }
static inline float expf(float x) { return fm_expf(x); }
static inline float exp2f(float x) { return fm_exp2f(x); }
static inline float powf(float x, float y) { return fm_powf(x, y); }
static inline float log10f(float x) { return fm_logf(x) * 0.4342944819f; }
static inline float log10f(float x) { return fm_logf(x) * 0.4342944819f; }
static inline double sqrt(double x) { return (double)fm_sqrtf((float)x); }
#ifndef isfinite
#define isfinite(x) __builtin_isfinite(x)
#endif
