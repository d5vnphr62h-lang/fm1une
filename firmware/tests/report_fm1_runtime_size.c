#include "fm1_firmware_runtime.h"

#include <stdio.h>

int main(void)
{
    const size_t detector_samples =
        sizeof(((Fm1PitchDetectorState *)0)->samples);
    const size_t detector_difference =
        sizeof(((Fm1PitchDetectorState *)0)->difference);
    const size_t detector_cmnd =
        sizeof(((Fm1PitchDetectorState *)0)->cmnd);
    const size_t shifter_buffer =
        sizeof(((Fm1PitchShifter *)0)->buffer);

    printf("ABI report: host compiler build (not FM-1 target)\n");
    printf("sizeof(float)=%zu\n", sizeof(float));
    printf("sizeof(Fm1PitchDetectorState)=%zu\n",
           sizeof(Fm1PitchDetectorState));
    printf("  detector.samples=%zu\n", detector_samples);
    printf("  detector.difference=%zu\n", detector_difference);
    printf("  detector.cmnd=%zu\n", detector_cmnd);
    printf("sizeof(Fm1PitchShifter)=%zu\n", sizeof(Fm1PitchShifter));
    printf("  shifter.buffer=%zu\n", shifter_buffer);
    printf("sizeof(Fm1FirmwareRuntime)=%zu\n",
           sizeof(Fm1FirmwareRuntime));
    printf("detector+shifter arrays=%zu\n",
           detector_samples + detector_difference + detector_cmnd +
           shifter_buffer);
    printf("candidate analysis queue payload (2048 float samples)=%zu\n",
           (size_t)2048u * sizeof(float));
    printf("candidate private analysis detector=%zu\n",
           sizeof(Fm1PitchDetectorState));
    printf("candidate added analysis storage before metadata/alignment=%zu\n",
           (size_t)2048u * sizeof(float) +
           sizeof(Fm1PitchDetectorState));
    return 0;
}
