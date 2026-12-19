#include "fm1_midi_router.h"
#include <stddef.h>
#include <string.h>
static int valid_source(uint8_t source){return source<FM1_MIDI_SOURCE_COUNT;}
static int enqueue_raw(Fm1MidiRouter *r,const Fm1MidiEvent *e){if(r->count>=FM1_MIDI_QUEUE_CAPACITY)return 0;r->queue[r->tail]=*e;r->tail=(uint8_t)((r->tail+1u)%FM1_MIDI_QUEUE_CAPACITY);r->count++;return 1;}
int fm1_midi_router_push(Fm1MidiRouter *r,const Fm1MidiEvent *e){
 if(!r||!e||e->type==FM1_MIDI_EVENT_NONE||(e->source!=FM1_MIDI_SOURCE_ALL&&!valid_source(e->source))||e->channel>15u||e->data1>127u||e->data2>127u)return 0;
 if(enqueue_raw(r,e))return 1;
 r->dropped_events++;r->overflow_resyncs++;r->head=0u;r->tail=0u;r->count=0u;(void)fm1_midi_router_all_notes_off(r);
 Fm1MidiEvent panic={0u,FM1_MIDI_SOURCE_ALL,FM1_MIDI_EVENT_ALL_NOTES_OFF,0u,0u,0u};(void)enqueue_raw(r,&panic);return 0;
}
void fm1_midi_router_init(Fm1MidiRouter *r){if(r)memset(r,0,sizeof(*r));}
int fm1_midi_router_pop(Fm1MidiRouter *r,Fm1MidiEvent *out){if(!r||!out||r->count==0u)return 0;*out=r->queue[r->head];r->head=(uint8_t)((r->head+1u)%FM1_MIDI_QUEUE_CAPACITY);r->count--;return 1;}
static int emit(Fm1MidiRouter *r,uint8_t s,uint8_t t,uint8_t c,uint8_t a,uint8_t b,uint32_t ts){Fm1MidiEvent e={ts,s,t,c,a,b};return fm1_midi_router_push(r,&e);}
static uint8_t expected_data(uint8_t s){uint8_t k=(uint8_t)(s&0xF0u);return (uint8_t)((k==0xC0u||k==0xD0u)?1u:2u);}
static void emit_channel(Fm1MidiRouter *r,uint8_t s,Fm1MidiParser *p,uint32_t ts){
 uint8_t st=p->running_status,k=(uint8_t)(st&0xF0u),ch=(uint8_t)(st&0x0Fu),a=p->data[0],b=p->expected_data>1u?p->data[1]:0u,t=FM1_MIDI_EVENT_NONE;
 if(k==0x80u)t=FM1_MIDI_EVENT_NOTE_OFF;else if(k==0x90u)t=b==0u?FM1_MIDI_EVENT_NOTE_OFF:FM1_MIDI_EVENT_NOTE_ON;else if(k==0xB0u)t=FM1_MIDI_EVENT_CONTROL_CHANGE;else if(k==0xE0u)t=FM1_MIDI_EVENT_PITCH_BEND;
 if(t!=FM1_MIDI_EVENT_NONE)(void)emit(r,s,t,ch,a,b,ts);
}
int fm1_midi_router_feed(Fm1MidiRouter *r,uint8_t s,uint8_t b,uint32_t ts){
 if(!r||!valid_source(s))return 0;Fm1MidiParser *p=&r->parsers[s];
 if(b>=0xF8u){uint8_t t=FM1_MIDI_EVENT_NONE;if(b==0xF8u)t=FM1_MIDI_EVENT_CLOCK;else if(b==0xFAu)t=FM1_MIDI_EVENT_START;else if(b==0xFBu)t=FM1_MIDI_EVENT_CONTINUE;else if(b==0xFCu)t=FM1_MIDI_EVENT_STOP;else if(b==0xFFu)t=FM1_MIDI_EVENT_ALL_NOTES_OFF;if(t==FM1_MIDI_EVENT_NONE)return 0;if(t==FM1_MIDI_EVENT_ALL_NOTES_OFF)(void)fm1_midi_router_all_notes_off(r);return emit(r,s,t,0u,0u,0u,ts);}
 if(b&0x80u){if(b==0xF0u){p->in_sysex=1u;p->running_status=0u;p->data_count=0u;p->expected_data=0u;return 0;}if(b==0xF7u){p->in_sysex=0u;return 0;}if(b>=0xF0u){p->running_status=0u;p->data_count=0u;p->expected_data=0u;return 0;}p->in_sysex=0u;p->running_status=b;p->data_count=0u;p->expected_data=expected_data(b);return 0;}
 if(p->in_sysex||p->running_status==0u)return 0;p->data[p->data_count++]=b;if(p->data_count<p->expected_data)return 0;emit_channel(r,s,p,ts);p->data_count=0u;return 1;
}
int fm1_midi_router_note_on(Fm1MidiRouter *r,uint8_t s,uint8_t n){if(!r||!valid_source(s)||n>127u)return 0;uint8_t bit=(uint8_t)(1u<<s),before=r->note_owners[n];r->note_owners[n]=(uint8_t)(before|bit);return before==0u;}
int fm1_midi_router_note_off(Fm1MidiRouter *r,uint8_t s,uint8_t n){if(!r||!valid_source(s)||n>127u)return 0;uint8_t bit=(uint8_t)(1u<<s),before=r->note_owners[n];r->note_owners[n]=(uint8_t)(before&(uint8_t)~bit);return before!=0u&&r->note_owners[n]==0u;}
unsigned fm1_midi_router_all_notes_off(Fm1MidiRouter *r){if(!r)return 0u;unsigned released=0u;for(unsigned n=0u;n<FM1_MIDI_NOTE_COUNT;n++){if(r->note_owners[n])released++;r->note_owners[n]=0u;}return released;}
