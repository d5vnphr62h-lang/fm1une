#include "fm1_pitch.h"

#include <math.h>

#define FM1_MAX_OCTAVE_OFFSET 8
#define FM1_MAX_MODULATION_CENTS 1200.0f
#define FM1_MAX_SLEW_SEMITONES 120.0f

static int wrap_pc(int value)
{
    const int remainder = value % 12;
    return (remainder < 0) ? remainder + 12 : remainder;
}

int fm1_quantize_pitch_class(int pitch_class, const Fm1ScaleContext *context)
{
    if (context == 0) return wrap_pc(pitch_class);
    const int input = wrap_pc(pitch_class);
    const int root = wrap_pc((int)context->root_pc);
    const uint16_t mask = (uint16_t)(context->scale_mask & 0x0FFFu);
    if (mask == 0u) return input;

    /* Prefer the lower note on an exact-distance tie. */
    for (int distance = 0; distance <= 6; ++distance) {
        const int down = wrap_pc(input - distance);
        if ((mask & (uint16_t)(1u << wrap_pc(down - root))) != 0u) return down;
        if (distance != 0) {
            const int up = wrap_pc(input + distance);
            if ((mask & (uint16_t)(1u << wrap_pc(up - root))) != 0u) return up;
        }
    }
    return input;
}

float fm1_pitch_slew_ratio(Fm1PitchSlew *state,
                           const Fm1ScaleContext *context,
                           uint8_t source_midi_note,
                           int target_pitch_class,
                           int octave_offset,
                           uint8_t retune,
                           float modulation_cents)
{
    if (state == 0 || context == 0 || !isfinite(modulation_cents)) return 1.0f;

    if (state->initialized &&
        (!isfinite(state->current_semitones) ||
         !isfinite(state->target_semitones) ||
         fabsf(state->current_semitones) > FM1_MAX_SLEW_SEMITONES ||
         fabsf(state->target_semitones) > FM1_MAX_SLEW_SEMITONES)) {
        state->current_semitones = 0.0f;
        state->target_semitones = 0.0f;
        state->initialized = 0u;
    }

    const int source_pc = (int)source_midi_note % 12;
    const int target_pc = fm1_quantize_pitch_class(target_pitch_class, context);
    int delta = target_pc - source_pc;
    if (delta > 6) delta -= 12;
    else if (delta < -6) delta += 12;

    /* Bound public inputs before conversion and exponentiation. */
    if (octave_offset > FM1_MAX_OCTAVE_OFFSET) octave_offset = FM1_MAX_OCTAVE_OFFSET;
    else if (octave_offset < -FM1_MAX_OCTAVE_OFFSET) octave_offset = -FM1_MAX_OCTAVE_OFFSET;
    if (modulation_cents > FM1_MAX_MODULATION_CENTS) modulation_cents = FM1_MAX_MODULATION_CENTS;
    else if (modulation_cents < -FM1_MAX_MODULATION_CENTS) modulation_cents = -FM1_MAX_MODULATION_CENTS;

    float target = (float)octave_offset * 12.0f + (float)delta + modulation_cents / 100.0f;
    if (target > FM1_MAX_SLEW_SEMITONES) target = FM1_MAX_SLEW_SEMITONES;
    else if (target < -FM1_MAX_SLEW_SEMITONES) target = -FM1_MAX_SLEW_SEMITONES;

    if (!state->initialized) {
        state->current_semitones = target;
        state->target_semitones = target;
        state->initialized = 1u;
    }

    const float dt = (isfinite(context->dt_s) && context->dt_s > 0.0001f)
                         ? context->dt_s : 0.005f;
    const float normalized = (float)retune / 127.0f;
    const float tau = 0.002f + normalized * normalized * 0.248f;
    const float alpha = 1.0f - expf(-dt / tau);
    state->current_semitones += alpha * (target - state->current_semitones);
    state->target_semitones = target;
    return exp2f(state->current_semitones / 12.0f);
}
\nfloat fm1_pitch_slew_note_ratio(Fm1PitchSlew *state,\n                                const Fm1ScaleContext *context,\n                                uint8_t source_midi_note,\n                                int target_midi_note,\n                                uint8_t retune,\n                                float modulation_cents)\n{\n    if (state == 0 || context == 0 || target_midi_note < 0 ||\n        target_midi_note > 127 || !isfinite(modulation_cents)) {\n        return 1.0f;\n    }\n\n    const int source_pc = (int)source_midi_note % 12;\n    const int target_pc = target_midi_note % 12;\n    int delta = target_pc - source_pc;\n    if (delta > 6) delta -= 12;\n    else if (delta < -6) delta += 12;\n    const int octave_offset =\n        (target_midi_note - (int)source_midi_note - delta) / 12;\n\n    Fm1ScaleContext absolute_context = *context;\n    absolute_context.root_pc = 0u;\n    absolute_context.scale_mask = 0x0FFFu;\n\n    return fm1_pitch_slew_ratio(state, &absolute_context, source_midi_note,\n                                target_pc, octave_offset, retune,\n                                modulation_cents);\n}\n