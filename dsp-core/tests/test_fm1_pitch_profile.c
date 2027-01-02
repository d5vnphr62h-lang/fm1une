#include "fm1_pitch_profile.h"
#include <assert.h>
#include <math.h>
int main(void){
 Fm1PitchProfileConfig c;fm1_pitch_profile_defaults(&c);
 assert(c.mode==FM1_PITCH_PROFILE_SMOOTH&&c.midi_target==1u);
 float lo=0,hi=0;assert(fm1_pitch_profile_range_bounds(FM1_SOURCE_LOW_VOICE,&lo,&hi));assert(lo==55.0f&&hi==350.0f);
 c.bypass_mask=1u;assert(fm1_pitch_profile_is_note_bypassed(&c,72));
 c.octave_sync=0u;assert(!fm1_pitch_profile_is_note_bypassed(&c,72));
 assert(fm1_pitch_profile_set_note_bypassed(&c,72,1));assert(fm1_pitch_profile_is_note_bypassed(&c,72));
 c.bypass_mask=0u;
 int target=-1;assert(fm1_pitch_profile_resolve_target(&c,60,62,64,&target)&&target==64);
 c.octave_sync=1u;c.bypass_mask=0u;c.transpose_st=7;
 assert(fm1_pitch_profile_resolve_target(&c,60,62,64,&target)&&target==71);
 c.mode=FM1_PITCH_PROFILE_EDGE;assert(fm1_pitch_profile_resolve_target(&c,60,62,64,&target)&&target==64);
 c.detune_cents=25.0f;assert(fabsf(fm1_pitch_profile_apply_ratio(&c,1.0f,10.0f)-exp2f(35.0f/1200.0f))<1e-5f);
 c.tracking=255u;c.transpose_st=100;c.detune_cents=NAN;assert(fm1_pitch_profile_validate(&c));
 assert(c.tracking==100u&&c.transpose_st==12&&c.detune_cents==0.0f);
 return 0;
}
