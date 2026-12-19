#ifndef FM1_OUTPUT_H
#define FM1_OUTPUT_H

#ifdef __cplusplus
extern "C" {
#endif

#define FM1_OUTPUT_PEAK_CEILING 0.89125094f

/* Canonical 0..127 output-level control and -1 dBFS hard peak ceiling. */
float fm1_output_gain(unsigned output_level);
float fm1_output_peak_limit(float input);
float fm1_output_process(float input, unsigned output_level);

#ifdef __cplusplus
}
#endif

#endif
