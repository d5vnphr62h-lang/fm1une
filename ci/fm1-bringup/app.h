/* Isolated, CI-only FM-1 target bring-up probe. */
#pragma once
#include <stdint.h>
#include "plat.h"

#define APP_NAME "FM1UNE PROBE"
#define APP_SPLASH_RGB RGB(64, 112, 160)
#define APP_BLOCK 256u
#define APP_TOUCH
#define APP_CPU_KHZ

/* Preserve the platform-owned panel and pairing storage locations. */
enum { OBJ_SETTINGS, OBJ_PANEL, OBJ_BLE, OBJ_NOBJ };
#define APP_STORE_MAP {0xFC000u, 0xDC000u, 0xDE000u}

/* fm1-base application contract. */
void app_init(void);
void app_render(int32_t *lr, uint32_t n, uint32_t master_q12);
void app_panic(void);
void app_ui_init(void);
void app_frame(void);
void app_input_only(void);
void app_say(const char *a, const char *b);
