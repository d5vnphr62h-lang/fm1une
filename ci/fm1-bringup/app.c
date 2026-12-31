/* Isolated FM-1 target build probe.
 * The default profile renders silence. The separate APP_PROBE_TONE CI profile emits a
 * deterministic low-level triangle tone. Neither profile imports or executes FM Tune DSP.
 */
#include <stdint.h>

static uint32_t key_state;
static uint32_t button_state;
static uint8_t redraw;
static uint32_t stats_refresh_ticks;
static volatile uint32_t probe_render_count;
static volatile uint32_t probe_render_max_ticks;
static volatile uint32_t probe_render_max_gap_ticks;
static volatile uint32_t probe_last_start_ticks;
static volatile uint32_t probe_have_last_start;
#ifdef APP_PROBE_TONE
static uint32_t tone_phase;
#endif

static uint32_t append_u32(char *out, uint32_t pos, uint32_t value)
{
    char digits[10];
    uint32_t count = 0, i;
    do {
        digits[count++] = (char)('0' + value % 10u);
        value /= 10u;
    } while (value && count < sizeof digits);
    for (i = count; i > 0; i--)
        out[pos++] = digits[i - 1u];
    out[pos] = '\0';
    return pos;
}

static void draw_cpu_clock(void)
{
    uint32_t value = plat_cpu_khz();
    char text[20] = "CPU: ";
    uint32_t pos = 5;
    if (!value) {
        cv_text(8, 104, &FONT_XS, "CPU: UNKNOWN", C_GRAY);
        return;
    }
    pos = append_u32(text, pos, value);
    text[pos++] = ' ';
    text[pos++] = 'k';
    text[pos++] = 'H';
    text[pos++] = 'z';
    text[pos] = '\0';
    cv_text(8, 104, &FONT_XS, text, C_GRAY);
}

static void draw_probe(void)
{
    uint32_t k, lock_state;
    uint32_t count, max_ticks, max_gap_ticks, xruns;
    char line1[32] = "R:";
    char line2[32] = "G:";
    uint32_t p1 = 2, p2 = 2;

    lock_state = plat_lock();
    count = probe_render_count;
    max_ticks = probe_render_max_ticks;
    max_gap_ticks = probe_render_max_gap_ticks;
    plat_unlock(lock_state);
    xruns = plat_xruns();

    p1 = append_u32(line1, p1, count);
    line1[p1++] = ' ';
    line1[p1++] = 'D';
    line1[p1++] = ':';
    p1 = append_u32(line1, p1, (max_ticks + 12u) / 24u);
    line1[p1++] = 'u';
    line1[p1] = '\0';

    p2 = append_u32(line2, p2, (max_gap_ticks + 12u) / 24u);
    line2[p2++] = 'u';
    line2[p2++] = ' ';
    line2[p2++] = 'X';
    line2[p2++] = ':';
    p2 = append_u32(line2, p2, xruns);
    line2[p2] = '\0';

    cv_begin(240, 144, C_BLACK);
    cv_text(8, 6, &FONT_B, APP_NAME, C_WHITE);
    cv_text(8, 30, &FONT_XS, "ISOLATED TARGET BUILD", C_HI);
    cv_text(8, 48, &FONT_XS, "27-KEY INPUT MONITOR", C_GRAY);
    for (k = 0; k < NKEYS; k++) {
        int32_t x = 5 + (int32_t)(k % 9u) * 26;
        int32_t y = 56 + (int32_t)(k / 9u) * 16;
        uint16_t fill = (key_state & (1u << k)) ? C_HI : C_LINE;
        cv_rect(x, y, 21, 12, fill);
    }
    draw_cpu_clock();
    cv_text(8, 118, &FONT_XS, line1, C_GRAY);
    cv_text(8, 130, &FONT_XS, line2, C_GRAY);
    cv_blit(0, 32);
}

void app_init(void)
{
    key_state = 0;
    button_state = 0;
    redraw = 1;
    stats_refresh_ticks = 0;
    probe_render_count = 0;
    probe_render_max_ticks = 0;
    probe_render_max_gap_ticks = 0;
    probe_last_start_ticks = 0;
    probe_have_last_start = 0;
#ifdef APP_PROBE_TONE
    tone_phase = 0;
#endif
}

void app_render(int32_t *lr, uint32_t n, uint32_t master_q12)
{
    uint32_t i;
    uint32_t started = plat_ticks24();
    (void)master_q12;

    if (probe_have_last_start) {
        uint32_t gap = started - probe_last_start_ticks;
        if (gap > probe_render_max_gap_ticks)
            probe_render_max_gap_ticks = gap;
    }
    probe_last_start_ticks = started;
    probe_have_last_start = 1;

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

    {
        uint32_t elapsed = plat_ticks24() - started;
        if (elapsed > probe_render_max_ticks)
            probe_render_max_ticks = elapsed;
        probe_render_count++;
    }
}

void app_panic(void)
{
    /* No shared UI state is touched from the audio callback. */
}

void app_ui_init(void)
{
    touch_on(1);
    lcd_fill(0, 0, 240, 240, C_BLACK);
    stats_refresh_ticks = plat_ticks24();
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
    uint32_t now;
    app_input_only();
    now = plat_ticks24();
    if ((uint32_t)(now - stats_refresh_ticks) >= 24000000u) {
        stats_refresh_ticks = now;
        redraw = 1;
    }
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
