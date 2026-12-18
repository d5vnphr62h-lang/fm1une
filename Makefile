CC ?= cc
CFLAGS ?= -O2 -Wall -Wextra -Wpedantic -Werror -std=c11
BUILD_DIR := build
PITCH_TEST := $(BUILD_DIR)/test_fm1_pitch
SEQUENCE_TEST := $(BUILD_DIR)/test_fm1_sequence
WASM_ABI_TEST := $(BUILD_DIR)/test_fm1_wasm
FIRMWARE_TEST := $(BUILD_DIR)/test_fm1_firmware_runtime

.PHONY: all test clean
all: test

$(PITCH_TEST): dsp-core/src/fm1_pitch.c dsp-core/tests/test_fm1_pitch.c dsp-core/include/fm1_pitch.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch.c dsp-core/tests/test_fm1_pitch.c -lm -o $@

$(SEQUENCE_TEST): dsp-core/src/fm1_sequence.c dsp-core/tests/test_fm1_sequence.c dsp-core/include/fm1_sequence.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_sequence.c dsp-core/tests/test_fm1_sequence.c -lm -o $@

$(WASM_ABI_TEST): dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_wasm.c dsp-core/tests/test_fm1_wasm.c dsp-core/include/fm1_pitch.h dsp-core/include/fm1_sequence.h dsp-core/include/fm1_wasm.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c dsp-core/src/fm1_wasm.c dsp-core/tests/test_fm1_wasm.c -lm -o $@

$(FIRMWARE_TEST): dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c firmware/portable/fm1_firmware_runtime.c firmware/tests/test_fm1_firmware_runtime.c dsp-core/include/fm1_pitch.h dsp-core/include/fm1_sequence.h firmware/portable/fm1_firmware_runtime.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include -Ifirmware/portable dsp-core/src/fm1_pitch.c dsp-core/src/fm1_sequence.c firmware/portable/fm1_firmware_runtime.c firmware/tests/test_fm1_firmware_runtime.c -lm -o $@

test: $(PITCH_TEST) $(SEQUENCE_TEST) $(WASM_ABI_TEST) $(FIRMWARE_TEST)
	./$(PITCH_TEST)
	./$(SEQUENCE_TEST)
	./$(WASM_ABI_TEST)
	./$(FIRMWARE_TEST)

clean:
	rm -rf $(BUILD_DIR)
