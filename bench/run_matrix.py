#!/usr/bin/env python3
"""Run FM Tune pitch matrix; sanitizer profiles execute the generated WAV corpus."""
import argparse, array, csv, ctypes, datetime, hashlib, json, math, os, statistics, subprocess, sys, tempfile, time, wave
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
ALGORITHMS=("yin_stride1","yin_decimated_antialias","yin_lag_bounded")
class Estimate(ctypes.Structure):
    _fields_=[("frequency_hz",ctypes.c_float),("confidence",ctypes.c_float),("rms",ctypes.c_float),("voiced",ctypes.c_uint8)]

def compile_lib(profile):
    cc=os.environ.get("CC","cc")
    flags=["-std=c11","-Wall","-Wextra","-Wpedantic","-Werror"]
    tmp=tempfile.TemporaryDirectory()
    if profile in ("asan","ubsan"):
        sanitizer="address" if profile=="asan" else "undefined"
        flags += ["-O1","-g","-fsanitize="+sanitizer,"-fno-sanitize-recover=all","-fno-omit-frame-pointer"]
        exe=Path(tmp.name)/"sanitizer_fixture_runner"
        sources=[
          "dsp-core/src/fm1_pitch.c","dsp-core/src/fm1_sequence.c",
          "dsp-core/src/fm1_pitch_shifter.c","dsp-core/src/fm1_dynamics.c",
          "dsp-core/src/fm1_eq.c","dsp-core/src/fm1_pitch_detect.c",
          "firmware/portable/fm1_firmware_runtime.c","bench/sanitizer_fixture_runner.c"
        ]
        cmd=[cc,*flags,"-I",str(ROOT/"dsp-core/include"),"-I",str(ROOT/"firmware/portable"),
             *[str(ROOT/p) for p in sources],"-lm","-o",str(exe)]
        subprocess.run(cmd,check=True)
        cflags="-O1 -g -Wall -Wextra -Wpedantic -Werror -std=c11 -fsanitize="+sanitizer+" -fno-sanitize-recover=all -fno-omit-frame-pointer"
        env=os.environ.copy(); env["CFLAGS"]=cflags
        subprocess.run(["make","clean"],cwd=ROOT,env=env,check=True)
        subprocess.run(["make","test"],cwd=ROOT,env=env,check=True)
        return {"sanitizer":exe},tmp
    flags += ["-fPIC","-shared","-O2"]
    lib=Path(tmp.name)/"libpitch.so"
    wrapper=Path(tmp.name)/"bench_wrapper.c"
    wrapper.write_text(r'''
#include "fm1_firmware_runtime.h"
#include <stddef.h>
static Fm1FirmwareRuntime runtime_state;
static Fm1PitchDetectWorkspace runtime_workspace;
static float direct_difference[2048];
static float direct_cmnd[2048];
void fm1_bench_init(void) { fm1_fw_runtime_init(&runtime_state, NULL); }
int fm1_bench_detect_stride1(const float *samples, size_t count, unsigned rate,
                             Fm1PitchEstimate *estimate) {
    if (count <= 2048u)
        return fm1_fw_runtime_detect_pitch(&runtime_state, &runtime_workspace,
                                           samples, (uint32_t)count, rate, estimate);
    return fm1_pitch_detect_yin(samples, count, rate, direct_difference,
                                direct_cmnd, 2048u, estimate);
}
int fm1_bench_detect_decimated(const float *samples, size_t count, unsigned rate,
                               Fm1PitchEstimate *estimate) {
    if (count != 4096u) return 0;
    return fm1_fw_runtime_detect_pitch_decimated(&runtime_state, &runtime_workspace,
                                                  samples, (uint32_t)count, rate, estimate);
}
int fm1_bench_detect_lag_bounded(const float *samples, size_t count, unsigned rate,
                                 Fm1PitchEstimate *estimate) {
    if (count <= 2048u)
        return fm1_pitch_detect_yin_lag_bounded(samples, count, rate,
            runtime_workspace.difference, runtime_workspace.cmnd, 1024u, estimate);
    return fm1_pitch_detect_yin_lag_bounded(samples, count, rate,
        direct_difference, direct_cmnd, 2048u, estimate);
}
''')
    sources=["dsp-core/src/fm1_pitch.c","dsp-core/src/fm1_sequence.c",
      "dsp-core/src/fm1_pitch_shifter.c","dsp-core/src/fm1_dynamics.c",
      "dsp-core/src/fm1_eq.c","dsp-core/src/fm1_pitch_detect.c",
      "firmware/portable/fm1_firmware_runtime.c",str(wrapper)]
    subprocess.run([cc,*flags,"-I",str(ROOT/"dsp-core/include"),"-I",str(ROOT/"firmware/portable"),
      *[str(ROOT/p) if not p.startswith("/") else p for p in sources],"-lm","-o",str(lib)],check=True)
    dll=ctypes.CDLL(str(lib))
    dll.fm1_bench_init.argtypes=[]; dll.fm1_bench_init()
    signature=[ctypes.POINTER(ctypes.c_float),ctypes.c_size_t,ctypes.c_uint,ctypes.POINTER(Estimate)]
    detectors={}
    for algorithm, symbol in (("yin_stride1","fm1_bench_detect_stride1"),
                              ("yin_decimated_antialias","fm1_bench_detect_decimated"),
                              ("yin_lag_bounded","fm1_bench_detect_lag_bounded")):
        fn=getattr(dll,symbol); fn.argtypes=signature; fn.restype=ctypes.c_int
        detectors[algorithm]=fn
    return detectors,tmp

