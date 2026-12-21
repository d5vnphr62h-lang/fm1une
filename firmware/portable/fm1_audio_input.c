#include "fm1_audio_input.h"

#include <string.h>

static int source_is_valid(Fm1AudioSource source)
{
    return source >= FM1_AUDIO_SOURCE_PHONE_INPUT &&
           source <= FM1_AUDIO_SOURCE_FILE_TEST &&
           source != FM1_AUDIO_SOURCE_FM1_USB_HOST;
}

static int format_is_valid(const Fm1AudioFormat *format)
{
    return format != NULL &&
           format->sample_rate_hz != 0u &&
           (format->channels == 1u || format->channels == 2u) &&
           format->frames_per_block != 0u &&
           format->float32_interleaved == 1u;
}

void fm1_audio_input_init(Fm1AudioInput *input)
{
    if (input == NULL) return;
    memset(input, 0, sizeof(*input));
    input->state = FM1_AUDIO_STATE_STOPPED;
}

int fm1_audio_input_configure(Fm1AudioInput *input,
                              Fm1AudioSource source,
                              const Fm1AudioFormat *format)
{
    if (input == NULL || input->state == FM1_AUDIO_STATE_STREAMING ||
        !source_is_valid(source) || !format_is_valid(format)) {
        return 0;
    }

    /* A new source or format is a new session. Old queued blocks must be
     * discarded by the platform adapter when it observes this generation. */
    if (input->source != source ||
        input->format.sample_rate_hz != format->sample_rate_hz ||
        input->format.channels != format->channels ||
        input->format.frames_per_block != format->frames_per_block ||
        input->format.float32_interleaved != format->float32_interleaved) {
        input->generation++;
        input->discontinuities++;
    }

    input->source = source;
    input->format = *format;
    input->state = FM1_AUDIO_STATE_READY;
    return 1;
}

int fm1_audio_input_start(Fm1AudioInput *input)
{
    if (input == NULL || input->source == FM1_AUDIO_SOURCE_NONE ||
        input->state == FM1_AUDIO_STATE_UNAVAILABLE ||
        input->state == FM1_AUDIO_STATE_ERROR ||
        !format_is_valid(&input->format)) {
        return 0;
    }
    input->state = FM1_AUDIO_STATE_STREAMING;
    return 1;
}

void fm1_audio_input_stop(Fm1AudioInput *input)
{
    if (input == NULL) return;
    if (input->state == FM1_AUDIO_STATE_STREAMING) {
        input->generation++;
        input->discontinuities++;
    }
    input->state = FM1_AUDIO_STATE_STOPPED;
}

void fm1_audio_input_mark_discontinuity(Fm1AudioInput *input)
{
    if (input == NULL) return;
    input->generation++;
    input->discontinuities++;
}

void fm1_audio_input_mark_drop(Fm1AudioInput *input)
{
    if (input == NULL) return;
    input->dropped_blocks++;
}

int fm1_audio_input_is_live(const Fm1AudioInput *input)
{
    return input != NULL &&
           input->state == FM1_AUDIO_STATE_STREAMING &&
           input->source != FM1_AUDIO_SOURCE_NONE;
}

int fm1_audio_input_make_snapshot(const Fm1AudioInput *input,
                                  Fm1AudioInputSnapshot *snapshot)
{
    if (input == NULL || snapshot == NULL) return 0;
    snapshot->source = input->source;
    snapshot->state = input->state;
    snapshot->format = input->format;
    snapshot->generation = input->generation;
    return 1;
}
