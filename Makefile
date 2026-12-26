CC ?= cc
CFLAGS ?= -O2 -Wall -Wextra -Wpedantic -Werror -std=c11
BUILD_DIR := build
PITCH_TEST := $(BUILD_DIR)/test_fm1_pitch
PITCH_SHIFTER_TEST := $(BUILD_DIR)/test_fm1_pitch_shifter
DYNAMICS_TEST := $(BUILD_DIR)/test_fm1_dynamics
EQ_TEST := $(BUILD_DIR)/test_fm1_eq
SEQUENCE_TEST := $(BUILD_DIR)/test_fm1_sequence
WASM_ABI_TEST := $(BUILD_DIR)/test_fm1_wasm
FIRMWARE_TEST := $(BUILD_DIR)/test_fm1_firmware_runtime
FIRMWARE_MEMORY_TEST := $(BUILD_DIR)/test_fm1_memory_budget
SANITIZER_RUNNER := $(BUILD_DIR)/sanitizer_fixture_runner
AUDIO_INPUT_TEST := $(BUILD_DIR)/test_fm1_audio_input
PITCH_DETECT_TEST := $(BUILD_DIR)/test_fm1_pitch_detect
YIN_PARITY_TOOL := $(BUILD_DIR)/print_fm1_yin_lag_bounded_vectors
YIN_DECIMATED_PARITY_TOOL := $(BUILD_DIR)/print_fm1_yin_decimated_vectors
NATIVE_VECTOR_TOOL := $(BUILD_DIR)/print_fm1_wasm_vectors
EMCC ?= emcc
WASM_OUTPUT := web-player/fm1-dsp.wasm
WASM_EXPORTS := '["_fm1_wasm_quantize_midi","_fm1_wasm_pitch_guard_reset","_fm1_wasm_pitch_guard_update","_fm1_wasm_pitch_ratio_reset","_fm1_wasm_pitch_ratio_update","_fm1_wasm_sequence_resolve_note","_fm1_wasm_sequence_step_samples","_fm1_wasm_sequence_next_index","_fm1_wasm_pitch_shifter_init","_fm1_wasm_pitch_shifter_reset","_fm1_wasm_pitch_shifter_process","_fm1_wasm_dynamics_configure","_fm1_wasm_dynamics_reset","_fm1_wasm_dynamics_process","_fm1_wasm_eq_configure","_fm1_wasm_eq_reset","_fm1_wasm_eq_process"]'

.PHONY: all test clean wasm wasm-test parity-check
all: test

$(PITCH_TEST): dsp-core/src/fm1_pitch.c dsp-core/tests/test_fm1_pitch.c dsp-core/include/fm1_pitch.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch.c dsp-core/tests/test_fm1_pitch.c -lm -o $@

$(PITCH_SHIFTER_TEST): dsp-core/src/fm1_pitch_shifter.c dsp-core/tests/test_fm1_pitch_shifter.c dsp-core/include/fm1_pitch_shifter.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch_shifter.c dsp-core/tests/test_fm1_pitch_shifter.c -lm -o $@

$(DYNAMICS_TEST): dsp-core/src/fm1_dynamics.c dsp-core/tests/test_fm1_dynamics.c dsp-core/include/fm1_dynamics.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_dynamics.c dsp-core/tests/test_fm1_dynamics.c -lm -o $@

$(EQ_TEST): dsp-core/src/fm1_eq.c dsp-core/tests/test_fm1_eq.c dsp-core/include/fm1_eq.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_eq.c dsp-core/tests/test_fm1_eq.c -lm -o $@

$(SEQUENCE_TEST): dsp-core/src/fm1_sequence.c dsp-core/tests/test_fm1_sequence.c dsp-core/include/fm1_sequence.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_sequence.c dsp-core/tests/test_fm1_sequence.c -lm -o $@

$(WASM_ABI_TEST): dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_pitch_shifter.c dsp-core/src/fm1_dynamics.c dsp-core/src/fm1_eq.c dsp-core/src/fm1_wasm.c dsp-core/tests/test_fm1_wasm.c dsp-core/include/fm1_pitch.h dsp-core/include/fm1_sequence.h dsp-core/include/fm1_pitch_shifter.h dsp-core/include/fm1_dynamics.h dsp-core/include/fm1_eq.h dsp-core/include/fm1_wasm.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_pitch_shifter.c dsp-core/src/fm1_dynamics.c dsp-core/src/fm1_eq.c dsp-core/src/fm1_wasm.c dsp-core/tests/test_fm1_wasm.c -lm -o $@

$(FIRMWARE_MEMORY_TEST): firmware/tests/test_fm1_memory_budget.c firmware/portable/fm1_firmware_runtime.h firmware/portable/fm1_audio_input.h dsp-core/include/fm1_pitch_shifter.h dsp-core/include/fm1_pitch_detect.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include -Ifirmware/portable firmware/tests/test_fm1_memory_budget.c -o $@

$(FIRMWARE_TEST): dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_pitch_shifter.c dsp-core/src/fm1_dynamics.c dsp-core/src/fm1_eq.c dsp-core/src/fm1_pitch_detect.c firmware/portable/fm1_firmware_runtime.c firmware/tests/test_fm1_firmware_runtime.c dsp-core/include/fm1_pitch_detect.h dsp-core/include/fm1_pitch.h dsp-core/include/fm1_sequence.h dsp-core/include/fm1_eq.h firmware/portable/fm1_firmware_runtime.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include -Ifirmware/portable dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_pitch_shifter.c dsp-core/src/fm1_dynamics.c dsp-core/src/fm1_eq.c dsp-core/src/fm1_pitch_detect.c firmware/portable/fm1_firmware_runtime.c firmware/tests/test_fm1_firmware_runtime.c -lm -o $@

