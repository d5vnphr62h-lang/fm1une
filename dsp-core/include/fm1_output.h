#ifndef FM1_OUTPUT_H
#define FM1_OUTPUT_H

#ifdef __cplusplus
extern "C" {
#endif

/*
 * Canonical FM1UNE output stage.
 * output_level is the 0..127 linear trim control.
 * The final hard ceiling is -1 dBFS (0.89125 linear), not a true-peak limiter.
 */
float fm1_output_apply_gain(float input, unsigned output_level);
float fm1_output_apply_ceiling(float input);

#ifdef __cplusplus
}
#endif

#endif
