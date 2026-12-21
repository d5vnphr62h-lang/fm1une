#include "fm1_audio_input.h"

#include <assert.h>
#include <stdio.h>

int main(void)
{
    Fm1AudioInput input;
    Fm1AudioFormat format = {48000u, 1u, 128u, 1u};
    fm1_audio_input_init(&input);

    assert(input.state == FM1_AUDIO_STATE_STOPPED);
    assert(!fm1_audio_input_is_live(&input));
    assert(!fm1_audio_input_start(&input));

    assert(!fm1_audio_input_configure(&input, FM1_AUDIO_SOURCE_NONE, &format));
    assert(!fm1_audio_input_configure(&input, FM1_AUDIO_SOURCE_USB_C_MIC, NULL));
    assert(!fm1_audio_input_configure(&input, FM1_AUDIO_SOURCE_PHONE_INPUT,
                                      &(Fm1AudioFormat){0u, 1u, 128u, 1u}));
    assert(!fm1_audio_input_configure(&input, FM1_AUDIO_SOURCE_PHONE_INPUT,
                                      &(Fm1AudioFormat){48000u, 3u, 128u, 1u}));
    /* Failed reconfiguration must leave the last committed session untouched. */
    assert(input.source == FM1_AUDIO_SOURCE_NONE);
    assert(input.generation == 0u);
    assert(input.format.sample_rate_hz == 0u);

    /* The phone microphone is a first-class source; no interface is required. */
    /* Direct FM-1 USB-host capture is reserved until hardware support is proven. */
    assert(!fm1_audio_input_configure(&input, FM1_AUDIO_SOURCE_FM1_USB_HOST,
                                      &format));

    assert(fm1_audio_input_configure(&input, FM1_AUDIO_SOURCE_PHONE_INPUT,
                                     &format));
    assert(input.state == FM1_AUDIO_STATE_READY);
    assert(fm1_audio_input_start(&input));
    assert(fm1_audio_input_is_live(&input));

    /* Reconfiguration while the stream is live is rejected; the callback's
     * session format cannot be changed underneath it. */
    assert(!fm1_audio_input_configure(&input, FM1_AUDIO_SOURCE_USB_C_MIC,
                                      &format));
    assert(fm1_audio_input_is_live(&input));

    uint32_t generation = input.generation;
    fm1_audio_input_stop(&input);
    assert(input.generation == generation + 1u);
    assert(input.state == FM1_AUDIO_STATE_STOPPED);
    assert(fm1_audio_input_configure(&input, FM1_AUDIO_SOURCE_USB_C_MIC,
                                     &format));
    assert(input.generation == generation + 2u);
    assert(input.state == FM1_AUDIO_STATE_READY);
    assert(!fm1_audio_input_is_live(&input));
    Fm1AudioInputSnapshot snapshot;
    assert(fm1_audio_input_make_snapshot(&input, &snapshot));
    assert(snapshot.source == FM1_AUDIO_SOURCE_USB_C_MIC);
    assert(snapshot.state == FM1_AUDIO_STATE_READY);
    assert(snapshot.generation == input.generation);

    assert(fm1_audio_input_start(&input));
    generation = input.generation;
    fm1_audio_input_stop(&input);
    assert(input.state == FM1_AUDIO_STATE_STOPPED);
    assert(input.generation == generation + 1u);

    const uint32_t stopped_generation = input.generation;
    const uint32_t stopped_discontinuities = input.discontinuities;
    fm1_audio_input_mark_discontinuity(&input);
    assert(input.state == FM1_AUDIO_STATE_STOPPED);
    assert(input.generation == stopped_generation + 1u);
    assert(input.discontinuities == stopped_discontinuities + 1u);

    assert(fm1_audio_input_start(&input));
    const uint32_t live_generation = input.generation;
    const uint32_t live_discontinuities = input.discontinuities;
    fm1_audio_input_mark_discontinuity(&input);
    assert(input.state == FM1_AUDIO_STATE_STREAMING);
    assert(input.generation == live_generation + 1u);
    assert(input.discontinuities == live_discontinuities + 1u);
    fm1_audio_input_mark_drop(&input);
    assert(input.discontinuities >= 3u);
    assert(input.dropped_blocks == 1u);

    puts("FM1 audio input tests passed");
    return 0;
}
