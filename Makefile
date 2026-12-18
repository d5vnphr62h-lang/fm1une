CC ?= cc
CFLAGS ?= -O2 -Wall -Wextra -Wpedantic -Werror -std=c11
BUILD_DIR := build
PITCH_TEST := $(BUILD_DIR)/test_fm1_pitch
SEQUENCE_TEST := $(BUILD_DIR)/test_fm1_sequence

.PHONY: all test clean
all: test

$(PITCH_TEST): dsp-core/src/fm1_pitch.c dsp-core/tests/test_fm1_pitch.c dsp-core/include/fm1_pitch.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch.c dsp-core/tests/test_fm1_pitch.c -lm -o $@

$(SEQUENCE_TEST): dsp-core/src/fm1_sequence.c dsp-core/tests/test_fm1_sequence.c dsp-core/include/fm1_sequence.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_sequence.c dsp-core/tests/test_fm1_sequence.c -lm -o $@

test: $(PITCH_TEST) $(SEQUENCE_TEST)
	./$(PITCH_TEST)
	./$(SEQUENCE_TEST)

clean:
	rm -rf $(BUILD_DIR)
