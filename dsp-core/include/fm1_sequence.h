#ifndef FM1_SEQUENCE_H
#define FM1_SEQUENCE_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define FM1_SEQUENCE_MAX_STEPS 32u

typedef enum {
    FM1_SEQUENCE_FX_NONE = 0,
    FM1_SEQUENCE_FX_DELAY_THROW = 1,
    FM1_SEQUENCE_FX_OCT_DOWN = 2,
    FM1_SEQUENCE_FX_OCT_UP = 3,
    FM1_SEQUENCE_FX_TELEPHONE = 4,
    FM1_SEQUENCE_FX_ROBOT = 5
} Fm1SequenceFx;

typedef struct {
    int16_t note;       /* -1 is rest; MIDI note range is 0..127. */
    uint8_t tie;        /* Holds the previous note when nonzero. */
    uint8_t fx_punch;    /* Fm1SequenceFx value. */
    uint16_t retune_ms; /* 0..500 ms. */
} Fm1SequenceStep;

typedef struct {
    uint16_t contract_version;
    float bpm;          /* 40..240 */
    float swing;        /* 0..0.75 */
    uint8_t length;     /* 1..32 */
    uint8_t loop;
    Fm1SequenceStep steps[FM1_SEQUENCE_MAX_STEPS];
} Fm1Sequence;

/* Repairs invalid or non-finite fields in-place; NULL is accepted. */
void fm1_sequence_sanitize(Fm1Sequence *sequence);

/* Returns the duration of a 16th-note step in samples, including swing.
 * Returns 0 for invalid sequence/sample-rate input.
 */
uint32_t fm1_sequence_step_samples(const Fm1Sequence *sequence,
                                  uint32_t sample_rate,
                                  uint8_t step_index);

/* Returns the next step index. Returns 0 when a non-looping sequence ends. */
/* Resolve tie/rest semantics once for native and WASM consumers. */
int16_t fm1_sequence_resolve_note(int16_t last_note, int16_t step_note,
                                  uint8_t tie, int16_t *next_last_note);

int fm1_sequence_next_index(const Fm1Sequence *sequence,
                            uint8_t current_index,
                            uint8_t *next_index);

#ifdef __cplusplus
}
#endif

#endif
