#include "fm1_ui_controller.h"
#include <stddef.h>
#include <string.h>

enum { UI_LIST_LOAD=0u,UI_LIST_SAVE=1u,UI_LIST_HELP=2u,UI_FACTORY_PRESETS=12u,UI_UNAVAILABLE=1u };

static const Fm1UiPageDescriptor *find_page(const Fm1UiRegistry *r,uint8_t id)
{
    if(r==NULL)return NULL;
    for(unsigned i=0u;i<r->page_count;i++)if(r->pages[i].id==id)return &r->pages[i];
    return NULL;
}
static int find_parameter(const Fm1UiRegistry *r,uint16_t id)
{
    if(r==NULL)return -1;
    for(unsigned i=0u;i<r->parameter_count;i++)if(r->parameters[i].id==id)return (int)i;
    return -1;
}
static void no_action(Fm1UiAction *a){if(a!=NULL)memset(a,0,sizeof(*a));}
static void unavailable(Fm1UiAction *a,uint16_t error)
{
    a->kind=FM1_UI_ACTION_SHOW_UNAVAILABLE;
    a->error_code=error==0u?UI_UNAVAILABLE:error;
}
static int valid_registry(const Fm1UiRegistry *r)
{
    if(r==NULL||r->pages==NULL||r->parameters==NULL||r->page_count!=FM1_UI_MAX_PAGES||r->parameter_count>FM1_UI_MAX_PARAMETERS)return 0;
    uint8_t seen[FM1_UI_MAX_PAGES]={0u};
    for(unsigned i=0u;i<r->page_count;i++){
        if(r->pages[i].id>=FM1_UI_MAX_PAGES||seen[r->pages[i].id])return 0;
        seen[r->pages[i].id]=1u;
        for(unsigned k=0u;k<FM1_UI_KNOB_COUNT;k++){
            uint16_t id=r->pages[i].knobs[k];
            if(id!=FM1_UI_NO_PARAMETER&&find_parameter(r,id)<0)return 0;
            if(id!=FM1_UI_NO_PARAMETER)for(unsigned j=0u;j<k;j++)if(r->pages[i].knobs[j]==id)return 0;
        }
        for(unsigned j=0u;j<i;j++)if(r->pages[j].id==r->pages[i].id)return 0;
    }
    for(unsigned i=0u;i<r->parameter_count;i++){
        const Fm1UiParameterDescriptor *p=&r->parameters[i];
        if(p->id==FM1_UI_NO_PARAMETER||p->minimum>p->maximum||
           p->default_value<p->minimum||p->default_value>p->maximum||
           p->step<=0||p->availability>FM1_UI_AVAIL_DISABLED)return 0;
        for(unsigned j=0u;j<i;j++)if(r->parameters[j].id==p->id)return 0;
    }
    return find_page(r,FM1_UI_PAGE_HOME)!=NULL;
}
int fm1_ui_controller_init(Fm1UiController *c,const Fm1UiRegistry *r)
{
    if(c==NULL||!valid_registry(r))return 0;
    memset(c,0,sizeof(*c));c->registry=r;
    c->state.page=FM1_UI_PAGE_HOME;
    c->state.overlay=FM1_UI_OVERLAY_NONE;
    c->state.select_context=FM1_UI_SELECT_PARAMETER_FOCUS;
    c->state.focused_knob=0u;
    c->state.list_length=FM1_UI_MAX_PRESETS;
    c->state.next_token=1u;
    c->state.pending_parameter=FM1_UI_NO_PARAMETER;
    for(unsigned i=0u;i<r->parameter_count;i++)c->state.parameter_values[i]=r->parameters[i].default_value;
    return 1;
}
static int start_action(Fm1UiController *c,Fm1UiAction *a,uint8_t kind,
                        uint16_t parameter,int32_t value,uint8_t slot,uint8_t algorithm)
{
    if(c->state.pending_action!=FM1_UI_ACTION_NONE)return 0;
    uint32_t token=c->state.next_token++;
    if(token==0u){token=c->state.next_token++;if(token==0u)token=1u;}
    if(c->state.next_token==0u)c->state.next_token=1u;
    c->state.pending_action=kind;c->state.pending_token=token;
    c->state.pending_parameter=parameter;c->state.pending_value=value;c->state.pending_slot=slot;
    a->kind=kind;a->parameter_id=parameter;a->value=value;a->slot=slot;a->algorithm=algorithm;a->token=token;
    return 1;
}
static int set_parameter(Fm1UiController *c,Fm1UiAction *a,uint16_t id,int32_t delta)
{
    int index=find_parameter(c->registry,id);
    if(index<0){unavailable(a,UI_UNAVAILABLE);return 0;}
    const Fm1UiParameterDescriptor *p=&c->registry->parameters[(unsigned)index];
    if(p->availability!=FM1_UI_AVAIL_SUPPORTED){unavailable(a,UI_UNAVAILABLE);return 0;}
    int64_t value=(int64_t)c->state.parameter_values[(unsigned)index]+(int64_t)delta*p->step;
    if(value<p->minimum)value=p->minimum;
    if(value>p->maximum)value=p->maximum;
    if(value==c->state.parameter_values[(unsigned)index])return 1;
    return start_action(c,a,FM1_UI_ACTION_PARAMETER_SET,id,(int32_t)value,0u,0u);
}
static void close_overlay(Fm1UiController *c)
{
    c->state.overlay=FM1_UI_OVERLAY_NONE;
    c->state.select_context=FM1_UI_SELECT_PARAMETER_FOCUS;
    c->state.confirm_action=FM1_UI_ACTION_NONE;
    c->state.list_mode=UI_LIST_LOAD;
    c->state.list_cursor=0u;
}
static void complete_action(Fm1UiController *c)
{
    Fm1UiState *s=&c->state;
    switch(s->pending_action){
    case FM1_UI_ACTION_PARAMETER_SET:{
        int index=find_parameter(c->registry,s->pending_parameter);
        if(index>=0){s->parameter_values[(unsigned)index]=s->pending_value;s->dirty=1u;}
        break;
    }
    case FM1_UI_ACTION_PRESET_LOAD:
        s->selected_preset=s->pending_slot;s->dirty=0u;close_overlay(c);break;
    case FM1_UI_ACTION_PRESET_SAVE:
        s->selected_preset=s->pending_slot;s->dirty=0u;close_overlay(c);break;
    case FM1_UI_ACTION_PLAY:s->transport_running=1u;break;
    case FM1_UI_ACTION_STOP:s->transport_running=0u;break;
    case FM1_UI_ACTION_RECORD_START:s->recording=1u;break;
    case FM1_UI_ACTION_RECORD_STOP:s->recording=0u;break;
    case FM1_UI_ACTION_OCTAVE_SET:s->octave_shift=(int8_t)s->pending_value;break;
    default:break;
    }
    s->pending_action=FM1_UI_ACTION_NONE;s->pending_token=0u;s->pending_parameter=FM1_UI_NO_PARAMETER;
    s->last_error=0u;
}
static int service_result(Fm1UiController *c,const Fm1UiEvent *e)
{
    if(c->state.pending_action==FM1_UI_ACTION_NONE||e->token==0u||e->token!=c->state.pending_token)return 0;
    if(e->result==FM1_UI_RESULT_ACCEPTED)return 1;
    if(e->result==FM1_UI_RESULT_COMPLETED){
        if(c->state.pending_action==FM1_UI_ACTION_PRESET_LOAD){
            if(e->snapshot_values==NULL||e->snapshot_count!=c->registry->parameter_count)return 0;
            for(unsigned i=0u;i<e->snapshot_count;i++){
                const Fm1UiParameterDescriptor *p=&c->registry->parameters[i];
                if(e->snapshot_values[i]<p->minimum||e->snapshot_values[i]>p->maximum)return 0;
            }
            for(unsigned i=0u;i<e->snapshot_count;i++)c->state.parameter_values[i]=e->snapshot_values[i];
        }
        complete_action(c);return 1;
    }
    if(e->result==FM1_UI_RESULT_REJECTED||e->result==FM1_UI_RESULT_FAILED){
        c->state.pending_action=FM1_UI_ACTION_NONE;c->state.pending_token=0u;
        c->state.pending_parameter=FM1_UI_NO_PARAMETER;c->state.last_error=e->error_code;
        return 1;
    }
    return 0;
}
static void open_presets(Fm1UiController *c,uint8_t mode)
{
    c->state.overlay=FM1_UI_OVERLAY_PRESETS;
    c->state.list_mode=mode;
    c->state.list_length=FM1_UI_MAX_PRESETS;
    c->state.list_cursor=mode==UI_LIST_SAVE?UI_FACTORY_PRESETS:c->state.selected_preset;
    if(c->state.list_cursor>=c->state.list_length)c->state.list_cursor=(uint8_t)(c->state.list_length-1u);
    c->state.select_context=FM1_UI_SELECT_LIST_CURSOR;
    c->state.confirm_action=FM1_UI_ACTION_NONE;
}
static int confirm_preset(Fm1UiController *c,Fm1UiAction *a)
{
    uint8_t slot=c->state.list_cursor;
    if(c->state.list_mode==UI_LIST_SAVE){
        if(!c->registry->preset_save||slot<UI_FACTORY_PRESETS){unavailable(a,UI_UNAVAILABLE);return 0;}
        c->state.confirm_action=FM1_UI_ACTION_PRESET_SAVE;
        c->state.select_context=FM1_UI_SELECT_ACTION_CONFIRM;
        return 1;
    }
    if(!c->registry->preset_load){unavailable(a,UI_UNAVAILABLE);return 0;}
    if(c->state.dirty){
        c->state.confirm_action=FM1_UI_ACTION_PRESET_LOAD;
        c->state.select_context=FM1_UI_SELECT_ACTION_CONFIRM;
        return 1;
    }
    return start_action(c,a,FM1_UI_ACTION_PRESET_LOAD,FM1_UI_NO_PARAMETER,0,slot,0u);
}
int fm1_ui_controller_handle(Fm1UiController *c,const Fm1UiEvent *e,Fm1UiAction *a)
{
    if(c==NULL||c->registry==NULL||e==NULL||a==NULL)return 0;
    no_action(a);
    if(e->source_generation<c->state.source_generation)return 0;
    if(e->source_generation>c->state.source_generation){
        c->state.source_generation=e->source_generation;c->state.last_sequence=0u;c->state.has_sequence=0u;
        c->state.pending_action=FM1_UI_ACTION_NONE;c->state.pending_token=0u;
        c->state.confirm_action=FM1_UI_ACTION_NONE;c->state.last_error=0u;
        c->state.transport_running=0u;c->state.recording=0u;
        c->state.select_context=c->state.overlay==FM1_UI_OVERLAY_NONE?FM1_UI_SELECT_PARAMETER_FOCUS:FM1_UI_SELECT_LIST_CURSOR;
    }
    if(e->sequence!=0u){
        if(c->state.has_sequence&&e->sequence<=c->state.last_sequence)return 0;
        c->state.last_sequence=e->sequence;c->state.has_sequence=1u;
    }
    if(e->kind==FM1_UI_EVENT_SERVICE_RESULT)return service_result(c,e);
    if(e->kind==FM1_UI_EVENT_MUSICAL_KEY)return 1;
    if(c->state.pending_action!=FM1_UI_ACTION_NONE&&e->kind!=FM1_UI_EVENT_HOME&&e->kind!=FM1_UI_EVENT_PAGE_ACTIVATE&&e->kind!=FM1_UI_EVENT_BACK)return 0;
    switch(e->kind){
    case FM1_UI_EVENT_HOME:
        c->state.page=FM1_UI_PAGE_HOME;c->state.focused_knob=0u;close_overlay(c);return 1;
    case FM1_UI_EVENT_PAGE_ACTIVATE:
        if(find_page(c->registry,e->page)==NULL)return 0;
        c->state.page=e->page;c->state.focused_knob=0u;close_overlay(c);return 1;
    case FM1_UI_EVENT_PRESETS_PRESS:
        if(c->state.overlay==FM1_UI_OVERLAY_NONE)open_presets(c,UI_LIST_LOAD);
        return 1;
    case FM1_UI_EVENT_SAVE_PRESS:
        if(!c->registry->preset_save){unavailable(a,UI_UNAVAILABLE);return 1;}
        open_presets(c,UI_LIST_SAVE);return 1;
    case FM1_UI_EVENT_HELP_PRESS:
        c->state.overlay=FM1_UI_OVERLAY_HELP;c->state.list_mode=UI_LIST_HELP;
        c->state.list_cursor=0u;c->state.list_length=1u;c->state.select_context=FM1_UI_SELECT_LIST_CURSOR;return 1;
    case FM1_UI_EVENT_BACK:
        if(c->state.select_context==FM1_UI_SELECT_ACTION_CONFIRM){c->state.confirm_action=FM1_UI_ACTION_NONE;c->state.select_context=FM1_UI_SELECT_LIST_CURSOR;return 1;}
        if(c->state.overlay!=FM1_UI_OVERLAY_NONE){close_overlay(c);return 1;}
        return 1;
    case FM1_UI_EVENT_SELECT_ROTATE:
        if(c->state.select_context==FM1_UI_SELECT_PARAMETER_FOCUS){
            int next=((int)c->state.focused_knob+(int)(e->delta%(int32_t)FM1_UI_KNOB_COUNT)+(int)FM1_UI_KNOB_COUNT)%(int)FM1_UI_KNOB_COUNT;
            c->state.focused_knob=(uint8_t)next;return 1;
        }
        if(c->state.select_context==FM1_UI_SELECT_LIST_CURSOR){
            int64_t next=(int64_t)c->state.list_cursor+e->delta;
            if(next<0)next=0;
            if(next>=(int64_t)c->state.list_length)next=(int64_t)c->state.list_length-1;
            c->state.list_cursor=(uint8_t)next;return 1;
        }
        return 1;
    case FM1_UI_EVENT_SELECT_PRESS:
        if(c->state.overlay==FM1_UI_OVERLAY_HELP){close_overlay(c);return 1;}
        if(c->state.overlay==FM1_UI_OVERLAY_PRESETS){
            if(c->state.select_context==FM1_UI_SELECT_LIST_CURSOR)return confirm_preset(c,a);
            return 1;
        }
        if(c->state.select_context==FM1_UI_SELECT_PARAMETER_EDIT){c->state.select_context=FM1_UI_SELECT_PARAMETER_FOCUS;return 1;}
        if(c->state.select_context==FM1_UI_SELECT_PARAMETER_FOCUS){
            const Fm1UiPageDescriptor *page=find_page(c->registry,c->state.page);
            if(page==NULL)return 0;
            uint16_t id=page->knobs[c->state.focused_knob];
            int index=find_parameter(c->registry,id);
            if(id==FM1_UI_NO_PARAMETER||index<0||c->registry->parameters[(unsigned)index].availability!=FM1_UI_AVAIL_SUPPORTED){unavailable(a,UI_UNAVAILABLE);return 1;}
            c->state.select_context=FM1_UI_SELECT_PARAMETER_EDIT;return 1;
        }
        return 1;
    case FM1_UI_EVENT_CONFIRM_ACCEPT:
        if(c->state.select_context!=FM1_UI_SELECT_ACTION_CONFIRM||c->state.confirm_action==FM1_UI_ACTION_NONE)return 1;
        {
            uint8_t kind=c->state.confirm_action;c->state.confirm_action=FM1_UI_ACTION_NONE;
            c->state.select_context=FM1_UI_SELECT_LIST_CURSOR;
            return start_action(c,a,kind,FM1_UI_NO_PARAMETER,0,c->state.list_cursor,0u);
        }
    case FM1_UI_EVENT_CONFIRM_CANCEL:
        if(c->state.select_context==FM1_UI_SELECT_ACTION_CONFIRM){c->state.confirm_action=FM1_UI_ACTION_NONE;c->state.select_context=FM1_UI_SELECT_LIST_CURSOR;}
        return 1;
    case FM1_UI_EVENT_PRESETS_ROTATE:
        if(c->state.overlay==FM1_UI_OVERLAY_PRESETS&&c->state.list_length>0u){
            int64_t next=(int64_t)c->state.list_cursor+e->delta;
            if(next<0)next=0;
            if(next>=(int64_t)c->state.list_length)next=(int64_t)c->state.list_length-1;
            c->state.list_cursor=(uint8_t)next;
        }
        return 1;
    case FM1_UI_EVENT_KNOB_DELTA:
        if(c->state.select_context!=FM1_UI_SELECT_PARAMETER_EDIT||e->knob_index!=c->state.focused_knob||e->knob_index>=FM1_UI_KNOB_COUNT)return 1;
        {
            const Fm1UiPageDescriptor *page=find_page(c->registry,c->state.page);
            if(page==NULL)return 0;
            uint16_t id=page->knobs[e->knob_index];
            if(id==FM1_UI_NO_PARAMETER){unavailable(a,UI_UNAVAILABLE);return 1;}
            (void)set_parameter(c,a,id,e->delta);return 1;
        }
    case FM1_UI_EVENT_MASTER_DELTA:
        (void)set_parameter(c,a,FM1_UI_PARAM_OUTPUT_LEVEL,e->delta);return 1;
    case FM1_UI_EVENT_OCTAVE_DELTA:{
        int64_t value=(int64_t)c->state.octave_shift+e->delta;
        if(value< -2)value=-2;
        if(value>2)value=2;
        if(value==c->state.octave_shift)return 1;
        return start_action(c,a,FM1_UI_ACTION_OCTAVE_SET,FM1_UI_NO_PARAMETER,(int32_t)value,0u,0u);
    }
    case FM1_UI_EVENT_ALGORITHM_ROTATE:
        if(c->registry->algorithm_count==0u){unavailable(a,UI_UNAVAILABLE);return 1;}
        {
            int64_t value=(int64_t)c->state.selected_algorithm+e->delta;
            int64_t count=(int64_t)c->registry->algorithm_count;
            value%=count;
            if(value<0)value+=count;
            c->state.selected_algorithm=(uint8_t)value;return 1;
        }
    case FM1_UI_EVENT_ALGORITHM_PRESS:
        if(c->registry->algorithm_count==0u){unavailable(a,UI_UNAVAILABLE);return 1;}
        return start_action(c,a,FM1_UI_ACTION_ALGORITHM_SELECT,FM1_UI_NO_PARAMETER,0,0u,c->state.selected_algorithm);
    case FM1_UI_EVENT_PLAY_STOP_PRESS:
        if(!c->registry->play){unavailable(a,UI_UNAVAILABLE);return 1;}
        return start_action(c,a,c->state.transport_running?FM1_UI_ACTION_STOP:FM1_UI_ACTION_PLAY,FM1_UI_NO_PARAMETER,0,0u,0u);
    case FM1_UI_EVENT_REC_PRESS:
        if(!c->registry->record){unavailable(a,UI_UNAVAILABLE);return 1;}
        return start_action(c,a,c->state.recording?FM1_UI_ACTION_RECORD_STOP:FM1_UI_ACTION_RECORD_START,FM1_UI_NO_PARAMETER,0,0u,0u);
    case FM1_UI_EVENT_MIDI_ENDPOINT_SELECT:
        if(!c->registry->midi_endpoint_select){unavailable(a,UI_UNAVAILABLE);return 1;}
        return start_action(c,a,FM1_UI_ACTION_MIDI_ENDPOINT_SELECT,FM1_UI_NO_PARAMETER,e->value,0u,0u);
    default:return 0;
    }
}
