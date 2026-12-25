#include "fm1_midi_router.h"

#include <stddef.h>
#include <string.h>

static int valid_source(uint8_t source)
{
    return source < FM1_MIDI_SOURCE_COUNT;
}

static int enqueue_raw(Fm1MidiRouter *router, const Fm1MidiEvent *event)
{
    if (router->count >= FM1_MIDI_QUEUE_CAPACITY) return 0;
    router->queue[router->tail] = *event;
    router->tail = (uint8_t)((router->tail + 1u) % FM1_MIDI_QUEUE_CAPACITY);
    router->count++;
    return 1;
}

int fm1_midi_router_push(Fm1MidiRouter *router, const Fm1MidiEvent *event)
{
    if (router == NULL || event == NULL ||
        event->type == FM1_MIDI_EVENT_NONE ||
        (event->source != FM1_MIDI_SOURCE_ALL && !valid_source(event->source)) ||
        event->channel > 15u || event->data1 > 127u || event->data2 > 127u) {
        return 0;
    }
    if (enqueue_raw(router, event)) return 1;

    /* Fail safe: discard stale queued events and force downstream note release. */
    router->dropped_events += (uint32_t)router->count + 1u;
    router->overflow_resyncs++;
    router->head = 0u;
    router->tail = 0u;
    router->count = 0u;
    (void)fm1_midi_router_all_notes_off(router);
    const Fm1MidiEvent panic = {
        0u, FM1_MIDI_SOURCE_ALL, FM1_MIDI_EVENT_ALL_NOTES_OFF, 0u, 0u, 0u
    };
    (void)enqueue_raw(router, &panic);
    return 0;
}

void fm1_midi_router_init(Fm1MidiRouter *router)
{
    if (router != NULL) memset(router, 0, sizeof(*router));
}

int fm1_midi_router_pop(Fm1MidiRouter *router, Fm1MidiEvent *out_event)
{
    if (router == NULL || out_event == NULL || router->count == 0u) return 0;
    *out_event = router->queue[router->head];
    router->head = (uint8_t)((router->head + 1u) % FM1_MIDI_QUEUE_CAPACITY);
    router->count--;
    return 1;
}

static int emit(Fm1MidiRouter *router, uint8_t source, uint8_t type,
                uint8_t channel, uint8_t data1, uint8_t data2,
                uint32_t timestamp_us)
{
    const Fm1MidiEvent event = {
        timestamp_us, source, type, channel, data1, data2
    };
    return fm1_midi_router_push(router, &event);
}

static uint8_t expected_data(uint8_t status)
{
    const uint8_t kind = (uint8_t)(status & 0xF0u);
    return (uint8_t)((kind == 0xC0u || kind == 0xD0u) ? 1u : 2u);
}

static void emit_channel_message(Fm1MidiRouter *router, uint8_t source,
                                 Fm1MidiParser *parser, uint32_t timestamp_us)
{
    const uint8_t status = parser->running_status;
    const uint8_t kind = (uint8_t)(status & 0xF0u);
    const uint8_t channel = (uint8_t)(status & 0x0Fu);
    const uint8_t data1 = parser->data[0];
    const uint8_t data2 = parser->expected_data > 1u ? parser->data[1] : 0u;
    uint8_t type = FM1_MIDI_EVENT_NONE;

    if (kind == 0x80u) {
        type = FM1_MIDI_EVENT_NOTE_OFF;
    } else if (kind == 0x90u) {
        type = data2 == 0u ? FM1_MIDI_EVENT_NOTE_OFF : FM1_MIDI_EVENT_NOTE_ON;
    } else if (kind == 0xB0u) {
        type = FM1_MIDI_EVENT_CONTROL_CHANGE;
    } else if (kind == 0xE0u) {
        type = FM1_MIDI_EVENT_PITCH_BEND;
    }

    if (type != FM1_MIDI_EVENT_NONE) {
        (void)emit(router, source, type, channel, data1, data2, timestamp_us);
    }
}

int fm1_midi_router_feed(Fm1MidiRouter *router, uint8_t source,
                         uint8_t byte, uint32_t timestamp_us)
{
    if (router == NULL || !valid_source(source)) return 0;
    Fm1MidiParser *parser = &router->parsers[source];

    /* Real-time bytes may appear between any two bytes, including SysEx. */
    if (byte >= 0xF8u) {
        uint8_t type = FM1_MIDI_EVENT_NONE;
        if (byte == 0xF8u) type = FM1_MIDI_EVENT_CLOCK;
        else if (byte == 0xFAu) type = FM1_MIDI_EVENT_START;
        else if (byte == 0xFBu) type = FM1_MIDI_EVENT_CONTINUE;
        else if (byte == 0xFCu) type = FM1_MIDI_EVENT_STOP;
        else if (byte == 0xFFu) type = FM1_MIDI_EVENT_ALL_NOTES_OFF;
        if (type == FM1_MIDI_EVENT_NONE) return 0;
        if (type == FM1_MIDI_EVENT_ALL_NOTES_OFF) {
            (void)fm1_midi_router_all_notes_off(router);
        }
        return emit(router, source, type, 0u, 0u, 0u, timestamp_us);
    }

    if ((byte & 0x80u) != 0u) {
        if (byte == 0xF0u) {
            parser->in_sysex = 1u;
            parser->running_status = 0u;
            parser->data_count = 0u;
            parser->expected_data = 0u;
            return 0;
        }
        if (byte == 0xF7u) {
            parser->in_sysex = 0u;
            return 0;
        }
        if (byte >= 0xF0u) {
            parser->running_status = 0u;
            parser->data_count = 0u;
            parser->expected_data = 0u;
            return 0;
        }
        parser->in_sysex = 0u;
        parser->running_status = byte;
        parser->data_count = 0u;
        parser->expected_data = expected_data(byte);
        return 0;
    }

    if (parser->in_sysex != 0u || parser->running_status == 0u) return 0;
    parser->data[parser->data_count++] = byte;
    if (parser->data_count < parser->expected_data) return 0;
    emit_channel_message(router, source, parser, timestamp_us);
    parser->data_count = 0u;
    return 1;
}

int fm1_midi_router_note_on(Fm1MidiRouter *router, uint8_t source, uint8_t note)
{
    if (router == NULL || !valid_source(source) || note > 127u) return 0;
    const uint8_t bit = (uint8_t)(1u << source);
    const uint8_t before = router->note_owners[note];
    router->note_owners[note] = (uint8_t)(before | bit);
    return before == 0u;
}

int fm1_midi_router_note_off(Fm1MidiRouter *router, uint8_t source, uint8_t note)
{
    if (router == NULL || !valid_source(source) || note > 127u) return 0;
    const uint8_t bit = (uint8_t)(1u << source);
    const uint8_t before = router->note_owners[note];
    router->note_owners[note] = (uint8_t)(before & (uint8_t)~bit);
    return before != 0u && router->note_owners[note] == 0u;
}

unsigned fm1_midi_router_all_notes_off(Fm1MidiRouter *router)
{
    if (router == NULL) return 0u;
    unsigned released = 0u;
    for (unsigned note = 0u; note < FM1_MIDI_NOTE_COUNT; ++note) {
        if (router->note_owners[note] != 0u) released++;
        router->note_owners[note] = 0u;
    }
    return released;
}
