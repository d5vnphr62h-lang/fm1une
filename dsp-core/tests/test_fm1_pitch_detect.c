#include "fm1_pitch_detect.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
#define PI 3.14159265358979323846
static void make_tone(float *s, size_t n, uint32_t rate, float hz, float amp) {
    for (size_t i=0;i<n;++i)
        s[i]=amp*sinf((float)(2.0*PI)*hz*(float)i/(float)rate);
}
int main(void) {
    enum { N=2048, S=1024 };
    float samples[N], diff[S], cmnd[S];
    Fm1PitchEstimate e;
    make_tone(samples,N,48000u,220.0f,0.5f);
    assert(fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
    assert(e.voiced==1u && fabsf(e.frequency_hz-220.0f)<2.0f);
    assert(e.confidence>0.85f);
    make_tone(samples,N,44100u,440.0f,0.35f);
    assert(fm1_pitch_detect_yin(samples,N,44100u,diff,cmnd,S,&e));
    assert(fabsf(e.frequency_hz-440.0f)<3.0f);
    memset(samples,0,sizeof(samples));
    assert(!fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
    assert(e.voiced==0u && e.frequency_hz==0.0f && e.rms==0.0f);
    make_tone(samples,N,48000u,220.0f,0.5f);
    assert(!fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S-1u,&e));
    assert(!fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,NULL));
    assert(!fm1_pitch_detect_yin(NULL,N,48000u,diff,cmnd,S,&e));
    samples[10]=NAN;
    assert(!fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
    assert(e.voiced==0u && e.frequency_hz==0.0f);
    make_tone(samples,N,48000u,220.0f,0.5f);
    samples[10]=INFINITY;
    assert(!fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
    assert(e.voiced==0u && e.frequency_hz==0.0f);
    {
        float ls[8192], ld[4096], lc[4096];
        make_tone(ls,8192u,48000u,220.0f,0.5f);
        assert(fm1_pitch_detect_yin(ls,8192u,48000u,ld,lc,4096u,&e));
        assert(fabsf(e.frequency_hz-220.0f)<2.0f);
    }
    {
        float ss[256], sd[128], sc[128];
        make_tone(ss,256u,8000u,220.0f,0.5f);
        assert(fm1_pitch_detect_yin(ss,256u,8000u,sd,sc,128u,&e));
        assert(fabsf(e.frequency_hz-220.0f)<8.0f);
    }
    {
        /* A lower-register note needs the larger direct workspace at 48 kHz. */
        float bass[4096], bd[2048], bc[2048];
        make_tone(bass,4096u,48000u,70.0f,0.45f);
        assert(fm1_pitch_detect_yin(bass,4096u,48000u,bd,bc,2048u,&e));
        assert(fabsf(e.frequency_hz-70.0f)<2.0f);
    }
    {
        /* RMS boundary: a sine's RMS is amplitude/sqrt(2). */
        float low[N], high[N];
        make_tone(low,N,48000u,220.0f,0.0033f);
        make_tone(high,N,48000u,220.0f,0.0037f);
        assert(!fm1_pitch_detect_yin(low,N,48000u,diff,cmnd,S,&e));
        assert(e.rms < 0.0025f);
        assert(fm1_pitch_detect_yin(high,N,48000u,diff,cmnd,S,&e));
        assert(e.rms >= 0.0025f);
    }
    {
        /* DC offset must not become a false pitch estimate. */
        for (size_t i=0;i<N;++i) samples[i]=0.25f;
        assert(!fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
    }
    {
        /* Second harmonic is present, but the fundamental remains detectable. */
        for (size_t i=0;i<N;++i) {
            const float phase=(float)(2.0*PI)*110.0f*(float)i/48000.0f;
            samples[i]=0.35f*sinf(phase)+0.20f*sinf(2.0f*phase);
        }
        assert(fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
        assert(fabsf(e.frequency_hz-110.0f)<5.0f);
    }
    {
        /* Adversarial case: the second harmonic is five times stronger than
         * the fundamental. First-threshold YIN selection used to report 220 Hz. */
        for (size_t i=0;i<N;++i) {
            const float phase=(float)(2.0*PI)*110.0f*(float)i/48000.0f;
            samples[i]=0.10f*sinf(phase)+0.50f*sinf(2.0f*phase);
        }
        assert(fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
        assert(fabsf(e.frequency_hz-110.0f)<3.0f);
    }
    {
        /* Dominant third harmonic must not force a 3x pitch estimate. */
        for (size_t i=0;i<N;++i) {
            const float phase=(float)(2.0*PI)*110.0f*(float)i/48000.0f;
            samples[i]=0.08f*sinf(phase)+0.08f*sinf(2.0f*phase)+
                       0.56f*sinf(3.0f*phase);
        }
        assert(fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
        assert(fabsf(e.frequency_hz-110.0f)<3.0f);
    }
    {
        /* A 5 Hz vibrato around 220 Hz must remain in the correct register. */
        const float vibrato_rate = 5.0f;
        const float depth_hz = 5.0f;
        for (size_t i=0;i<N;++i) {
            const float time=(float)i/48000.0f;
            const float phase=(float)(2.0*PI)*220.0f*time +
                (depth_hz/vibrato_rate)*
                (1.0f-cosf((float)(2.0*PI)*vibrato_rate*time));
            samples[i]=0.4f*sinf(phase);
        }
        assert(fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
        assert(e.frequency_hz>210.0f && e.frequency_hz<230.0f);
    }
    {
        /* Deterministic moderate broadband noise over a voiced tone. */
        uint32_t state=0x12345678u;
        for (size_t i=0;i<N;++i) {
            const float phase=(float)(2.0*PI)*220.0f*(float)i/48000.0f;
            state^=state<<13; state^=state>>17; state^=state<<5;
            const float noise=((float)(state & 0x00FFFFFFu)/8388607.5f)-1.0f;
            samples[i]=0.4f*sinf(phase)+0.05f*noise;
        }
        assert(fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
        assert(fabsf(e.frequency_hz-220.0f)<8.0f);
    }
    {
        /* A short broadband transient must not create a false low subharmonic. */
        make_tone(samples,N,48000u,220.0f,0.4f);
        for (size_t i=500u;i<510u;++i) samples[i]+=1.0f;
        assert(!fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
        assert(e.voiced==0u);
    }
    {
        /* The detector is stateless across host sample-rate changes. */
        make_tone(samples,N,44100u,220.0f,0.4f);
        assert(fm1_pitch_detect_yin(samples,N,44100u,diff,cmnd,S,&e));
        assert(fabsf(e.frequency_hz-220.0f)<3.0f);
        make_tone(samples,N,48000u,220.0f,0.4f);
        assert(fm1_pitch_detect_yin(samples,N,48000u,diff,cmnd,S,&e));
        assert(fabsf(e.frequency_hz-220.0f)<3.0f);
    }

    {
        /* Anti-aliased factor-2 path restores the 65 Hz lower boundary while
         * keeping the YIN core at 2048 samples. */
        float bass[4096], decimated[2048], dd[1024], dc[1024];
        const uint32_t rates[2] = {44100u, 48000u};
        for (size_t r = 0; r < 2u; ++r) {
            make_tone(bass, 4096u, rates[r], 65.0f, 0.35f);
            assert(fm1_pitch_detect_yin_decimated(bass, 4096u, rates[r],
                decimated, 2048u, dd, dc, 1024u, &e));
            assert(fabsf(e.frequency_hz - 65.0f) < 2.0f);
            assert(e.rms > 0.2f);
        }
    }
    {
        /* The low-pass must preserve the fundamental under strong harmonics. */
        float harmonic[4096], decimated[2048], dd[1024], dc[1024];
        const float hz = 110.0f;
        for (size_t i = 0; i < 4096u; ++i) {
            const float phase = (float)(2.0 * PI) * hz * (float)i / 48000.0f;
            harmonic[i] = 0.10f * sinf(phase) + 0.50f * sinf(2.0f * phase) +
                          0.08f * sinf(3.0f * phase);
        }
        assert(fm1_pitch_detect_yin_decimated(harmonic, 4096u, 48000u,
            decimated, 2048u, dd, dc, 1024u, &e));
        assert(fabsf(e.frequency_hz - hz) < 3.0f);
    }
    {
        float frame[4096], decimated[2048], dd[1024], dc[1024];
        make_tone(frame, 4096u, 48000u, 220.0f, 0.0028284271f);
        assert(!fm1_pitch_detect_yin_decimated(frame, 4096u, 48000u,
            decimated, 2048u, dd, dc, 1024u, &e));
        assert(e.rms < 0.0025f);
        make_tone(frame, 4096u, 48000u, 220.0f, 0.0042426407f);
        assert(fm1_pitch_detect_yin_decimated(frame, 4096u, 48000u,
            decimated, 2048u, dd, dc, 1024u, &e));
        assert(e.rms >= 0.0025f);
    }


    {
        /* Independent full-overlap lag-bounded YIN reference path. */
        make_tone(samples, N, 48000u, 220.0f, 0.4f);
        assert(fm1_pitch_detect_yin_lag_bounded(samples, N, 48000u,
            diff, cmnd, S, &e));
        assert(e.voiced == 1u && fabsf(e.frequency_hz - 220.0f) < 3.0f);

        make_tone(samples, N, 44100u, 440.0f, 0.35f);
        assert(fm1_pitch_detect_yin_lag_bounded(samples, N, 44100u,
            diff, cmnd, S, &e));
        assert(fabsf(e.frequency_hz - 440.0f) < 4.0f);

        /* The full-overlap path must retain fundamental selection under
         * dominant second and third harmonics. */
        for (size_t i = 0; i < N; ++i) {
            const float phase = (float)(2.0 * PI) * 110.0f * (float)i / 48000.0f;
            samples[i] = 0.10f * sinf(phase) + 0.50f * sinf(2.0f * phase) +
                         0.08f * sinf(3.0f * phase);
        }
        assert(fm1_pitch_detect_yin_lag_bounded(samples, N, 48000u,
            diff, cmnd, S, &e));
        assert(fabsf(e.frequency_hz - 110.0f) < 5.0f);

        memset(samples, 0, sizeof(samples));
        assert(!fm1_pitch_detect_yin_lag_bounded(samples, N, 48000u,
            diff, cmnd, S, &e));
        assert(e.voiced == 0u);
        assert(!fm1_pitch_detect_yin_lag_bounded(NULL, N, 48000u,
            diff, cmnd, S, &e));
        assert(!fm1_pitch_detect_yin_lag_bounded(samples, N, 48000u,
            diff, cmnd, S - 1u, &e));
    }
    {
        /* 4096-sample window is required to meet 65 Hz with the 3.5-cycle
         * guard at 44.1/48 kHz. */
        float bass[4096], bd[2048], bc[2048];
        const uint32_t rates[2] = {44100u, 48000u};
        for (size_t r = 0; r < 2u; ++r) {
            make_tone(bass, 4096u, rates[r], 65.0f, 0.35f);
            assert(fm1_pitch_detect_yin_lag_bounded(bass, 4096u, rates[r],
                bd, bc, 2048u, &e));
            assert(fabsf(e.frequency_hz - 65.0f) < 2.5f);
        }
    }

    puts("FM1 YIN pitch detector tests passed");
    return 0;
}
