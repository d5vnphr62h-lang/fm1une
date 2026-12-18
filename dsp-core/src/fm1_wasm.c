#include "fm1_wasm.h"

#include "fm1_pitch.h"
#include "fm1_sequence.h"

#include <math.h>
#include <stdint.h>

static Fm1PitchSlew pitch_state;

static int wrap_pc(int value)
{
    const int remainder = value % 12;
    return remainder < 0 ? remainder + 12 : remainder;
}

int fm1_wasm_quantize_midi(int midi_note, unsigned root_pc, unsigned scale_mask)
{
    if (root_pc > 11u || scale_mask > 0x0FFFu) return midi_note;

    const Fm1ScaleContext context = {
        .root_pc = (uint8_t)root_pc,
        .scale_mask = (uint16_t)scale_mask,
        .dt_s = 0.005f
    };
    const int source_pc = wrap_pc(midi_note);
    const int target_pc = fm1_quantize_pitch_class(source_pc, &context);
    int delta = target_pc - source_pc;

    if (delta > 6) delta -= 12;
    else if (delta < -6) delta += 12;

    return midi_note + delta;
}

void fm1_wasm_pitch_ratio_reset(void)
{
    pitch_state.current_semitones = 0.0f;
    pitch_state.target_semitones = 0.0f;
    pitch_state.initialized = 0u;
}

float fm1_wasm_pitch_ratio_update(unsigned source_midi_note,
                                  int target_midi_note,
                                  unsigned retune,
                                  float dt_s,
                                  float modulation_cents)
{
    if (source_midi_note > 127u || target_midi_note < 0 ||
        target_midi_note > 127 || retune > 127u ||
        !isfinite(modulation_cents)) {
        return 1.0f;
    }

    const int source_pc = (int)(source_midi_note % 12u);
    const int target_pc = target_midi_note % 12;
    int delta = target_pc - source_pc;
    if (delta > 6) delta -= 12;
    else if (delta < -6) delta += 12;
    const int octave_offset =
        (target_midi_note - (int)source_midi_note - delta) / 12;

    const Fm1ScaleContext context = {
        .root_pc = 0u,
        .scale_mask = 0x0FFFu,
        .dt_s = dt_s
    };

    return fm1_pitch_slew_ratio(&pitch_state, &context,
                                (uint8_t)source_midi_note, target_pc,
                                octave_offset, (uint8_t)retune,
                                modulation_cents);
}

uint32_t fm1_wasm_sequence_step_samples(float bpm,
                                        float swing,
                                        unsigned length,
                                        unsigned step_index,
                                        uint32_t sample_rate)
{
    if (length == 0u || length > FM1_SEQUENCE_MAX_STEPS ||
        step_index >= length || step_index > UINT8_MAX) {
        return 0u;
    }

    Fm1Sequence sequence = {0};
    sequence.bpm = bpm;
    sequence.swing = swing;
    sequence.length = (uint8_t)length;

    return fm1_sequence_step_samples(&sequence, sample_rate,
                                     (uint8_t)step_index);
}

int fm1_wasm_sequence_next_index(unsigned length,
                                 unsigned loop,
                                 unsigned current_index)
{
    if (length == 0u || length > FM1_SEQUENCE_MAX_STEPS ||
        current_index >= length || current_index > UINT8_MAX || loop > 1u) {
        return -1;
    }

    Fm1Sequence sequence = {0};
    sequence.length = (uint8_t)length;
    sequence.loop = (uint8_t)loop;

    uint8_t next = 0u;
    if (!fm1_sequence_next_index(&sequence, (uint8_t)current_index, &next)) {
        return -1;
    }
    return (int)next;
}
