#include "fm1_sequence.h"

#include <assert.h>
#include <math.h>
#include <stdint.h>
#include <string.h>

int main(void)
{
    Fm1Sequence sequence;
    memset(&sequence, 0, sizeof(sequence));
    sequence.bpm = NAN;
    sequence.swing = 2.0f;
    sequence.length = 0u;
    sequence.steps[0].note = -99;
    sequence.steps[0].tie = 1u;
    sequence.steps[0].fx_punch = 255u;
    sequence.steps[1].note = 60;
    sequence.steps[1].tie = 1u;
    sequence.steps[1].retune_ms = 9999u;
    sequence.steps[2].note = 128;

    fm1_sequence_sanitize(&sequence);
    assert(sequence.contract_version == 1u);
    assert(sequence.bpm == 120.0f);
    assert(sequence.swing == 0.75f);
    assert(sequence.length == 16u);
    assert(sequence.steps[0].note == -1);
    assert(sequence.steps[0].tie == 0u);
    assert(sequence.steps[0].fx_punch == FM1_SEQUENCE_FX_NONE);
    assert(sequence.steps[1].tie == 1u);
    assert(sequence.steps[1].retune_ms == 500u);
    assert(sequence.steps[2].note == -1);

    sequence.bpm = 120.0f;
    sequence.swing = 0.0f;
    sequence.length = 16u;
    sequence.loop = 1u;
    assert(fm1_sequence_step_samples(&sequence, 48000u, 0u) == 6000u);
    assert(fm1_sequence_step_samples(&sequence, 48000u, 1u) == 6000u);

    sequence.swing = 0.5f;
    assert(fm1_sequence_step_samples(&sequence, 48000u, 0u) == 7500u);
    assert(fm1_sequence_step_samples(&sequence, 48000u, 1u) == 4500u);

    int16_t last_note = -1;
    assert(fm1_sequence_resolve_note(last_note, 60, 0u, &last_note) == 60);
    assert(last_note == 60);
    assert(fm1_sequence_resolve_note(last_note, 67, 1u, &last_note) == 60);
    assert(last_note == 60);
    assert(fm1_sequence_resolve_note(last_note, -1, 0u, &last_note) == -1);
    assert(last_note == -1);
    assert(fm1_sequence_resolve_note(60, 64, 0u, NULL) == -1);

    uint8_t next = 99u;
    assert(fm1_sequence_next_index(&sequence, 14u, &next) == 1);
    assert(next == 15u);
    assert(fm1_sequence_next_index(&sequence, 15u, &next) == 1);
    assert(next == 0u);
    sequence.loop = 0u;
    assert(fm1_sequence_next_index(&sequence, 15u, &next) == 0);
    assert(fm1_sequence_next_index(&sequence, 16u, &next) == 0);
    assert(fm1_sequence_step_samples(NULL, 48000u, 0u) == 0u);
    assert(fm1_sequence_step_samples(&sequence, 0u, 0u) == 0u);
    return 0;
}
