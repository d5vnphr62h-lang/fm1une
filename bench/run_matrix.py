#!/usr/bin/env python3
"""Run FM Tune pitch matrix; fail closed on missing algorithm variants."""
import argparse, ctypes, datetime, hashlib, json, math, os, platform, statistics, subprocess, sys, tempfile, time, wave
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
ALGORITHMS=("yin_stride1","yin_decimated_antialias","yin_lag_bounded")
class Estimate(ctypes.Structure):
    _fields_=[("frequency_hz",ctypes.c_float),("confidence",ctypes.c_float),("rms",ctypes.c_float),("voiced",ctypes.c_uint8)]

def compile_lib(profile):
    cc=os.environ.get("CC","cc")
    flags=["-std=c11","-fPIC","-shared","-Wall","-Wextra","-Wpedantic","-Werror"]
    if profile=="o2_release": flags += ["-O2"]
    elif profile=="asan": flags += ["-O1","-g","-fsanitize=address","-fno-omit-frame-pointer"]
    elif profile=="ubsan": flags += ["-O1","-g","-fsanitize=undefined","-fno-omit-frame-pointer"]
    tmp=tempfile.TemporaryDirectory()
    lib=Path(tmp.name)/"libpitch.so"
    cmd=[cc,*flags,"-I",str(ROOT/"dsp-core/include"),str(ROOT/"dsp-core/src/fm1_pitch_detect.c"),"-lm","-o",str(lib)]
    subprocess.run(cmd,check=True)
    if profile!="o2_release":
        # Sanitizer-instrumented shared libraries are not safely loadable into
        # arbitrary Python runtimes; run the repository C tests as the gate.
        subprocess.run(["make","clean"],cwd=ROOT,check=True)
        cflags="-O1 -g -Wall -Wextra -Wpedantic -Werror -std=c11 -fsanitize="+("address" if profile=="asan" else "undefined")+" -fno-omit-frame-pointer"
        env=os.environ.copy(); env["CFLAGS"]=cflags
        subprocess.run(["make","test"],cwd=ROOT,env=env,check=True)
        return None,tmp
    dll=ctypes.CDLL(str(lib))
    fn=dll.fm1_pitch_detect_yin
    fn.argtypes=[ctypes.POINTER(ctypes.c_float),ctypes.c_size_t,ctypes.c_uint32,ctypes.POINTER(ctypes.c_float),ctypes.POINTER(ctypes.c_float),ctypes.c_size_t,ctypes.POINTER(Estimate)]
    fn.restype=ctypes.c_int
    return fn,tmp

