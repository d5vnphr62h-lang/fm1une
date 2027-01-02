#include "fm1_midi_router.h"
#include <stddef.h>
#include <string.h>
static int valid_source(uint8_t s){return s<FM1_MIDI_SOURCE_COUNT;}
static int enqueue_raw(Fm1MidiRouter*r,const Fm1MidiEvent*e){
 if(r->count>=FM1_MIDI_QUEUE_CAPACITY)return 0;
 r->queue[r->tail]=*e;r->tail=(uint8_t)((r->tail+1u)%FM1_MIDI_QUEUE_CAPACITY);r->count++;return 1;
}
int fm1_midi_router_push(Fm1MidiRouter*r,const Fm1MidiEvent*e){
 if(!r||!e||e->type==FM1_MIDI_EVENT_NONE||
 (e->source!=FM1_MIDI_SOURCE_ALL&&!valid_source(e->source))||
 (e->channel>15u&&!(e->type==FM1_MIDI_EVENT_ALL_NOTES_OFF&&e->channel==FM1_MIDI_CHANNEL_ALL))||e->data1>127u||e->data2>127u)return 0;
 if(enqueue_raw(r,e))return 1;
 r->dropped_events+=(uint32_t)r->count+1u;r->overflow_resyncs++;
 r->head=0u;r->tail=0u;r->count=0u;
 (void)fm1_midi_router_all_notes_off(r);
 const Fm1MidiEvent panic={0u,FM1_MIDI_SOURCE_ALL,FM1_MIDI_EVENT_ALL_NOTES_OFF,0u,0u,0u};
 (void)enqueue_raw(r,&panic);return 0;
}
void fm1_midi_router_init(Fm1MidiRouter*r){if(r)memset(r,0,sizeof(*r));}
int fm1_midi_router_pop(Fm1MidiRouter*r,Fm1MidiEvent*out){
 if(!r||!out||!r->count)return 0;
 *out=r->queue[r->head];r->head=(uint8_t)((r->head+1u)%FM1_MIDI_QUEUE_CAPACITY);r->count--;return 1;
}
static int emit(Fm1MidiRouter*r,uint8_t s,uint8_t t,uint8_t ch,uint8_t a,uint8_t b,uint32_t ts){
 const Fm1MidiEvent e={ts,s,t,ch,a,b};return fm1_midi_router_push(r,&e);
}
static uint8_t expected_data(uint8_t s){uint8_t k=(uint8_t)(s&0xF0u);return (uint8_t)((k==0xC0u||k==0xD0u)?1u:2u);}
static void emit_channel(Fm1MidiRouter*r,uint8_t source,Fm1MidiParser*p,uint32_t ts){
 uint8_t status=p->running_status,kind=(uint8_t)(status&0xF0u),ch=(uint8_t)(status&15u);
 uint8_t a=p->data[0],b=p->expected_data>1u?p->data[1]:0u,t=FM1_MIDI_EVENT_NONE;
 if(kind==0x80u)t=FM1_MIDI_EVENT_NOTE_OFF;
 else if(kind==0x90u)t=b?FM1_MIDI_EVENT_NOTE_ON:FM1_MIDI_EVENT_NOTE_OFF;
 else if(kind==0xB0u)t=FM1_MIDI_EVENT_CONTROL_CHANGE;
 else if(kind==0xE0u)t=FM1_MIDI_EVENT_PITCH_BEND;
 if(t==FM1_MIDI_EVENT_NOTE_ON)(void)fm1_midi_router_note_on(r,source,ch,a);
 else if(t==FM1_MIDI_EVENT_NOTE_OFF)(void)fm1_midi_router_note_off(r,source,ch,a);
 else if(t==FM1_MIDI_EVENT_CONTROL_CHANGE&&(a==120u||a==123u))(void)fm1_midi_router_release_source_channel(r,source,ch);
 if(t!=FM1_MIDI_EVENT_NONE)(void)emit(r,source,t,ch,a,b,ts);
}
int fm1_midi_router_feed(Fm1MidiRouter*r,uint8_t source,uint8_t byte,uint32_t ts){
 if(!r||!valid_source(source))return 0;
 Fm1MidiParser*p=&r->parsers[source];
 if(byte>=0xF8u){
  uint8_t t=FM1_MIDI_EVENT_NONE;
  if(byte==0xF8u)t=FM1_MIDI_EVENT_CLOCK;else if(byte==0xFAu)t=FM1_MIDI_EVENT_START;
  else if(byte==0xFBu)t=FM1_MIDI_EVENT_CONTINUE;else if(byte==0xFCu)t=FM1_MIDI_EVENT_STOP;
  else if(byte==0xFFu)t=FM1_MIDI_EVENT_ALL_NOTES_OFF;
  if(t==FM1_MIDI_EVENT_NONE)return 0;
  if(t==FM1_MIDI_EVENT_ALL_NOTES_OFF){(void)fm1_midi_router_all_notes_off(r);return emit(r,FM1_MIDI_SOURCE_ALL,t,0u,0u,0u,ts);}
  return emit(r,source,t,0u,0u,0u,ts);
 }
 if(byte&0x80u){
  if(byte==0xF0u){p->in_sysex=1u;p->running_status=0u;p->data_count=0u;p->expected_data=0u;return 0;}
  if(byte==0xF7u){p->in_sysex=0u;return 0;}
  if(byte>=0xF0u){p->running_status=0u;p->data_count=0u;p->expected_data=0u;return 0;}
  p->in_sysex=0u;p->running_status=byte;p->data_count=0u;p->expected_data=expected_data(byte);return 0;
 }
 if(p->in_sysex||!p->running_status)return 0;
 p->data[p->data_count++]=byte;if(p->data_count<p->expected_data)return 0;
 emit_channel(r,source,p,ts);p->data_count=0u;return 1;
}
int fm1_midi_router_note_on(Fm1MidiRouter*r,uint8_t s,uint8_t ch,uint8_t n){
 if(!r||!valid_source(s)||ch>15u||n>127u)return 0;
 uint8_t *slot=&r->note_owners[s][ch][n>>3u];uint8_t bit=(uint8_t)(1u<<(n&7u));uint8_t was=(uint8_t)(*slot&bit);*slot|=bit;return was==0u;
}
int fm1_midi_router_note_off(Fm1MidiRouter*r,uint8_t s,uint8_t ch,uint8_t n){
 if(!r||!valid_source(s)||ch>15u||n>127u)return 0;
 uint8_t *slot=&r->note_owners[s][ch][n>>3u];uint8_t bit=(uint8_t)(1u<<(n&7u));uint8_t was=(uint8_t)(*slot&bit);*slot&=(uint8_t)~bit;return was!=0u;
}
unsigned fm1_midi_router_release_source_channel(Fm1MidiRouter*r,uint8_t s,uint8_t ch){
 if(!r)return 0u;
 unsigned released=0u;
 for(unsigned si=0;si<FM1_MIDI_SOURCE_COUNT;si++){
  if(s!=FM1_MIDI_SOURCE_ALL&&s!=si)continue;
  for(unsigned ci=0;ci<FM1_MIDI_CHANNEL_COUNT;ci++){
   if(ch!=FM1_MIDI_CHANNEL_ALL&&ch!=ci)continue;
   for(unsigned n=0;n<FM1_MIDI_NOTE_COUNT;n++){uint8_t *slot=&r->note_owners[si][ci][n>>3u];uint8_t bit=(uint8_t)(1u<<(n&7u));if((*slot&bit)!=0u){*slot&=(uint8_t)~bit;released++;}}
  }
 }
 return released;
}
unsigned fm1_midi_router_all_notes_off(Fm1MidiRouter*r){return fm1_midi_router_release_source_channel(r,FM1_MIDI_SOURCE_ALL,FM1_MIDI_CHANNEL_ALL);}
int fm1_midi_router_disconnect_source(Fm1MidiRouter*r,uint8_t source,uint32_t ts){
 if(!r||!valid_source(source))return 0;
 memset(&r->parsers[source],0,sizeof(r->parsers[source]));
 (void)fm1_midi_router_release_source_channel(r,source,FM1_MIDI_CHANNEL_ALL);
 const Fm1MidiEvent event={ts,source,FM1_MIDI_EVENT_ALL_NOTES_OFF,FM1_MIDI_CHANNEL_ALL,0u,0u};
 return fm1_midi_router_push(r,&event);
}
int fm1_midi_router_is_note_owned(const Fm1MidiRouter*r,uint8_t s,uint8_t ch,uint8_t n){if(!r||!valid_source(s)||ch>15u||n>127u)return 0;return(r->note_owners[s][ch][n>>3u]&(uint8_t)(1u<<(n&7u)))!=0u;}