$(PITCH_DETECT_TEST): dsp-core/src/fm1_pitch_detect.c dsp-core/tests/test_fm1_pitch_detect.c dsp-core/include/fm1_pitch_detect.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch_detect.c dsp-core/tests/test_fm1_pitch_detect.c -lm -o $@


$(SANITIZER_RUNNER): dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_pitch_shifter.c dsp-core/src/fm1_dynamics.c dsp-core/src/fm1_eq.c dsp-core/src/fm1_pitch_detect.c firmware/portable/fm1_firmware_runtime.c bench/sanitizer_fixture_runner.c dsp-core/include/fm1_pitch_detect.h firmware/portable/fm1_firmware_runtime.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include -Ifirmware/portable dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_pitch_shifter.c dsp-core/src/fm1_dynamics.c dsp-core/src/fm1_eq.c dsp-core/src/fm1_pitch_detect.c firmware/portable/fm1_firmware_runtime.c bench/sanitizer_fixture_runner.c -lm -o $@

$(AUDIO_INPUT_TEST): firmware/portable/fm1_audio_input.c firmware/tests/test_fm1_audio_input.c firmware/portable/fm1_audio_input.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Ifirmware/portable firmware/portable/fm1_audio_input.c firmware/tests/test_fm1_audio_input.c -o $@

$(NATIVE_VECTOR_TOOL): dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_pitch_shifter.c dsp-core/src/fm1_dynamics.c dsp-core/src/fm1_eq.c dsp-core/src/fm1_wasm.c dsp-core/tests/print_fm1_wasm_vectors.c dsp-core/include/fm1_pitch.h dsp-core/include/fm1_sequence.h dsp-core/include/fm1_pitch_shifter.h dsp-core/include/fm1_dynamics.h dsp-core/include/fm1_eq.h dsp-core/include/fm1_wasm.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_pitch_shifter.c dsp-core/src/fm1_dynamics.c dsp-core/src/fm1_eq.c dsp-core/src/fm1_wasm.c dsp-core/tests/print_fm1_wasm_vectors.c -lm -o $@


$(YIN_PARITY_TOOL): dsp-core/src/fm1_pitch_detect.c dsp-core/tests/print_fm1_yin_lag_bounded_vectors.c dsp-core/include/fm1_pitch_detect.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch_detect.c dsp-core/tests/print_fm1_yin_lag_bounded_vectors.c -lm -o $@

$(YIN_DECIMATED_PARITY_TOOL): dsp-core/src/fm1_pitch_detect.c dsp-core/tests/print_fm1_yin_decimated_vectors.c dsp-core/include/fm1_pitch_detect.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch_detect.c dsp-core/tests/print_fm1_yin_decimated_vectors.c -lm -o $@

test: $(SANITIZER_RUNNER) $(YIN_PARITY_TOOL) $(YIN_DECIMATED_PARITY_TOOL) $(PITCH_TEST) $(PITCH_SHIFTER_TEST) $(DYNAMICS_TEST) $(EQ_TEST) $(SEQUENCE_TEST) $(WASM_ABI_TEST) $(FIRMWARE_TEST) $(FIRMWARE_MEMORY_TEST) $(AUDIO_INPUT_TEST) $(PITCH_DETECT_TEST) $(NATIVE_VECTOR_TOOL)
	./$(PITCH_TEST)
	./$(PITCH_SHIFTER_TEST)
	./$(DYNAMICS_TEST)
	./$(EQ_TEST)
	./$(SEQUENCE_TEST)
	./$(WASM_ABI_TEST)
	./$(FIRMWARE_TEST)
	./$(FIRMWARE_MEMORY_TEST)
	./$(AUDIO_INPUT_TEST)
	./$(PITCH_DETECT_TEST)

wasm: dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_pitch_shifter.c dsp-core/src/fm1_dynamics.c dsp-core/src/fm1_eq.c dsp-core/src/fm1_wasm.c dsp-core/include/fm1_pitch.h dsp-core/include/fm1_sequence.h dsp-core/include/fm1_pitch_shifter.h dsp-core/include/fm1_dynamics.h dsp-core/include/fm1_eq.h dsp-core/include/fm1_wasm.h
	command -v $(EMCC)
	$(EMCC) -O3 -std=c11 -Wall -Wextra -Wpedantic -Werror -Idsp-core/include dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_pitch_shifter.c dsp-core/src/fm1_dynamics.c dsp-core/src/fm1_eq.c dsp-core/src/fm1_wasm.c -s STANDALONE_WASM=1 -s EXPORTED_FUNCTIONS=$(WASM_EXPORTS) -s ERROR_ON_UNDEFINED_SYMBOLS=1 -Wl,--no-entry -o $(WASM_OUTPUT)

wasm-test: test wasm
	node --test web-player/tests/wasm-parity.test.mjs

parity-check:
	node --test web-player/tests/feature-parity.test.mjs

clean:
	rm -rf $(BUILD_DIR) $(WASM_OUTPUT)
