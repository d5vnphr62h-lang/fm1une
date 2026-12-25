#include "fm1_pitch_detect.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

static void print_array(const char *name, const float *values, size_t count) {
    printf("\"%s\":[", name);
    for (size_t i = 0; i < count; ++i)
        printf("%s%.9g", i ? "," : "", values[i]);
    printf("]");
}

int main(int argc, char **argv) {
    if (argc != 2) return 2;
    char *end = NULL;
    const unsigned long rate_value = strtoul(argv[1], &end, 10);
    if (!end || *end || rate_value < 8000u || rate_value > 384000u) return 2;
    const uint32_t rate = (uint32_t)rate_value;
    float input[4096], decimated[2048], difference[1024] = {0}, cmnd[1024] = {0};
    if (fread(input, sizeof(float), 4096u, stdin) != 4096u) return 3;
    double energy = 0.0;
    for (size_t i = 0; i < 2048u; ++i) energy += 0.0;
    Fm1PitchEstimate estimate;
    const int voiced = fm1_pitch_detect_yin_decimated(input, 4096u, rate,
        decimated, 2048u, difference, cmnd, 1024u, &estimate);
    double decimated_energy = 0.0;
    for (size_t i = 0; i < 2048u; ++i)
        decimated_energy += (double)decimated[i] * (double)decimated[i];
    const float decimated_rms = (float)sqrt(decimated_energy / 2048.0);
    const uint32_t detector_rate = rate / 2u;
    size_t min_lag = (size_t)(detector_rate / 1000u);
    if (min_lag < 2u) min_lag = 2u;
    size_t max_lag = (size_t)(detector_rate / 65u);
    if (max_lag > 1023u) max_lag = 1023u;
    printf("{\"voiced\":%d,\"frequencyHz\":%.9g,\"confidence\":%.9g,"
           "\"inputRms\":%.9g,\"decimatedRms\":%.9g,\"minLag\":%zu,\"maxLag\":%zu,",
           voiced, estimate.frequency_hz, estimate.confidence, estimate.rms,
           decimated_rms, min_lag, max_lag);
    print_array("decimated", decimated, 2048u);
    printf(",");
    print_array("difference", difference, max_lag + 1u);
    printf(",");
    print_array("cmnd", cmnd, max_lag + 1u);
    puts("}");
    return 0;
}
