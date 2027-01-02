#ifndef FM1_MIDI_ROUTER_H
#define FM1_MIDI_ROUTER_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#define FM1_MIDI_QUEUE_CAPACITY 64u
#define FM1_MIDI_SOURCE_COUNT 3u
#define FM1_MIDI_CHANNEL_COUNT 16u
#define FM1_MIDI_CHANNEL_ALL 255u
#define FM1_MIDI_NOTE_COUNT 128u
typedef enum { FM1_MIDI_SOURCE_USB=0, FM1_MIDI_SOURCE_BLE=1, FM1_MIDI_SOURCE_LOCAL=2, FM1_MIDI_SOURCE_ALL=255 } Fm1MidiSource;
typedef enum { FM1_MIDI_EVENT_NONE=0, FM1_MIDI_EVENT_NOTE_OFF, FM1_MIDI_EVENT_NOTE_ON, FM1_MIDI_EVENT_CONTROL_CHANGE, FM1_MIDI_EVENT_PITCH_BEND, FM1_MIDI_EVENT_CLOCK, FM1_MIDI_EVENT_START, FM1_MIDI_EVENT_CONTINUE, FM1_MIDI_EVENT_STOP, FM1_MIDI_EVENT_ALL_NOTES_OFF } Fm1MidiEventType;
typedef struct { uint32_t timestamp_us; uint8_t source,type,channel,data1,data2; } Fm1MidiEvent;
typedef struct { uint8_t running_status,data[2],data_count,expected_data,in_sysex; } Fm1MidiParser;
typedef struct {
 Fm1MidiEvent queue[FM1_MIDI_QUEUE_CAPACITY];
 uint8_t head,tail,count;
 uint32_t dropped_events,overflow_resyncs;
 /* Explicit ownership identity: source port class + channel + note. */
 uint8_t note_owners[FM1_MIDI_SOURCE_COUNT][FM1_MIDI_CHANNEL_COUNT][FM1_MIDI_NOTE_COUNT / 8u];
 Fm1MidiParser parsers[FM1_MIDI_SOURCE_COUNT];
} Fm1MidiRouter;
/* Router state is single-owner/single-thread confined. Serialize feed, push, pop,
 * disconnect and ownership calls; this API is not an SPSC or ISR-safe queue. */
void fm1_midi_router_init(Fm1MidiRouter *router);
int fm1_midi_router_feed(Fm1MidiRouter *router,uint8_t source,uint8_t byte,uint32_t timestamp_us);
int fm1_midi_router_push(Fm1MidiRouter *router,const Fm1MidiEvent *event);
int fm1_midi_router_pop(Fm1MidiRouter *router,Fm1MidiEvent *out_event);
int fm1_midi_router_note_on(Fm1MidiRouter *router,uint8_t source,uint8_t channel,uint8_t note);
int fm1_midi_router_note_off(Fm1MidiRouter *router,uint8_t source,uint8_t channel,uint8_t note);
unsigned fm1_midi_router_release_source_channel(Fm1MidiRouter *router,uint8_t source,uint8_t channel);
/* Reset one source parser, clear its ownership and enqueue a source-wide
 * ALL_NOTES_OFF event for the firmware runtime. Returns 1 if queued. */
int fm1_midi_router_disconnect_source(Fm1MidiRouter *router,uint8_t source,uint32_t timestamp_us);
unsigned fm1_midi_router_all_notes_off(Fm1MidiRouter *router);
int fm1_midi_router_is_note_owned(const Fm1MidiRouter *router,uint8_t source,uint8_t channel,uint8_t note);
#ifdef __cplusplus
}
#endif
#endif
