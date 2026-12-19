#ifndef FM1_CORRECTOR_H
#define FM1_CORRECTOR_H

/* Volledige pitch-correctie: detectie -> doelnoot (scale of MIDI-toets) -> retune/flex/humanize
 * -> hoorbare shifter. Parameter-namen volgen docs/VOICE_ENGINE_SPEC.md (pitch.*). */

#include <stdint.h>

#include "fm1_f0.h"
#include "fm1_shift.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    int enabled;               /* pitch.enabled */
    int root_pc;               /* pitch.root_pc 0..11 */
    uint16_t scale_mask;       /* pitch.scale_mask, relatief aan root (bit0 = root); 0 = chromatisch */
    int target_midi;           /* pitch.target_midi; -1 = scale-modus, 0..127 = absolute doelnoot */
    float retune_ms;           /* pitch.retune_ms  1..400 */
    float flex_cents;          /* pitch.flex_cents 0..100: binnen deze afstand blijft intonatie grotendeels vrij */
    float humanize_cents;      /* pitch.humanize_cents 0..50 */
    float vibrato_depth_cents; /* pitch.vibrato_depth_cents 0..100 (toegevoegd aan doel) */
    float vibrato_rate_hz;     /* pitch.vibrato_rate_hz 0..10 */
    float a4_hz;               /* referentiestemming, 415..466 */
    float amount;              /* 0..1 correctiesterkte (1 = volledig) */
} Fm1CorrectorParams;

typedef struct {
    Fm1F0 f0;
    Fm1Shifter sh;
    int sr, hop, since;
    float corr_semi, last_tgt, lfo_ph, lfo2_ph;
    /* telemetrie voor TFT/web */
    float det_midi, tgt_midi, cents_off, conf;
    int voiced;
} Fm1Corrector;

void fm1_corrector_defaults(Fm1CorrectorParams *p);
int fm1_corrector_init(Fm1Corrector *c, int sample_rate_hz);
void fm1_corrector_process(Fm1Corrector *c, const Fm1CorrectorParams *p, const float *in, float *out, int n);
int fm1_corrector_latency_samples(const Fm1Corrector *c);

/* Nearest scale-noot met hysterese. mask==0 -> chromatisch (afronden). */
float fm1_quantize_midi(float midi, int root_pc, uint16_t scale_mask, float *last_target);
/* Beweeg `steps` schaalgraden (±) vanaf een scale-noot; basis voor harmonie. */
int fm1_scale_step(int midi_note, int root_pc, uint16_t scale_mask, int steps);

#ifdef __cplusplus
}
#endif
#endif
