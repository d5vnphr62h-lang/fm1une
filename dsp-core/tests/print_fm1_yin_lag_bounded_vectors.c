#include "fm1_pitch_detect.h"
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>

int main(int argc, char **argv) {
    if (argc != 3) return 2;
    char *end = NULL;
    const unsigned long count_value = strtoul(argv[1], &end, 10);
    if (!end || *end || count_value < 256u || count_value > 8192u) return 2;
    const size_t count = (size_t)count_value;
    end = NULL;
    const unsigned long rate_value = strtoul(argv[2], &end, 10);
    if (!end || *end || rate_value < 8000u || rate_value > 384000u) return 2;
    const uint32_t rate = (uint32_t)rate_value;

    float samples[8192], difference[4096], cmnd[4096];
    if (fread(samples, sizeof(float), count, stdin) != count) return 3;
    Fm1PitchEstimate estimate;
    const int voiced = fm1_pitch_detect_yin_lag_bounded(
        samples, count, rate, difference, cmnd, count / 2u, &estimate);
    size_t min_lag = (size_t)(rate / 1000u);
    if (min_lag < 2u) min_lag = 2u;
    size_t max_lag = (size_t)(rate / 65u);
    const size_t frame_limit = count / 2u - 1u;
    if (max_lag > frame_limit) max_lag = frame_limit;

    printf("{\"voiced\":%d,\"frequencyHz\":%.9g,\"confidence\":%.9g,"
           "\"rms\":%.9g,\"minLag\":%zu,\"maxLag\":%zu,\"difference\":[",
           voiced, estimate.frequency_hz, estimate.confidence, estimate.rms,
           min_lag, max_lag);
    for (size_t i = 0; i <= max_lag; ++i)
        printf("%s%.9g", i ? "," : "", difference[i]);
    printf("],\"cmnd\":[");
    for (size_t i = 0; i <= max_lag; ++i)
        printf("%s%.9g", i ? "," : "", cmnd[i]);
    puts("]}");
    return 0;
}
