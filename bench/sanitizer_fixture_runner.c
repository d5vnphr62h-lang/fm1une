#include "fm1_firmware_runtime.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

static Fm1FirmwareRuntime runtime_state;
static Fm1PitchDetectWorkspace runtime_workspace;
static float direct_difference[2048];
static float direct_cmnd[2048];

int main(int argc, char **argv) {
    if (argc != 6) {
        fprintf(stderr, "usage: sanitizer_fixture_runner raw_f32 sample_count window hop sample_rate\n");
        return 2;
    }
    const size_t count = (size_t)strtoull(argv[2], NULL, 10);
    const size_t window = (size_t)strtoull(argv[3], NULL, 10);
    const size_t hop = (size_t)strtoull(argv[4], NULL, 10);
    const unsigned rate = (unsigned)strtoul(argv[5], NULL, 10);
    if (count == 0 || window < 256 || window > 4096 || hop == 0 ||
        count < window || (rate != 44100u && rate != 48000u)) return 3;

    FILE *fp = fopen(argv[1], "rb");
    if (fp == NULL) return 4;
    float *samples = (float *)malloc(count * sizeof(float));
    if (samples == NULL) { fclose(fp); return 5; }
    if (fread(samples, sizeof(float), count, fp) != count) {
        free(samples); fclose(fp); return 6;
    }
    fclose(fp);
    fm1_fw_runtime_init(&runtime_state, NULL);

    size_t frames = 0, voiced = 0;
    for (size_t start = 0; start + window <= count; start += hop) {
        Fm1PitchEstimate estimate;
        int ok;
        if (window <= 2048u) {
            ok = fm1_fw_runtime_detect_pitch(&runtime_state, &runtime_workspace,
                samples + start, (uint32_t)window, rate, &estimate);
        } else {
            ok = fm1_pitch_detect_yin(samples + start, window, rate,
                direct_difference, direct_cmnd, 2048u, &estimate);
        }
        if (!isfinite(estimate.frequency_hz) || !isfinite(estimate.confidence) ||
            !isfinite(estimate.rms) || estimate.frequency_hz < 0.0f ||
            estimate.confidence < 0.0f || estimate.confidence > 1.0f) {
            fprintf(stderr, "non-finite or out-of-range estimate at frame %zu\n", frames);
            free(samples); return 7;
        }
        if (ok && estimate.voiced) voiced++;

        /* Exercise the independent lag-bounded path under ASan/UBSan too. */
        if (window <= 2048u) {
            ok = fm1_pitch_detect_yin_lag_bounded(samples + start, window, rate,
                runtime_workspace.difference, runtime_workspace.cmnd, 1024u, &estimate);
        } else {
            ok = fm1_pitch_detect_yin_lag_bounded(samples + start, window, rate,
                direct_difference, direct_cmnd, 2048u, &estimate);
        }
        if (!isfinite(estimate.frequency_hz) || !isfinite(estimate.confidence) ||
            !isfinite(estimate.rms) || estimate.frequency_hz < 0.0f ||
            estimate.confidence < 0.0f || estimate.confidence > 1.0f) {
            fprintf(stderr, "lag-bounded estimate invalid at frame %zu\n", frames);
            free(samples); return 9;
        }
        if (ok && estimate.voiced) voiced++;

        if (window == 4096u) {
            ok = fm1_pitch_detect_yin_decimated(samples + start, window, rate,
                runtime_workspace.decimated, 2048u,
                runtime_workspace.difference, runtime_workspace.cmnd, 1024u,
                &estimate);
            if (!isfinite(estimate.frequency_hz) || !isfinite(estimate.confidence) ||
                !isfinite(estimate.rms) || estimate.frequency_hz < 0.0f ||
                estimate.confidence < 0.0f || estimate.confidence > 1.0f) {
                fprintf(stderr, "decimated estimate invalid at frame %zu\n", frames);
                free(samples); return 10;
            }
            if (ok && estimate.voiced) voiced++;
        }
        frames++;
    }
    printf("sanitized fixture frames=%zu voiced=%zu window=%zu rate=%u\n",
        frames, voiced, window, rate);
    free(samples);
    return frames ? 0 : 8;
}
