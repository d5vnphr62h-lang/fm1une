CC ?= cc
CFLAGS ?= -O2 -Wall -Wextra -Wpedantic -Werror -std=c11
BUILD_DIR := build
TEST_BIN := $(BUILD_DIR)/test_fm1_pitch

.PHONY: all test clean
all: test

$(TEST_BIN): dsp-core/src/fm1_pitch.c dsp-core/tests/test_fm1_pitch.c dsp-core/include/fm1_pitch.h
	@mkdir -p $(BUILD_DIR)
	$(CC) $(CFLAGS) -Idsp-core/include dsp-core/src/fm1_pitch.c dsp-core/tests/test_fm1_pitch.c -lm -o $@

test: $(TEST_BIN)
	./$(TEST_BIN)

clean:
	rm -rf $(BUILD_DIR)
