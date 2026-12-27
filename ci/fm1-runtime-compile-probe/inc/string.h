/* CI-only freestanding declaration/implementation for the sole string API used by T0. */
#pragma once
#include <stddef.h>

static inline void *fm1_t0_memset(void *dst, int value, size_t count)
{
    unsigned char *p = (unsigned char *)dst;
    while (count--)
        *p++ = (unsigned char)value;
    return dst;
}
#define memset fm1_t0_memset
