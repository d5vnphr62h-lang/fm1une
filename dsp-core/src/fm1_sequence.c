#include "fm1_sequence.h"

#include <math.h>
#include <stddef.h>
#include <stdint.h>

static float clamp_finite(float value, float minimum, float maximum,
                          float fallback)
{
    if (!isfinite(value)) return fallback;
    if (value < minimum) return minimum;
    if (value > maximum) return maximum;
    return value;
}

void fm1_sequence_sanitize(Fm1Sequence *sequence)
{
    if (sequence == NULL) return;

    if (sequence->contract_version == 0u) sequence->contract_version = 1u;
    sequence->bpm = clamp_finite(sequence->bpm, 40.0f, 240.0f, 120.0f);
    sequence->swing = clamp_finite(sequence->swing, 0.0f, 0.75f, 0.0f);
    sequence->loop = sequence->loop != 0u ? 1u : 0u;

    if (sequence->length == 0u ||
        sequence->length > FM1_SEQUENCE_MAX_STEPS) {
        sequence->length = 16u;
    }

    for (uint8_t i = 0u; i < FM1_SEQUENCE_MAX_STEPS; ++i) {
        Fm1SequenceStep *step = &sequence->steps[i];

        if (step->note < -1 || step->note > 127) step->note = -1;
        step->tie = (i == 0u) ? 0u : (step->tie != 0u ? 1u : 0u);
        if (step->fx_punch > (uint8_t)FM1_SEQUENCE_FX_ROBOT) {
            step->fx_punch = (uint8_t)FM1_SEQUENCE_FX_NONE;
        }
        if (step->retune_ms > 500u) step->retune_ms = 500u;
    }
}

uint32_t fm1_sequence_step_samples(const Fm1Sequence *sequence,
                                  uint32_t sample_rate,
                                  uint8_t step_index)
{
    if (sequence == NULL || sample_rate == 0u ||
        sequence->length == 0u ||
        sequence->length > FM1_SEQUENCE_MAX_STEPS ||
        step_index >= sequence->length ||
        !isfinite(sequence->bpm) || sequence->bpm < 40.0f ||
        sequence->bpm > 240.0f ||
        !isfinite(sequence->swing) || sequence->swing < 0.0f ||
        sequence->swing > 0.75f) {
        return 0u;
    }

    const double base = ((double)sample_rate * 60.0) /
                        ((double)sequence->bpm * 4.0);
    const double swing_factor = (step_index & 1u) != 0u
        ? 1.0 - (double)sequence->swing * 0.5
        : 1.0 + (double)sequence->swing * 0.5;
    const double samples = base * swing_factor;

    if (!isfinite(samples) || samples < 1.0) return 1u;
    if (samples > 4294967295.0) return UINT32_MAX;
    return (uint32_t)(samples + 0.5);
}

int16_t fm1_sequence_resolve_note(int16_t last_note, int16_t step_note,
                                  uint8_t tie, int16_t *next_last_note)
{
    if (next_last_note == NULL) return -1;

    if (tie != 0u && last_note >= 0 && last_note <= 127) {
        *next_last_note = last_note;
        return last_note;
    }
    if (step_note >= 0 && step_note <= 127) {
        *next_last_note = step_note;
        return step_note;
    }

    *next_last_note = -1;
    return -1;
}

int fm1_sequence_next_index(const Fm1Sequence *sequence,
                            uint8_t current_index,
                            uint8_t *next_index)
{
    if (sequence == NULL || next_index == NULL ||
        sequence->length == 0u ||
        sequence->length > FM1_SEQUENCE_MAX_STEPS ||
        current_index >= sequence->length) {
        return 0;
    }

    if ((uint8_t)(current_index + 1u) < sequence->length) {
        *next_index = (uint8_t)(current_index + 1u);
        return 1;
    }
    if (sequence->loop != 0u) {
        *next_index = 0u;
        return 1;
    }
    return 0;
}
