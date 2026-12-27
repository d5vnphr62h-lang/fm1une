/* Isolated FM-1 target build probe.
 * The default profile renders silence. The separate APP_PROBE_TONE CI profile emits a
 * deterministic low-level triangle tone. Neither profile imports or executes FM Tune DSP.
 */
#include <stdint.h>

static uint32_t key_state;
static uint32_t button_state;
static uint8_t redraw;
#ifdef APP_PROBE_TONE
static uint32_t tone_phase;
#endif

static void draw_cpu_clock(void)
{
    uint32_t value = plat_cpu_khz();
    char text[20] = "CPU: ";
    char digits[10];
    uint32_t count = 0, i, pos = 5;

    if (!value) {
        cv_text(8, 112, &FONT_XS, "CPU: UNKNOWN", C_GRAY);
        return;
    }
    do {
        digits[count++] = (char)('0' + value % 10u);
        value /= 10u;
    } while (value && count < sizeof digits);
    for (i = count; i > 0; i--)
        text[pos++] = digits[i - 1u];
    text[pos++] = ' ';
    text[pos++] = 'k';
    text[pos++] = 'H';
    text[pos++] = 'z';
    text[pos] = '\0';
    cv_text(8, 112, &FONT_XS, text, C_GRAY);
}

static void draw_probe(void)
{
    uint32_t k;
    cv_begin(240, 144, C_BLACK);
    cv_text(8, 6, &FONT_B, APP_NAME, C_WHITE);
    cv_text(8, 30, &FONT_XS, "ISOLATED TARGET BUILD", C_HI);
    cv_text(8, 48, &FONT_XS, "27-KEY INPUT MONITOR", C_GRAY);
    for (k = 0; k < NKEYS; k++) {
        int32_t x = 5 + (int32_t)(k % 9u) * 26;
        int32_t y = 68 + (int32_t)(k / 9u) * 22;
        uint16_t fill = (key_state & (1u << k)) ? C_HI : C_LINE;
        cv_rect(x, y, 21, 15, fill);
    }
    draw_cpu_clock();
#ifdef APP_PROBE_TONE
    cv_text(8, 132, &FONT_XS, "TONE TEST: 440 HZ NOMINAL", C_GRAY);
#else
    cv_text(8, 132, &FONT_XS, "SILENT AUDIO / INPUT PROBE", C_GRAY);
#endif
    cv_blit(0, 32);
}

void app_init(void)
{
    key_state = 0;
    button_state = 0;
    redraw = 1;
#ifdef APP_PROBE_TONE
    tone_phase = 0;
#endif
}

void app_render(int32_t *lr, uint32_t n, uint32_t master_q12)
{
    uint32_t i;
    (void)master_q12;
#ifdef APP_PROBE_TONE
    for (i = 0; i < n; i++) {
        uint32_t ramp;
        int32_t triangle, sample;
        tone_phase += 42852281u; /* 440 Hz at the nominal 44,100 Hz render rate */
        ramp = tone_phase >> 16;
        triangle = ramp < 32768u ? (int32_t)ramp : (int32_t)(65535u - ramp);
        sample = (triangle - 16384) * 50; /* approximately 9.8% of signed 24-bit full scale */
        lr[2u * i] = sample;
        lr[2u * i + 1u] = sample;
    }
#else
    for (i = 0; i < n * 2u; i++)
        lr[i] = 0;
#endif
}

void app_panic(void)
{
    /* The audio callback is already silent; no shared UI state is touched here. */
}

void app_ui_init(void)
{
    touch_on(1);
    lcd_fill(0, 0, 240, 240, C_BLACK);
    redraw = 1;
    draw_probe();
    redraw = 0;
}

void app_input_only(void)
{
    uint32_t next_keys, next_buttons, i;
    touch_poll();
    next_keys = touch_keys();
    next_buttons = plat_buttons();
    if (next_keys != key_state || next_buttons != button_state)
        redraw = 1;
    key_state = next_keys;
    button_state = next_buttons;
    for (i = 0; i < NE; i++)
        if (plat_enc((int)i))
            redraw = 1;
    plat_leds(button_state, key_state);
}

void app_frame(void)
{
    app_input_only();
    if (redraw) {
        draw_probe();
        redraw = 0;
    }
}

void app_say(const char *a, const char *b)
{
    if (!ann_on())
        return;
    if (a && a[0])
        ann_say(a, 0, ANN_NOW);
    if (b && b[0])
        ann_say(b, 0, ANN_NOW);
}