def percentile(values,p):
    if not values: return None
    s=sorted(values); return s[min(len(s)-1,int(math.ceil(p*len(s))-1))]

def load_pcm(path, expected_rate):
    with wave.open(str(path),"rb") as wf:
        if wf.getnchannels()!=1 or wf.getframerate()!=expected_rate or wf.getsampwidth()!=2:
            raise ValueError(f"Unsupported WAV format: {path}")
        raw=wf.readframes(wf.getnframes())
    pcm=array.array("h"); pcm.frombytes(raw)
    if sys.byteorder!="little": pcm.byteswap()
    return [x/32768.0 for x in pcm]

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--profile",choices=["asan","ubsan","o2_release"],default="asan")
    ap.add_argument("--git-sha",required=True)
    ap.add_argument("--out",type=Path,default=ROOT/"report.json")
    ap.add_argument("--fixtures",type=Path,default=ROOT/"bench/fixtures/generated/fixtures.generated.json")
    ap.add_argument("--require-all-algorithms",action="store_true")
    args=ap.parse_args()
    manifest=json.loads(args.fixtures.read_text())
    if manifest.get("git_sha") != args.git_sha:
        raise SystemExit("Fixture manifest git_sha does not match requested source SHA")
    for record in manifest["fixtures"]:
        for filename, hash_key in ((record["wav"], "sha256_wav"), (record["labels"], "sha256_labels")):
            fixture_path=args.fixtures.parent/filename
            digest=hashlib.sha256(fixture_path.read_bytes()).hexdigest()
            if digest != record[hash_key]:
                raise SystemExit(f"Fixture checksum mismatch: {fixture_path}")
    matrix=json.loads((ROOT/"bench/matrix.json").read_text())
    sanitizer={"asan":"address","ubsan":"undefined","o2_release":"none"}[args.profile]
    detectors,tmp=compile_lib(args.profile)
    runs=[]
    if args.profile!="o2_release":
        exe=fn
        for record in manifest["fixtures"]:
            sr=record["sample_rate_hz"]
            samples=load_pcm(args.fixtures.parent/record["wav"],sr)
            raw_path=Path(tmp.name)/(record["id"]+"_"+str(sr)+".f32")
            with raw_path.open("wb") as raw_file:
                packed=array.array("f",samples)
                if sys.byteorder!="little": packed.byteswap()
                packed.tofile(raw_file)
            for cfg in matrix["configurations"]:
                if cfg["sample_rate_hz"]!=sr: continue
                n,hop=cfg["window_samples"],cfg["hop_samples"]
                subprocess.run([str(detectors["sanitizer"]),str(raw_path),str(len(samples)),str(n),str(hop),str(sr)],check=True)
                runs.append({
                 "fixture_id":record["id"],"algorithm":"yin_stride1","sample_rate_hz":sr,
                 "window_samples":n,"hop_samples":hop,
                 "execution_path":"firmware_runtime" if n<=2048 else "lower_level_detector",
                 "entry_path":"runtime_2048" if n<=2048 else "direct_yin_workspace",
                 "build_profile":args.profile,"sanitizer":sanitizer,"tolerance_cents":50.0,
                 "voiced_ref_source":"reference_window","sanitizer_timing_excluded":True,"metrics_status":"sanitizer_only",
                 "cents_mean":None,"cents_max":None,"dropout_pct":None,"octave_err_pct":None,
                 "cpu_avg_us":None,"cpu_p99_us":None,"cpu_us":{"avg":None,"p99":None},
                 "window_ms":1000*n/sr,"hop_ms":1000*hop/sr,"dsp_p99_ms":None,
                 "latency_ms":{"window_ms":1000*n/sr,"hop_ms":1000*hop/sr,"dsp_p99_ms":None},
                 "vibrato_retention":None,"git_sha":args.git_sha,
                 "notes":"Generated WAV fixture decoded and every matrix frame executed under this sanitizer; metrics/timing intentionally excluded."
                })
    else:
        for record in manifest["fixtures"]:
            sr=record["sample_rate_hz"]
            samples=load_pcm(args.fixtures.parent/record["wav"],sr)
            labels={}
            with (args.fixtures.parent/record["labels"]).open(newline="") as label_file:
                for label in csv.DictReader(label_file):
                    key=(int(label["window_samples"]),int(label["hop_samples"]),int(label["frame_start_sample"]))
                    labels[key]=(bool(int(label["voiced_ref"])),float(label["f0_ref_hz"]) if label["f0_ref_hz"] else None,bool(int(label["expected_guarded_drop"])))
            for cfg in matrix["configurations"]:
                if cfg["sample_rate_hz"]!=sr: continue
                n,hop=cfg["window_samples"],cfg["hop_samples"]
                entry="runtime_2048" if n<=2048 else "direct_yin_workspace"
                algorithms_for_cfg=("yin_stride1","yin_decimated_antialias","yin_lag_bounded") if n==4096 else ("yin_stride1","yin_lag_bounded")
                for algorithm in algorithms_for_cfg:
                    detector=detectors[algorithm]
                    timings=[]; cents=[]; drop=octave=harmonic=voiced_count=0; guarded_frames=guarded_drops=0; unvoiced_count=false_positive=0
                    for start in range(0,len(samples)-n+1,hop):
                        frame=samples[start:start+n]
                        ref_voiced,fref,expected_guard=labels.get((n,hop,start),(False,None,False))
                        arr=(ctypes.c_float*n)(*frame); est=Estimate()
                        t0=time.perf_counter_ns(); ok=detector(arr,n,sr,ctypes.byref(est))
                        timings.append((time.perf_counter_ns()-t0)/1000.0)
                        if not ref_voiced:
                            unvoiced_count+=1
                            if ok and est.voiced:
                                false_positive+=1
                            continue
                        if ref_voiced and fref is not None and expected_guard:
                            guarded_frames+=1
                            if not ok or est.voiced==0: guarded_drops+=1
                            continue
                        if ref_voiced and fref is not None:
                            voiced_count+=1
                            if not ok or est.voiced==0: drop+=1; continue
                            delta=1200.0*math.log2(est.frequency_hz/fref)
                            if abs(abs(delta)-1200.0)<=50.0: octave+=1
                            elif abs(abs(delta)-702.0)<=50.0: harmonic+=1
                            else: cents.append(abs(delta))
                    all_errors=octave+harmonic
                    cpuavg=statistics.mean(timings) if timings else None; cpup99=percentile(timings,.99)
                    runs.append({
                     "fixture_id":record["id"],"algorithm":algorithm,"sample_rate_hz":sr,
                     "window_samples":n,"hop_samples":hop,
                     "execution_path":"firmware_runtime" if algorithm=="yin_decimated_antialias" else "lower_level_detector",
                     "entry_path":"runtime_decimated_4096" if algorithm=="yin_decimated_antialias" else ("direct_lag_bounded_workspace" if algorithm=="yin_lag_bounded" else ("runtime_2048" if n<=2048 else "direct_yin_workspace")),
                     "build_profile":"o2_release","sanitizer":"none","tolerance_cents":50.0,
                     "voiced_ref_source":"reference_window","sanitizer_timing_excluded":False,"metrics_status":"measured",
                     "cents_mean":statistics.mean(cents) if cents else None,"cents_max":max(cents) if cents else None,
                     "dropout_pct":100.0*drop/voiced_count if voiced_count else 0.0,
                     "dropout_pct_voiced_only":100.0*drop/voiced_count if voiced_count else 0.0,
                     "eligible_voiced_frames":voiced_count,
                     "expected_guarded_drop_frames":guarded_frames,"guarded_drop_pct":100.0*guarded_drops/guarded_frames if guarded_frames else None,
                     "unvoiced_ref_frames":unvoiced_count,"false_positive_frames":false_positive,
                     "false_positive_pct_unvoiced_only":100.0*false_positive/unvoiced_count if unvoiced_count else None,
                     "octave_err_pct":100.0*all_errors/voiced_count if voiced_count else 0.0,
                     "octave_error_frames":octave,"harmonic_error_frames":harmonic,
                     "cpu_avg_us":cpuavg,"cpu_p99_us":cpup99,"cpu_us":{"avg":cpuavg,"p99":cpup99},
                     "window_ms":1000*n/sr,"hop_ms":1000*hop/sr,"dsp_p99_ms":cpup99/1000.0 if cpup99 is not None else None,
                     "latency_ms":{"window_ms":1000*n/sr,"hop_ms":1000*hop/sr,"dsp_p99_ms":cpup99/1000.0 if cpup99 is not None else None},
                     "vibrato_retention":None,"git_sha":args.git_sha,
                     "notes":"O2 host measurement. Decimated YIN uses the portable firmware runtime's 4096-sample anti-aliased path; stride-1 uses the existing runtime for <=2048 and caller-owned lower-level YIN workspace for 4096. ctypes timing includes marshalling and call-boundary overhead; not target-MCU timing."
                    })
    present={r["algorithm"] for r in runs if r["metrics_status"]=="measured"}
    if args.profile=="o2_release" and not any(r["algorithm"]=="yin_decimated_antialias" for r in runs):
        print("NOTE: decimated YIN has no compatible 4096-sample configuration in the selected fixture set.")
    missing=sorted(set(ALGORITHMS)-present)
    cc=os.environ.get("CC","cc")
    version=subprocess.run([cc,"--version"],capture_output=True,text=True,check=True).stdout.splitlines()[0]
    report={"schema_version":"1.0.0","generated_at_utc":datetime.datetime.now(datetime.timezone.utc).isoformat(),
      "git_sha":args.git_sha,"compiler":{"id":cc,"version":version,"flags":["-std=c11","-O2","-Wall","-Wextra","-Wpedantic","-Werror"] if args.profile=="o2_release" else ["-O1","-g","-fsanitize="+sanitizer],"sanitizers":[sanitizer] if sanitizer!="none" else []},
      "profile":args.profile,"algorithm_coverage":{"present":sorted(present),"missing":missing,"comparison_ready":not missing},"runs":runs}
    import jsonschema
    schema=json.loads((ROOT/"bench/report.schema.json").read_text())
    jsonschema.validate(report,schema,format_checker=jsonschema.FormatChecker())
    args.out.write_text(json.dumps(report,indent=2)+"\n")
    print(f"Wrote {args.out}; runs={len(runs)}; comparison_ready={not missing}")
    if args.require_all_algorithms and missing: raise SystemExit("O2 comparison blocked; missing algorithm paths: "+", ".join(missing))
    if args.profile!="o2_release": print("Sanitizer timing excluded from O2 comparison.")
    tmp.cleanup()
if __name__=="__main__": main()
