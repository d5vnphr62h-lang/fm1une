#ifndef FM1_UI_CONTROLLER_H
#define FM1_UI_CONTROLLER_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#define FM1_UI_MAX_PAGES 11u
#define FM1_UI_MAX_PARAMETERS 32u
#define FM1_UI_MAX_PRESETS 16u
#define FM1_UI_KNOB_COUNT 4u
#define FM1_UI_NO_PARAMETER 0xFFFFu
typedef enum {
 FM1_UI_PAGE_HOME=0,FM1_UI_PAGE_PITCH=1,FM1_UI_PAGE_INPUT=2,FM1_UI_PAGE_ENV=3,
 FM1_UI_PAGE_EQ=4,FM1_UI_PAGE_FX=5,FM1_UI_PAGE_ECHO=6,FM1_UI_PAGE_SCALE=7,
 FM1_UI_PAGE_MIDI=8,FM1_UI_PAGE_ARP=9,FM1_UI_PAGE_SEQ=10
} Fm1UiPageId;
typedef enum { FM1_UI_OVERLAY_NONE=0,FM1_UI_OVERLAY_PRESETS=1,FM1_UI_OVERLAY_HELP=2 } Fm1UiOverlay;
typedef enum { FM1_UI_SELECT_PARAMETER_FOCUS=0,FM1_UI_SELECT_PARAMETER_EDIT=1,FM1_UI_SELECT_LIST_CURSOR=2,FM1_UI_SELECT_ACTION_CONFIRM=3 } Fm1UiSelectContext;
typedef enum {
 FM1_UI_PARAM_ROOT=1,FM1_UI_PARAM_SCALE=2,FM1_UI_PARAM_RETUNE=3,FM1_UI_PARAM_FLEX=4,
 FM1_UI_PARAM_HUMANIZE=5,FM1_UI_PARAM_VIBRATO=6,FM1_UI_PARAM_INPUT_GAIN=7,
 FM1_UI_PARAM_OUTPUT_LEVEL=8,FM1_UI_PARAM_GATE_THRESHOLD=9,FM1_UI_PARAM_COMP_THRESHOLD=10,
 FM1_UI_PARAM_COMP_RATIO=11,FM1_UI_PARAM_COMP_MAKEUP=12,FM1_UI_PARAM_EQ_HIGHPASS=13,
 FM1_UI_PARAM_EQ_LOWMID=14,FM1_UI_PARAM_EQ_PRESENCE=15,FM1_UI_PARAM_EQ_AIR=16,
 FM1_UI_PARAM_SEQ_BPM=17,FM1_UI_PARAM_SEQ_SWING=18,FM1_UI_PARAM_SEQ_LENGTH=19,
 FM1_UI_PARAM_SEQ_LOOP=20
} Fm1UiParameterId;
typedef enum { FM1_UI_AVAIL_SUPPORTED=0,FM1_UI_AVAIL_HOST_ONLY=1,FM1_UI_AVAIL_NOT_IMPLEMENTED=2,FM1_UI_AVAIL_HARDWARE_PENDING=3,FM1_UI_AVAIL_DISABLED=4 } Fm1UiAvailability;
typedef enum { FM1_UI_ACTION_NONE=0,FM1_UI_ACTION_PARAMETER_SET=1,FM1_UI_ACTION_PRESET_LOAD=2,FM1_UI_ACTION_PRESET_SAVE=3,FM1_UI_ACTION_ALGORITHM_SELECT=4,FM1_UI_ACTION_PLAY=5,FM1_UI_ACTION_STOP=6,FM1_UI_ACTION_RECORD_START=7,FM1_UI_ACTION_RECORD_STOP=8,FM1_UI_ACTION_MIDI_ENDPOINT_SELECT=9,FM1_UI_ACTION_OCTAVE_SET=10,FM1_UI_ACTION_SHOW_UNAVAILABLE=11 } Fm1UiActionKind;
typedef enum { FM1_UI_RESULT_ACCEPTED=0,FM1_UI_RESULT_COMPLETED=1,FM1_UI_RESULT_REJECTED=2,FM1_UI_RESULT_FAILED=3 } Fm1UiServiceResult;
typedef enum {
 FM1_UI_EVENT_PAGE_ACTIVATE=0,FM1_UI_EVENT_HOME=1,FM1_UI_EVENT_SELECT_ROTATE=2,
 FM1_UI_EVENT_SELECT_PRESS=3,FM1_UI_EVENT_KNOB_DELTA=4,FM1_UI_EVENT_PRESETS_PRESS=5,
 FM1_UI_EVENT_PRESETS_ROTATE=6,FM1_UI_EVENT_SAVE_PRESS=7,FM1_UI_EVENT_CONFIRM_ACCEPT=8,
 FM1_UI_EVENT_CONFIRM_CANCEL=9,FM1_UI_EVENT_HELP_PRESS=10,FM1_UI_EVENT_BACK=11,
 FM1_UI_EVENT_MASTER_DELTA=12,FM1_UI_EVENT_OCTAVE_DELTA=13,FM1_UI_EVENT_ALGORITHM_ROTATE=14,
 FM1_UI_EVENT_ALGORITHM_PRESS=15,FM1_UI_EVENT_PLAY_STOP_PRESS=16,FM1_UI_EVENT_REC_PRESS=17,
 FM1_UI_EVENT_MIDI_ENDPOINT_SELECT=18,FM1_UI_EVENT_SERVICE_RESULT=19,FM1_UI_EVENT_MUSICAL_KEY=20
} Fm1UiEventKind;
typedef struct { uint16_t id; int32_t minimum,maximum,default_value,step; uint8_t availability; } Fm1UiParameterDescriptor;
typedef struct { uint8_t id; uint16_t knobs[FM1_UI_KNOB_COUNT]; } Fm1UiPageDescriptor;
typedef struct {
 const Fm1UiPageDescriptor *pages; uint8_t page_count;
 const Fm1UiParameterDescriptor *parameters; uint8_t parameter_count;
 uint8_t preset_load,preset_save,play,record,midi_endpoint_select,algorithm_count;
} Fm1UiRegistry;
typedef struct {
 uint8_t page,overlay,select_context,focused_knob,list_cursor,list_length,list_mode;
 uint8_t selected_preset,dirty,transport_running,recording,selected_algorithm;
 int8_t octave_shift;
 uint16_t last_error,pending_parameter;
 int32_t parameter_values[FM1_UI_MAX_PARAMETERS],pending_value;
 uint8_t pending_action,confirm_action,pending_slot,has_sequence;
 uint32_t last_sequence,source_generation,pending_token,next_token;
} Fm1UiState;
typedef struct {
 uint8_t kind; uint16_t parameter_id,error_code; int32_t value; uint8_t slot,algorithm; uint32_t token;
} Fm1UiAction;
typedef struct {
 uint8_t kind,page,knob_index; int32_t delta,value; uint32_t sequence,source_generation,token;
 uint8_t result; uint16_t error_code; const int32_t *snapshot_values; uint8_t snapshot_count;
} Fm1UiEvent;
typedef struct { Fm1UiState state; const Fm1UiRegistry *registry; } Fm1UiController;
int fm1_ui_controller_init(Fm1UiController *controller,const Fm1UiRegistry *registry);
int fm1_ui_controller_handle(Fm1UiController *controller,const Fm1UiEvent *event,Fm1UiAction *action);
#ifdef __cplusplus
}
#endif
#endif
