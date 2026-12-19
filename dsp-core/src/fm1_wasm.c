#include "fm1_wasm.h"

#include "fm1_pitch.h"
#include "fm1_sequence.h"
#include "fm1_pitch_shifter.h"
#include "fm1_dynamics.h"
#include "fm1_eq.h"
#include "fm1_deesser.h"
#include "fm1_pitch_detector.h"
#include "fm1_character.h"

#include <math.h>
#include <stdint.h>
#include <string.h>

static Fm1PitchSlew pitch_state;
static Fm1PitchShifter pitch_shifter;
static Fm1PitchGuard pitch_guard;
static Fm1DynamicsState dynamics_state;
static Fm1EqState eq_state;
static Fm1DeEsserState deesser_state;
static Fm1PitchDetectorState pitch_detector_state;
static Fm1CharacterState character_state;

int fm1_wasm_pitch_detector_init(unsigned sample_rate)
{
    return fm1_pitch_detector_init(&pitch_detector_state, (uint32_t)sample_rate);
}

void fm1_wasm_pitch_detector_reset(void)
{
    fm1_pitch_detector_reset(&pitch_detector_state);
}

void fm1_wasm_pitch_detector_push(float sample)
{
    fm1_pitch_detector_push(&pitch_detector_state, sample);
}

float fm1_wasm_pitch_detector_estimate(void)
{
    (void)fm1_pitch_detector_estimate(&pitch_detector_state, NULL, NULL);
    return pitch_detector_state.last_hz;
}

float fm1_wasm_pitch_detector_confidence(void)
{
    return pitch_detector_state.last_confidence;
}

void fm1_wasm_pitch_guard_reset(void)
{
    fm1_pitch_guard_init(&pitch_guard);
}

float fm1_wasm_pitch_guard_update(float hz, float confidence)
{
    float filtered_hz = 0.0f;
    (void)fm1_pitch_guard_filter(&pitch_guard, hz, confidence, &filtered_hz);
    return filtered_hz;
}


int fm1_wasm_pitch_shifter_init(unsigned sample_rate)
{
    if (!fm1_pitch_shifter_init(&pitch_shifter, (uint32_t)sample_rate)) {
        memset(&pitch_shifter, 0, sizeof(pitch_shifter));
        return 0;
    }
    return 1;
}

void fm1_wasm_pitch_shifter_reset(void)
{
    fm1_pitch_shifter_reset(&pitch_shifter);
}

float fm1_wasm_pitch_shifter_process(float input, float ratio)
{
    return fm1_pitch_shifter_process(&pitch_shifter, input, ratio);
}

int fm1_wasm_dynamics_configure(unsigned sample_rate,
                                    unsigned input_gain,
                                    unsigned gate_threshold,
                                    unsigned compressor_threshold,
                                    unsigned compressor_ratio,
                                    unsigned compressor_makeup,
                                    unsigned enabled)
{
    if (dynamics_state.initialized == 0u) {
        fm1_dynamics_init(&dynamics_state);
    }
    return fm1_dynamics_configure(&dynamics_state, (uint32_t)sample_rate,
                                  input_gain, gate_threshold,
                                  compressor_threshold, compressor_ratio,
                                  compressor_makeup, enabled);
}

void fm1_wasm_dynamics_reset(void)
{
    fm1_dynamics_reset(&dynamics_state);
}

float fm1_wasm_dynamics_process(float input)
{
    return fm1_dynamics_process(&dynamics_state, input);
}

int fm1_wasm_character_configure(unsigned sample_rate, unsigned mode)
{
    return fm1_character_configure(&character_state, (uint32_t)sample_rate, mode);
}

void fm1_wasm_character_reset(void)
{
    fm1_character_reset(&character_state);
}

float fm1_wasm_character_process(float input)
{
    return fm1_character_process(&character_state, input);
}

int fm1_wasm_deesser_configure(unsigned sample_rate, unsigned threshold, unsigned frequency, unsigned amount, unsigned enabled)
{
    if (deesser_state.initialized == 0u) fm1_deesser_init(&deesser_state);
    return fm1_deesser_configure(&deesser_state, (uint32_t)sample_rate,
                                 threshold, frequency, amount, enabled);
}

void fm1_wasm_deesser_reset(void)
{
    fm1_deesser_reset(&deesser_state);
}

float fm1_wasm_deesser_process(float input)
{
    return fm1_deesser_process(&deesser_state, input);
}

int fm1_wasm_eq_configure(unsigned sample_rate,
                              unsigned highpass,
                              unsigned low_mid,
                              unsigned presence,
                              unsigned air)
{
    if (eq_state.initialized == 0u) fm1_eq_init(&eq_state);
    return fm1_eq_configure(&eq_state, (uint32_t)sample_rate,
                            highpass, low_mid, presence, air);
}

void fm1_wasm_eq_reset(void)
{
    fm1_eq_reset(&eq_state);
}

float fm1_wasm_eq_process(float input)
{
    return fm1_eq_process(&eq_state, input);
}

int fm1_wasm_quantize_midi(int midi_note, unsigned root_pc, unsigned scale_mask)
{
    if (root_pc > 11u || scale_mask > 0x0FFFu) return midi_note;

    const Fm1ScaleContext context = {
        .root_pc = (uint8_t)root_pc,
        .scale_mask = (uint16_t)scale_mask,
        .dt_s = 0.005f
    };
    return fm1_quantize_midi_note(midi_note, &context);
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

    const Fm1ScaleContext context = {
        .root_pc = 0u,
        .scale_mask = 0x0FFFu,
        .dt_s = dt_s
    };

    return fm1_pitch_slew_note_ratio(&pitch_state, &context,
                                     (uint8_t)source_midi_note,
                                     target_midi_note, (uint8_t)retune,
                                     modulation_cents);
}

int fm1_wasm_sequence_resolve_note(int last_note, int step_note, unsigned tie)
{
    if (last_note < -1 || last_note > 127 ||
        step_note < -1 || step_note > 127 || tie > 1u) {
        return -1;
    }

    int16_t next_last_note = -1;
    return (int)fm1_sequence_resolve_note((int16_t)last_note,
                                          (int16_t)step_note,
                                          (uint8_t)tie,
                                          &next_last_note);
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
