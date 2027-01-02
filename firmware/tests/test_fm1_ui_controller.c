#include "fm1_ui_controller.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

static const Fm1UiParameterDescriptor params[] = {
 {FM1_UI_PARAM_ROOT,0,11,0,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_SCALE,0,2,0,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_RETUNE,0,127,24,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_FLEX,0,127,48,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_HUMANIZE,0,127,12,1,FM1_UI_AVAIL_HOST_ONLY},
 {FM1_UI_PARAM_VIBRATO,0,127,0,1,FM1_UI_AVAIL_HOST_ONLY},
 {FM1_UI_PARAM_INPUT_GAIN,0,127,96,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_OUTPUT_LEVEL,0,127,100,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_GATE_THRESHOLD,0,127,24,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_COMP_THRESHOLD,0,127,76,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_COMP_RATIO,0,127,24,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_COMP_MAKEUP,0,127,0,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_EQ_HIGHPASS,0,127,24,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_EQ_LOWMID,0,127,64,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_EQ_PRESENCE,0,127,64,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_EQ_AIR,0,127,0,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_SEQ_BPM,0,127,50,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_SEQ_SWING,0,127,14,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_SEQ_LENGTH,0,127,127,1,FM1_UI_AVAIL_SUPPORTED},
 {FM1_UI_PARAM_SEQ_LOOP,0,127,127,1,FM1_UI_AVAIL_SUPPORTED}
};
#define N FM1_UI_NO_PARAMETER
static const Fm1UiPageDescriptor pages[] = {
 {FM1_UI_PAGE_HOME,{FM1_UI_PARAM_INPUT_GAIN,FM1_UI_PARAM_OUTPUT_LEVEL,FM1_UI_PARAM_RETUNE,FM1_UI_PARAM_FLEX}},
 {FM1_UI_PAGE_PITCH,{FM1_UI_PARAM_RETUNE,FM1_UI_PARAM_FLEX,FM1_UI_PARAM_HUMANIZE,FM1_UI_PARAM_VIBRATO}},
 {FM1_UI_PAGE_INPUT,{FM1_UI_PARAM_INPUT_GAIN,FM1_UI_PARAM_OUTPUT_LEVEL,N,N}},
 {FM1_UI_PAGE_ENV,{FM1_UI_PARAM_GATE_THRESHOLD,FM1_UI_PARAM_COMP_THRESHOLD,FM1_UI_PARAM_COMP_RATIO,FM1_UI_PARAM_COMP_MAKEUP}},
 {FM1_UI_PAGE_EQ,{FM1_UI_PARAM_EQ_HIGHPASS,FM1_UI_PARAM_EQ_LOWMID,FM1_UI_PARAM_EQ_PRESENCE,FM1_UI_PARAM_EQ_AIR}},
 {FM1_UI_PAGE_FX,{N,N,N,N}},
 {FM1_UI_PAGE_ECHO,{N,N,N,N}},
 {FM1_UI_PAGE_SCALE,{FM1_UI_PARAM_ROOT,FM1_UI_PARAM_SCALE,FM1_UI_PARAM_RETUNE,FM1_UI_PARAM_FLEX}},
 {FM1_UI_PAGE_MIDI,{N,N,N,N}},
 {FM1_UI_PAGE_ARP,{N,N,N,N}},
 {FM1_UI_PAGE_SEQ,{FM1_UI_PARAM_SEQ_BPM,FM1_UI_PARAM_SEQ_SWING,FM1_UI_PARAM_SEQ_LENGTH,FM1_UI_PARAM_SEQ_LOOP}}
};
static const Fm1UiRegistry registry={pages,11u,params,20u,1u,1u,1u,1u,0u,3u};
static int send_event(Fm1UiController*c,uint32_t*seq,uint32_t gen,uint8_t kind,uint8_t page,uint8_t knob,int32_t delta,int32_t value,Fm1UiAction*a){
 Fm1UiEvent e;memset(&e,0,sizeof(e));e.kind=kind;e.page=page;e.knob_index=knob;e.delta=delta;e.value=value;e.sequence=++*seq;e.source_generation=gen;return fm1_ui_controller_handle(c,&e,a);
}
static int send_result(Fm1UiController*c,uint32_t*seq,uint32_t gen,uint32_t token,uint8_t result,uint16_t error){
 Fm1UiEvent e;memset(&e,0,sizeof(e));e.kind=FM1_UI_EVENT_SERVICE_RESULT;e.sequence=++*seq;e.source_generation=gen;e.token=token;e.result=result;e.error_code=error;Fm1UiAction a;return fm1_ui_controller_handle(c,&e,&a);
}
static int send_result_snapshot(Fm1UiController*c,uint32_t*seq,uint32_t gen,uint32_t token,uint8_t result,uint16_t error,const int32_t*values,uint8_t count){
 Fm1UiEvent e;memset(&e,0,sizeof(e));e.kind=FM1_UI_EVENT_SERVICE_RESULT;e.sequence=++*seq;e.source_generation=gen;e.token=token;e.result=result;e.error_code=error;e.snapshot_values=values;e.snapshot_count=count;Fm1UiAction a;return fm1_ui_controller_handle(c,&e,&a);
}
int main(void){
 Fm1UiController c;Fm1UiAction a;uint32_t seq=0u,gen=1u;
 assert(fm1_ui_controller_init(&c,&registry));
 assert(c.state.page==FM1_UI_PAGE_HOME&&c.state.overlay==FM1_UI_OVERLAY_NONE);
 assert(c.state.select_context==FM1_UI_SELECT_PARAMETER_FOCUS&&c.state.dirty==0u);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PAGE_ACTIVATE,FM1_UI_PAGE_PITCH,0u,0,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_ROTATE,0u,0u,1,0,&a));
 assert(c.state.focused_knob==1u);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
 assert(c.state.select_context==FM1_UI_SELECT_PARAMETER_EDIT);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_KNOB_DELTA,0u,0u,2,0,&a));
 assert(a.kind==FM1_UI_ACTION_NONE);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_KNOB_DELTA,0u,1u,2,0,&a));
 assert(a.kind==FM1_UI_ACTION_PARAMETER_SET&&a.parameter_id==FM1_UI_PARAM_FLEX&&a.value==50);
 assert(c.state.parameter_values[3]==48);
 uint32_t token=a.token;
 assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_ACCEPTED,0u));
 assert(c.state.pending_action==FM1_UI_ACTION_PARAMETER_SET&&c.state.parameter_values[3]==48);
 assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));
 assert(c.state.parameter_values[3]==50&&c.state.dirty==1u);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
 assert(c.state.select_context==FM1_UI_SELECT_PARAMETER_FOCUS);

 /* Unsupported parameter and unassigned slots never generate PARAMETER_SET. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_ROTATE,0u,0u,1,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_SHOW_UNAVAILABLE);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PAGE_ACTIVATE,FM1_UI_PAGE_INPUT,0u,0,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_ROTATE,0u,0u,2,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_SHOW_UNAVAILABLE);
 assert(c.state.select_context==FM1_UI_SELECT_PARAMETER_FOCUS);

 /* The 16 FX/ECHO/MIDI/ARP C slots are intentionally unbound and unavailable. */
 assert(pages[0].knobs[0]==FM1_UI_PARAM_INPUT_GAIN);
 assert(pages[0].knobs[1]==FM1_UI_PARAM_OUTPUT_LEVEL);
 assert(pages[0].knobs[2]==FM1_UI_PARAM_RETUNE);
 assert(pages[0].knobs[3]==FM1_UI_PARAM_FLEX);
 assert(pages[2].knobs[0]==FM1_UI_PARAM_INPUT_GAIN);
 assert(pages[2].knobs[1]==FM1_UI_PARAM_OUTPUT_LEVEL);
 assert(pages[2].knobs[2]==N&&pages[2].knobs[3]==N);
 const uint8_t unimplemented_pages[]={FM1_UI_PAGE_FX,FM1_UI_PAGE_ECHO,FM1_UI_PAGE_MIDI,FM1_UI_PAGE_ARP};
 for(unsigned p=0u;p<sizeof(unimplemented_pages)/sizeof(unimplemented_pages[0]);p++){
  assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PAGE_ACTIVATE,unimplemented_pages[p],0u,0,0,&a));
  for(unsigned k=0u;k<FM1_UI_KNOB_COUNT;k++){
   if(k>0u)assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_ROTATE,0u,0u,1,0,&a));
   assert(c.state.focused_knob==k);
   assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
   assert(a.kind==FM1_UI_ACTION_SHOW_UNAVAILABLE);
   assert(c.state.select_context==FM1_UI_SELECT_PARAMETER_FOCUS);
  }
 }
 c.state.focused_knob=0u;
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PAGE_ACTIVATE,FM1_UI_PAGE_HOME,0u,0,0,&a));

 /* Dirty preset load requires explicit confirmation; cancel preserves dirty state. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PRESETS_PRESS,0u,0u,0,0,&a));
 assert(c.state.overlay==FM1_UI_OVERLAY_PRESETS&&c.state.list_cursor==c.state.selected_preset);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
 assert(c.state.select_context==FM1_UI_SELECT_ACTION_CONFIRM&&a.kind==FM1_UI_ACTION_NONE);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_CONFIRM_CANCEL,0u,0u,0,0,&a));
 assert(c.state.dirty==1u&&c.state.select_context==FM1_UI_SELECT_LIST_CURSOR);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_CONFIRM_ACCEPT,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_PRESET_LOAD&&a.slot==0u);
 token=a.token;
 assert(!send_result(&c,&seq,gen,token+1u,FM1_UI_RESULT_COMPLETED,0u));
 assert(c.state.pending_action==FM1_UI_ACTION_PRESET_LOAD);
 assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_REJECTED,77u));
 assert(c.state.dirty==1u&&c.state.last_error==77u&&c.state.overlay==FM1_UI_OVERLAY_PRESETS);

 /* Clean load is immediate; confirmed completion closes overlay and clears dirty. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_CONFIRM_CANCEL,0u,0u,0,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_HOME,0u,0u,0,0,&a));
 assert(c.state.dirty==1u&&c.state.overlay==FM1_UI_OVERLAY_NONE);
 /* Load a clean state by completing a valid load. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PRESETS_PRESS,0u,0u,0,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
 assert(c.state.select_context==FM1_UI_SELECT_ACTION_CONFIRM&&a.kind==FM1_UI_ACTION_NONE);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_CONFIRM_ACCEPT,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_PRESET_LOAD);
 token=a.token;
 assert(!send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));
 assert(c.state.pending_action==FM1_UI_ACTION_PRESET_LOAD);
 int32_t loaded_values[20];
 for(unsigned i=0u;i<20u;i++)loaded_values[i]=params[i].default_value;
 loaded_values[3]=42;loaded_values[7]=90;
 int32_t invalid_values[20];memcpy(invalid_values,loaded_values,sizeof(loaded_values));invalid_values[7]=200;
 assert(!send_result_snapshot(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u,invalid_values,20u));
 assert(c.state.pending_action==FM1_UI_ACTION_PRESET_LOAD);
 assert(send_result_snapshot(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u,loaded_values,20u));
 assert(c.state.dirty==0u&&c.state.overlay==FM1_UI_OVERLAY_NONE);
 assert(c.state.parameter_values[3]==42&&c.state.parameter_values[7]==90);

 /* Factory slots cannot be saved; user slots require a second confirmation. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SAVE_PRESS,0u,0u,0,0,&a));
 assert(c.state.list_cursor==12u);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PRESETS_ROTATE,0u,0u,-1,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_SHOW_UNAVAILABLE);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PRESETS_ROTATE,0u,0u,1,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
 assert(c.state.select_context==FM1_UI_SELECT_ACTION_CONFIRM&&a.kind==FM1_UI_ACTION_NONE);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_CONFIRM_ACCEPT,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_PRESET_SAVE&&a.slot==12u);
 token=a.token;assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));
 assert(c.state.dirty==0u&&c.state.selected_preset==12u&&c.state.overlay==FM1_UI_OVERLAY_NONE);

 /* Clean preset load is immediate and still requires the resulting snapshot. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PRESETS_PRESS,0u,0u,0,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PRESETS_ROTATE,0u,0u,1,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_SELECT_PRESS,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_PRESET_LOAD&&a.slot==13u);
 int32_t clean_values[20];
 for(unsigned i=0u;i<20u;i++)clean_values[i]=params[i].default_value;
 clean_values[7]=80;
 token=a.token;
 assert(send_result_snapshot(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u,clean_values,20u));
 assert(c.state.selected_preset==13u&&c.state.parameter_values[7]==80);

 /* Global controls remain page-independent and update confirmed state only on ACK. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PAGE_ACTIVATE,FM1_UI_PAGE_EQ,0u,0,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_MASTER_DELTA,0u,0u,1,0,&a));
 assert(a.kind==FM1_UI_ACTION_PARAMETER_SET&&a.parameter_id==FM1_UI_PARAM_OUTPUT_LEVEL&&a.value==81);
 token=a.token;assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));
 assert(c.state.parameter_values[7]==81&&c.state.page==FM1_UI_PAGE_EQ);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_OCTAVE_DELTA,0u,0u,99,0,&a));
 assert(a.kind==FM1_UI_ACTION_OCTAVE_SET&&a.value==2);
 token=a.token;assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));assert(c.state.octave_shift==2);

 /* Algorithm, transport and recording are capability-gated service actions. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_ALGORITHM_ROTATE,0u,0u,1,0,&a));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_ALGORITHM_PRESS,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_ALGORITHM_SELECT&&a.algorithm==1u);
 token=a.token;assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PLAY_STOP_PRESS,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_PLAY);token=a.token;assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));
 assert(c.state.transport_running==1u);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PLAY_STOP_PRESS,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_STOP);token=a.token;assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_REC_PRESS,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_RECORD_START);token=a.token;assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));
 assert(c.state.recording==1u);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_MIDI_ENDPOINT_SELECT,0u,0u,0,1,&a));
 assert(a.kind==FM1_UI_ACTION_SHOW_UNAVAILABLE);

 /* Page navigation remains available while a service request is pending. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_MASTER_DELTA,0u,0u,1,0,&a));
 token=a.token;
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_PAGE_ACTIVATE,FM1_UI_PAGE_PITCH,0u,0,0,&a));
 assert(c.state.page==FM1_UI_PAGE_PITCH&&c.state.pending_action==FM1_UI_ACTION_PARAMETER_SET);
 assert(send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));
 assert(c.state.page==FM1_UI_PAGE_PITCH&&c.state.pending_action==FM1_UI_ACTION_NONE);

 /* HELP/HOME lifecycle and 27 musical keys never become UI actions. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_HELP_PRESS,0u,0u,0,0,&a));
 assert(c.state.overlay==FM1_UI_OVERLAY_HELP&&c.state.page==FM1_UI_PAGE_PITCH);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_MUSICAL_KEY,0u,0u,0,0,&a));
 assert(a.kind==FM1_UI_ACTION_NONE&&c.state.overlay==FM1_UI_OVERLAY_HELP);
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_HOME,0u,0u,0,0,&a));
 assert(c.state.page==FM1_UI_PAGE_HOME&&c.state.overlay==FM1_UI_OVERLAY_NONE);

 /* A reconnect generation invalidates pending work; stale generation/sequence is rejected. */
 assert(send_event(&c,&seq,gen,FM1_UI_EVENT_MASTER_DELTA,0u,0u,1,0,&a));
 token=a.token;
 assert(send_event(&c,&seq,gen+1u,FM1_UI_EVENT_MUSICAL_KEY,0u,0u,0,0,&a));
 assert(c.state.pending_action==FM1_UI_ACTION_NONE&&c.state.source_generation==gen+1u);
 assert(c.state.recording==0u&&c.state.transport_running==0u);
 assert(!send_result(&c,&seq,gen,token,FM1_UI_RESULT_COMPLETED,0u));
 Fm1UiEvent stale={0};stale.kind=FM1_UI_EVENT_HOME;stale.sequence=seq-1u;stale.source_generation=gen+1u;
 assert(!fm1_ui_controller_handle(&c,&stale,&a));

 /* Registry must contain exactly 11 unique pages and valid unique slot bindings. */
 Fm1UiRegistry bad=registry;bad.page_count=10u;
 assert(!fm1_ui_controller_init(&c,&bad));
 Fm1UiPageDescriptor duplicate_pages[11];memcpy(duplicate_pages,pages,sizeof(pages));
 duplicate_pages[0].knobs[1]=duplicate_pages[0].knobs[0];bad=registry;bad.pages=duplicate_pages;
 assert(!fm1_ui_controller_init(&c,&bad));
 puts("OK: portable FM1 UI state machine, service correlation, preset safety and capability gates");
 return 0;
}
