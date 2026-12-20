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
        /* RMS boundary: a sine's RMS is amplitude/sqrt(2). */
        float low[N], high[N];
        make_tone(low,N,48000u,220.0f,0.0110f);
        make_tone(high,N,48000u,220.0f,0.0115f);
        assert(!fm1_pitch_detect_yin(low,N,48000u,diff,cmnd,S,&e));
        assert(e.rms < 0.008f);
        assert(fm1_pitch_detect_yin(high,N,48000u,diff,cmnd,S,&e));
        assert(e.rms >= 0.008f);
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
    puts("FM1 YIN pitch detector tests passed");
    return 0;
}
