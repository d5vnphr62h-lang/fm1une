#include "fm1_midi_router.h"
#include <assert.h>
static Fm1MidiEvent pop(Fm1MidiRouter*r){Fm1MidiEvent e;assert(fm1_midi_router_pop(r,&e));return e;}
int main(void){
 Fm1MidiRouter r;fm1_midi_router_init(&r);
 assert(sizeof(r.note_owners)==FM1_MIDI_SOURCE_COUNT*FM1_MIDI_CHANNEL_COUNT*(FM1_MIDI_NOTE_COUNT/8u));
 assert(fm1_midi_router_note_on(&r,FM1_MIDI_SOURCE_USB,0u,60u)==1);
 assert(fm1_midi_router_note_on(&r,FM1_MIDI_SOURCE_USB,1u,60u)==1);
 assert(fm1_midi_router_note_on(&r,FM1_MIDI_SOURCE_BLE,0u,60u)==1);
 assert(fm1_midi_router_note_on(&r,FM1_MIDI_SOURCE_USB,0u,60u)==0);
 assert(fm1_midi_router_note_off(&r,FM1_MIDI_SOURCE_USB,0u,60u)==1);
 assert(fm1_midi_router_is_note_owned(&r,FM1_MIDI_SOURCE_USB,1u,60u)==1);
 assert(fm1_midi_router_is_note_owned(&r,FM1_MIDI_SOURCE_BLE,0u,60u)==1);
 assert(fm1_midi_router_release_source_channel(&r,FM1_MIDI_SOURCE_USB,1u)==1u);
 assert(fm1_midi_router_is_note_owned(&r,FM1_MIDI_SOURCE_USB,1u,60u)==0);
 assert(fm1_midi_router_is_note_owned(&r,FM1_MIDI_SOURCE_BLE,0u,60u)==1);
 assert(fm1_midi_router_all_notes_off(&r)==1u);
 /* Disconnect releases all channels for one source, not another source. */
 assert(fm1_midi_router_note_on(&r,FM1_MIDI_SOURCE_USB,4u,62u)==1);
 assert(fm1_midi_router_note_on(&r,FM1_MIDI_SOURCE_USB,5u,63u)==1);
 assert(fm1_midi_router_note_on(&r,FM1_MIDI_SOURCE_BLE,4u,62u)==1);
 assert(fm1_midi_router_release_source_channel(&r,FM1_MIDI_SOURCE_USB,FM1_MIDI_CHANNEL_ALL)==2u);
 assert(fm1_midi_router_is_note_owned(&r,FM1_MIDI_SOURCE_USB,4u,62u)==0);
 assert(fm1_midi_router_is_note_owned(&r,FM1_MIDI_SOURCE_BLE,4u,62u)==1);
 (void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,0x92u,10u);
 (void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,60u,11u);
 assert(fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,100u,12u)==1);
 Fm1MidiEvent e=pop(&r);assert(e.type==FM1_MIDI_EVENT_NOTE_ON&&e.channel==2u&&e.data1==60u);assert(fm1_midi_router_is_note_owned(&r,FM1_MIDI_SOURCE_USB,2u,60u)==1);
 (void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,0x82u,13u);
 (void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,60u,14u);
 assert(fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,0u,15u)==1);
 e=pop(&r);assert(e.type==FM1_MIDI_EVENT_NOTE_OFF&&e.channel==2u);
 (void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_BLE,0xB3u,20u);
 (void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_BLE,123u,21u);
 assert(fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_BLE,0u,22u)==1);
 e=pop(&r);assert(e.type==FM1_MIDI_EVENT_CONTROL_CHANGE&&e.channel==3u&&e.data1==123u);
 Fm1MidiEvent cc={0u,FM1_MIDI_SOURCE_USB,FM1_MIDI_EVENT_CONTROL_CHANGE,0u,1u,2u};
 for(unsigned i=0;i<FM1_MIDI_QUEUE_CAPACITY;i++)assert(fm1_midi_router_push(&r,&cc));
 assert(!fm1_midi_router_push(&r,&cc));assert(r.overflow_resyncs==1u&&r.count==1u);
 e=pop(&r);assert(e.type==FM1_MIDI_EVENT_ALL_NOTES_OFF&&e.source==FM1_MIDI_SOURCE_ALL);
 Fm1MidiEvent disconnect={0u,FM1_MIDI_SOURCE_USB,FM1_MIDI_EVENT_ALL_NOTES_OFF,FM1_MIDI_CHANNEL_ALL,0u,0u};
 assert(fm1_midi_router_push(&r,&disconnect)==1);e=pop(&r);assert(e.type==FM1_MIDI_EVENT_ALL_NOTES_OFF&&e.channel==FM1_MIDI_CHANNEL_ALL);
 assert(!fm1_midi_router_feed(&r,9u,0x90u,0u));
 assert(!fm1_midi_router_disconnect_source(&r,9u,0u));
 return 0;
}
