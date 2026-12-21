#ifndef FM1_AUDIO_INPUT_H
#define FM1_AUDIO_INPUT_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    FM1_AUDIO_SOURCE_NONE = 0,
    FM1_AUDIO_SOURCE_PHONE_INPUT = 1,
    FM1_AUDIO_SOURCE_USB_C_MIC = 2,
    FM1_AUDIO_SOURCE_USB_AUDIO_IF = 3,
    FM1_AUDIO_SOURCE_FM1_USB_HOST = 4,
    FM1_AUDIO_SOURCE_FILE_TEST = 5
} Fm1AudioSource;

typedef enum {
    FM1_AUDIO_STATE_STOPPED = 0,
    FM1_AUDIO_STATE_READY = 1,
    FM1_AUDIO_STATE_STREAMING = 2,
    FM1_AUDIO_STATE_UNAVAILABLE = 3,
    FM1_AUDIO_STATE_ERROR = 4
} Fm1AudioState;

typedef struct {
    uint32_t sample_rate_hz;
    uint16_t channels;
    uint16_t frames_per_block;
    uint8_t float32_interleaved;
} Fm1AudioFormat;

typedef struct {
    Fm1AudioSource source;
    Fm1AudioState state;
    Fm1AudioFormat format;
    uint32_t generation;
} Fm1AudioInputSnapshot;

typedef struct {
    Fm1AudioSource source;
    Fm1AudioState state;
    Fm1AudioFormat format;
    uint32_t generation;
    uint32_t discontinuities;
    uint32_t dropped_blocks;
} Fm1AudioInput;

/* Control-plane session model only; this struct is NOT thread-safe.
 * The owner must serialize init/configure/start/stop and telemetry mutations.
 * Do not mutate it from UI while the realtime callback reads it. Publish an
 * immutable per-session snapshot to the audio thread at a block boundary.
 *
 * Counters are cumulative diagnostics and are not reset by configure().
 * FM1_USB_HOST is reserved/unvalidated and configure() rejects it until the
 * exact FM-1 board/SDK audio-input capability is demonstrated. */
void fm1_audio_input_init(Fm1AudioInput *input);
int fm1_audio_input_configure(Fm1AudioInput *input,
                              Fm1AudioSource source,
                              const Fm1AudioFormat *format);
int fm1_audio_input_start(Fm1AudioInput *input);
void fm1_audio_input_stop(Fm1AudioInput *input);
void fm1_audio_input_mark_discontinuity(Fm1AudioInput *input);
void fm1_audio_input_mark_drop(Fm1AudioInput *input);
int fm1_audio_input_is_live(const Fm1AudioInput *input);
/* Copy a stable control-plane snapshot while the caller serializes mutations.
 * The realtime callback receives/owns the immutable snapshot; it must not read
 * the mutable Fm1AudioInput control object directly. */
int fm1_audio_input_make_snapshot(const Fm1AudioInput *input,
                                  Fm1AudioInputSnapshot *snapshot);

#ifdef __cplusplus
}
#endif

#endif
