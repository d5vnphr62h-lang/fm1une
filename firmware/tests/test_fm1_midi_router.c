#include "fm1_midi_router.h"
#include <assert.h>
static Fm1MidiEvent pop(Fm1MidiRouter *r){Fm1MidiEvent e;assert(fm1_midi_router_pop(r,&e)==1);return e;}
int main(void){
 Fm1MidiRouter r;fm1_midi_router_init(&r);
 (void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,0x90u,10u);(void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,60u,11u);assert(fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,100u,12u)==1);
 Fm1MidiEvent e=pop(&r);assert(e.type==FM1_MIDI_EVENT_NOTE_ON&&e.data1==60u&&e.data2==100u&&e.timestamp_us==12u);
 (void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,64u,13u);assert(fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,0u,14u)==1);e=pop(&r);assert(e.type==FM1_MIDI_EVENT_NOTE_OFF&&e.data1==64u);
 (void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_BLE,0xB1u,20u);(void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_BLE,7u,21u);(void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_BLE,0xF8u,22u);(void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_BLE,99u,23u);
 e=pop(&r);assert(e.type==FM1_MIDI_EVENT_CLOCK);e=pop(&r);assert(e.type==FM1_MIDI_EVENT_CONTROL_CHANGE&&e.channel==1u&&e.data1==7u&&e.data2==99u);
 (void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,0xF0u,30u);(void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,1u,31u);(void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,0xF8u,32u);(void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,2u,33u);(void)fm1_midi_router_feed(&r,FM1_MIDI_SOURCE_USB,0xF7u,34u);e=pop(&r);assert(e.type==FM1_MIDI_EVENT_CLOCK&&r.count==0u);
 assert(fm1_midi_router_note_on(&r,FM1_MIDI_SOURCE_USB,60u)==1);assert(fm1_midi_router_note_on(&r,FM1_MIDI_SOURCE_LOCAL,60u)==0);assert(fm1_midi_router_note_off(&r,FM1_MIDI_SOURCE_USB,60u)==0);assert(fm1_midi_router_note_off(&r,FM1_MIDI_SOURCE_LOCAL,60u)==1);assert(fm1_midi_router_all_notes_off(&r)==0u);
 Fm1MidiEvent cc={100u,FM1_MIDI_SOURCE_USB,FM1_MIDI_EVENT_CONTROL_CHANGE,0u,1u,2u};for(unsigned i=0u;i<FM1_MIDI_QUEUE_CAPACITY;i++)assert(fm1_midi_router_push(&r,&cc)==1);assert(fm1_midi_router_push(&r,&cc)==0);assert(r.dropped_events==FM1_MIDI_QUEUE_CAPACITY+1u&&r.overflow_resyncs==1u&&r.count==1u);e=pop(&r);assert(e.type==FM1_MIDI_EVENT_ALL_NOTES_OFF&&e.source==FM1_MIDI_SOURCE_ALL);
 assert(fm1_midi_router_feed(&r,9u,0x90u,0u)==0);cc.source=9u;assert(fm1_midi_router_push(&r,&cc)==0);return 0;
}
