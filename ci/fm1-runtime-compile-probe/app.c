/* CI-only T0 compile/link probe. Render remains silent. Runtime calls in
 * app_init exist only to force compilation/linkage of the portable API surface.
 * This is not a product implementation and must never be flashed.
 */
#include "app.h"
#include "fm1_firmware_runtime.h"
#include "fm1_audio_input.h"
static Fm1FirmwareRuntime runtime;
static Fm1PitchDetectWorkspace pitch_workspace;
static Fm1AudioInput audio_input;
static Fm1AudioInputSnapshot audio_snapshot;
static Fm1PitchEstimate pitch_estimate;
static float analysis_samples[256];
static volatile float link_sink;
void app_init(void)
{
    Fm1ScaleContext scale = {0u, 0x0AB5u, 0.005f};
    Fm1Sequence sequence = {0};
    Fm1AudioFormat format = {44100u, 1u, 256u, 1u};
    int16_t note = -1;
    uint8_t fx = 0u;
    uint16_t retune_ms = 0u;
    float filtered_hz = 0.0f;
    fm1_fw_runtime_init(&runtime, &scale);
    sequence.contract_version = 1u;
    sequence.bpm = 120.0f;
    sequence.swing = 0.0f;
    sequence.length = 1u;
    sequence.loop = 1u;
    sequence.steps[0].note = 60;
    (void)fm1_fw_runtime_set_sequence(&runtime, &sequence);
    (void)fm1_fw_runtime_start(&runtime);
    (void)fm1_fw_runtime_tick(&runtime, 1u, 44100u, &note, &fx, &retune_ms);
    (void)fm1_fw_runtime_eq_configure(&runtime, 44100u, 64u, 64u, 64u, 0u);
    (void)fm1_fw_runtime_dynamics_configure(&runtime, 44100u, 100u, 30u, 80u, 40u, 20u, 1u);
    link_sink += fm1_fw_runtime_eq_process(&runtime, 0.0f);
    link_sink += fm1_fw_runtime_dynamics_process(&runtime, 0.0f);
    link_sink += fm1_fw_runtime_pitch_shift_sample(&runtime, 0.0f, 1.0f, 44100u);
    link_sink += fm1_fw_runtime_pitch_ratio(&runtime, 60u, 60, 64u, 0.0f);
    link_sink += (float)fm1_fw_runtime_quantize_midi(&runtime, 60);
    (void)fm1_fw_runtime_filter_pitch(&runtime, 440.0f, 0.9f, &filtered_hz);
    (void)fm1_fw_runtime_detect_pitch(&runtime, &pitch_workspace, analysis_samples,
                                      256u, 44100u, &pitch_estimate);
    link_sink += filtered_hz + pitch_estimate.frequency_hz;
    fm1_audio_input_init(&audio_input);
    (void)fm1_audio_input_configure(&audio_input, FM1_AUDIO_SOURCE_PHONE_INPUT, &format);
    (void)fm1_audio_input_start(&audio_input);
    (void)fm1_audio_input_make_snapshot(&audio_input, &audio_snapshot);
    fm1_audio_input_mark_discontinuity(&audio_input);
    fm1_audio_input_mark_drop(&audio_input);
    fm1_audio_input_stop(&audio_input);
    (void)fm1_audio_input_is_live(&audio_input);
    fm1_fw_runtime_stop(&runtime);
}
void app_render(int32_t *lr, uint32_t n, uint32_t master_q12)
{
    (void)master_q12;
    for (uint32_t i = 0u; i < n * 2u; ++i) lr[i] = 0;
}
void app_panic(void) {}
void app_ui_init(void) {}
void app_frame(void) {}
void app_input_only(void) {}
void app_say(const char *a, const char *b) { (void)a; (void)b; }