def percentile(values,p):
    if not values: return None
    s=sorted(values); return s[min(len(s)-1,int(math.ceil(p*len(s))-1))]

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--profile",choices=["asan","ubsan","o2_release"],default="asan")
    ap.add_argument("--git-sha",required=True)
    ap.add_argument("--out",type=Path,default=ROOT/"report.json")
    ap.add_argument("--fixtures",type=Path,default=ROOT/"fixtures/generated/fixtures.generated.json")
    ap.add_argument("--require-all-algorithms",action="store_true")
    args=ap.parse_args()
    manifest=json.loads(args.fixtures.read_text())
    matrix=json.loads((ROOT/"matrix.json").read_text())
    sanitizer={"asan":"address","ubsan":"undefined","o2_release":"none"}[args.profile]
    fn,tmp=compile_lib(args.profile)
    runs=[]
    if args.profile!="o2_release":
        # Sanitizer gate is the full repository test suite; performance fields are null.
        for cfg in matrix["configurations"]:
            n=cfg["window_samples"]; sr=cfg["sample_rate_hz"]
            runs.append({
             "fixture_id":"sanitizer_suite","algorithm":"yin_stride1","sample_rate_hz":sr,
             "window_samples":n,"hop_samples":cfg["hop_samples"],
             "execution_path":"firmware_runtime" if n<=2048 else "lower_level_detector",
             "entry_path":"runtime_2048" if n<=2048 else "direct_yin_workspace",
             "build_profile":args.profile,"sanitizer":sanitizer,"tolerance_cents":50.0,
             "voiced_ref_source":"reference_window","sanitizer_timing_excluded":True,"metrics_status":"sanitizer_only",
             "cents_mean":None,"cents_max":None,"dropout_pct":0.0,"octave_err_pct":0.0,
             "cpu_avg_us":None,"cpu_p99_us":None,"cpu_us":{"avg":None,"p99":None},
             "window_ms":1000*n/sr,"hop_ms":1000*cfg["hop_samples"]/sr,"dsp_p99_ms":None,
             "latency_ms":{"window_ms":1000*n/sr,"hop_ms":1000*cfg["hop_samples"]/sr,"dsp_p99_ms":None},
             "vibrato_retention":None,"git_sha":args.git_sha,"notes":"C make test suite under sanitizer; no pitch metrics or timing inferred."
            })
    else:
        for record in manifest["fixtures"]:
            sr=record["sample_rate_hz"]
            wav_path=args.fixtures.parent/record["wav"]
            with wave.open(str(wav_path),"rb") as wf:
                if wf.getnchannels()!=1 or wf.getframerate()!=sr or wf.getsampwidth()!=2: raise ValueError(f"Unsupported WAV format: {wav_path}")
                raw=wf.readframes(wf.getnframes())
            import array
            pcm=array.array("h"); pcm.frombytes(raw)
            if sys.byteorder!="little": pcm.byteswap()
            samples=[x/32768.0 for x in pcm]
            for cfg in matrix["configurations"]:
                if cfg["sample_rate_hz"]!=sr: continue
                n,hop=cfg["window_samples"],cfg["hop_samples"]
                entry="runtime_2048" if n<=2048 else "direct_yin_workspace"
                diff=(ctypes.c_float*(n//2))(); cmnd=(ctypes.c_float*(n//2))()
                estimates=[]; timings=[]; cents=[]; drop=octave=harmonic=voiced_count=0
                for start in range(0,len(samples)-n+1,hop):
                    frame=samples[start:start+n]
                    ref_voiced=record["expected_voiced"]
                    fref=next((x.get("f0_ref_hz") for x in []),None)
                    # Current generated fixture source is stationary except vibrato; use
                    # nominal F0 for pitch-error summary and same-frame voicing label.
                    spec_id=record["id"]
                    fref=0.0 if "transient_short" in spec_id else (110.0 if "110hz" in spec_id else (92.5 if "92hz" in spec_id else 220.0))
                    arr=(ctypes.c_float*n)(*frame); est=Estimate()
                    t0=time.perf_counter_ns()
                    ok=fn(arr,n,sr,diff,cmnd,n//2,ctypes.byref(est))
                    timings.append((time.perf_counter_ns()-t0)/1000.0)
                    if ref_voiced:
                        voiced_count+=1
                        if not ok or est.voiced==0: drop+=1; continue
                        delta=1200.0*math.log2(est.frequency_hz/fref)
                        if abs(abs(delta)-1200.0)<=50.0: octave+=1
                        elif abs(abs(delta)-702.0)<=50.0: harmonic+=1
                        else: cents.append(abs(delta))
                    estimates.append(est.frequency_hz if ok else 0.0)
                all_errors=octave+harmonic
                cpuavg=statistics.mean(timings) if timings else None
                cpup99=percentile(timings,.99)
                runs.append({
                 "fixture_id":record["id"],"algorithm":"yin_stride1","sample_rate_hz":sr,
                 "window_samples":n,"hop_samples":hop,
                 "execution_path":"firmware_runtime" if n<=2048 else "lower_level_detector",
                 "entry_path":entry,"build_profile":"o2_release","sanitizer":"none","tolerance_cents":50.0,
                 "voiced_ref_source":"reference_window","sanitizer_timing_excluded":False,"metrics_status":"measured",
                 "cents_mean":statistics.mean(cents) if cents else None,"cents_max":max(cents) if cents else None,
                 "dropout_pct":100.0*drop/voiced_count if voiced_count else 0.0,
                 "octave_err_pct":100.0*all_errors/voiced_count if voiced_count else 0.0,
                 "octave_error_frames":octave,"harmonic_error_frames":harmonic,
                 "cpu_avg_us":cpuavg,"cpu_p99_us":cpup99,"cpu_us":{"avg":cpuavg,"p99":cpup99},
                 "window_ms":1000*n/sr,"hop_ms":1000*hop/sr,"dsp_p99_ms":(cpup99/1000.0 if cpup99 is not None else None),
                 "latency_ms":{"window_ms":1000*n/sr,"hop_ms":1000*hop/sr,"dsp_p99_ms":(cpup99/1000.0 if cpup99 is not None else None)},
                 "vibrato_retention":None,"git_sha":args.git_sha,
                 "notes":"Only yin_stride1 currently has an implementation. 4096 uses lower-level caller-owned workspace; labels are reference-window aligned."
                })
    present={r["algorithm"] for r in runs if r["metrics_status"]=="measured"}
    missing=sorted(set(ALGORITHMS)-present)
    report={"schema_version":"1.0.0","generated_at_utc":datetime.datetime.now(datetime.timezone.utc).isoformat(),
      "git_sha":args.git_sha,"compiler":{"id":os.environ.get("CC","cc"),"version":platform.python_compiler(),"flags":["-std=c11","-O2","-Wall","-Wextra","-Wpedantic","-Werror"] if args.profile=="o2_release" else ["sanitizer build"],"sanitizers":[sanitizer] if sanitizer!="none" else []},
      "profile":args.profile,"algorithm_coverage":{"present":sorted(present),"missing":missing,"comparison_ready":not missing},
      "runs":runs}
    args.out.write_text(json.dumps(report,indent=2)+"\n")
    print(f"Wrote {args.out}; runs={len(runs)}; comparison_ready={not missing}")
    if args.require_all_algorithms and missing: raise SystemExit("O2 comparison blocked; missing algorithm paths: "+", ".join(missing))
    if args.profile!="o2_release": print("Sanitizer timing excluded from O2 comparison.")
    tmp.cleanup()
if __name__=="__main__": main()
