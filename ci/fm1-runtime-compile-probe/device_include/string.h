/* PI32v2-only declaration shim for the platform-provided libc symbol. */
#pragma once
#include <stddef.h>
void *memset(void *destination, int value, size_t count);
