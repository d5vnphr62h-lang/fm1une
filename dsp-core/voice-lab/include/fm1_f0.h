#ifndef FM1_F0_H
#define FM1_F0_H

/* Portable YIN-pitch-detector (de Cheveigne & Kawahara 2002) met confidence en level.
 * Allocatie-vrij; analyseert een ~12 kHz gedecimeerd signaal. */

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define FM1_F0_RING 2048
#define FM1_F0_FRAME_MAX 1280
#define FM1_F0_TAU_MAX 400

typedef struct {
    int sr, decim, dsr, w, tau_min, tau_max, frame;
    float ring[FM1_F0_RING];
    uint32_t wpos, filled;
    float acc;
    int acc_n;
    float frame_buf[FM1_F0_FRAME_MAX];
    float d[FM1_F0_TAU_MAX + 1];
    float cmnd[FM1_F0_TAU_MAX + 1];
    float hz;    /* laatste stabiele schatting (0 = stemloos) */
    float conf;  /* 0..1 */
    float level; /* RMS van het analysevenster */
} Fm1F0;

/* 0 = ok; <0 bij ongeldige samplerate (8000..96000). */
int fm1_f0_init(Fm1F0 *f, int sample_rate_hz);
void fm1_f0_push(Fm1F0 *f, const float *in, int n);
/* Draait YIN op het laatste venster. Geeft 1 terug als stemhebbend (hz/conf geldig). */
int fm1_f0_estimate(Fm1F0 *f);

/* Tuner-hulp: hz -> (fractionele) MIDI-noot t.o.v. a4_hz, en cents-afwijking t.o.v. dichtstbijzijnde noot. */
float fm1_hz_to_midi(float hz, float a4_hz);
float fm1_midi_to_hz(float midi, float a4_hz);

#ifdef __cplusplus
}
#endif
#endif
