#include "fm1_firmware_runtime.h"
#include "fm1_audio_input.h"

#include <assert.h>
#include <stddef.h>
#include <stdio.h>

typedef struct {
    Fm1FirmwareRuntime runtime;
    Fm1PitchDetectWorkspace pitch_workspace;
    Fm1AudioInput audio_input_control;
    Fm1AudioInputSnapshot audio_input_snapshot;
} Fm1StaticAudioState;

_Static_assert(sizeof(Fm1PitchDetectWorkspace) == 16u * 1024u,
               "pitch detector workspace must be exactly 16 KiB");
_Static_assert(sizeof(((Fm1PitchShifter *)0)->buffer) == 16u * 1024u,
               "pitch shifter delay line must be exactly 16 KiB");
_Static_assert(offsetof(Fm1StaticAudioState, pitch_workspace) ==
                   sizeof(Fm1FirmwareRuntime),
               "workspace must follow runtime state in the static allocation");
_Static_assert(offsetof(Fm1StaticAudioState, audio_input_control) ==
                   sizeof(Fm1FirmwareRuntime) +
                   sizeof(Fm1PitchDetectWorkspace),
               "control-plane state must follow DSP state");
_Static_assert(offsetof(Fm1StaticAudioState, audio_input_snapshot) ==
                   sizeof(Fm1FirmwareRuntime) +
                   sizeof(Fm1PitchDetectWorkspace) +
                   sizeof(Fm1AudioInput),
               "published input snapshot must follow control-plane state");

static Fm1StaticAudioState g_fm1_audio_state;

int main(void)
{
    const size_t runtime_bytes = sizeof(g_fm1_audio_state.runtime);
    const size_t pitch_shifter_bytes =
        sizeof(g_fm1_audio_state.runtime.pitch_shifter);
    const size_t detector_workspace_bytes =
        sizeof(g_fm1_audio_state.pitch_workspace);
    const size_t audio_input_control_bytes =
        sizeof(g_fm1_audio_state.audio_input_control);
    const size_t audio_input_snapshot_bytes =
        sizeof(g_fm1_audio_state.audio_input_snapshot);
    const size_t total_bytes = sizeof(g_fm1_audio_state);

    assert(pitch_shifter_bytes >= 16u * 1024u);
    assert(detector_workspace_bytes == 16u * 1024u);
    assert(total_bytes == runtime_bytes + detector_workspace_bytes +
                          audio_input_control_bytes +
                          audio_input_snapshot_bytes);

    printf("FM1 host ABI static-state accounting (bytes):\n");
    printf("  Fm1FirmwareRuntime:       %zu\n", runtime_bytes);
    printf("  pitch shifter state:      %zu\n", pitch_shifter_bytes);
    printf("  pitch detector workspace: %zu\n", detector_workspace_bytes);
    printf("  audio input control:      %zu\n", audio_input_control_bytes);
    printf("  audio input snapshot:     %zu\n", audio_input_snapshot_bytes);
    printf("  aggregate static state:   %zu\n", total_bytes);
    printf("  target RAM fit:           NOT VALIDATED (target ABI/map absent)\n");
    printf("  audio/DMA buffers:        NOT INCLUDED (no target adapter)\n");
    printf("  task stacks/queues:       NOT INCLUDED (no target scheduler)\n");
    return 0;
}
