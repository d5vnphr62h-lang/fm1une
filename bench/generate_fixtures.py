#!/usr/bin/env python3
"""Deterministic, phase-aligned mono PCM fixture generator for FM Tune."""
import argparse, csv, hashlib, json, math, struct, wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = ROOT / "bench" / "fixtures" / "manifest.template.json"
MATRIX = ROOT / "bench" / "matrix.json"
OUT = ROOT / "bench" / "fixtures" / "generated"

def splitmix64(x):
    x = (x + 0x9E3779B97F4A7C15) & 0xFFFFFFFFFFFFFFFF
    z = x
    z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & 0xFFFFFFFFFFFFFFFF
    z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & 0xFFFFFFFFFFFFFFFF
    return (z ^ (z >> 31)) & 0xFFFFFFFFFFFFFFFF

def noise_at(seed, sample_index):
    # Counter-based SplitMix64: deterministic and independent of render order.
    bits = splitmix64((seed ^ sample_index) & 0xFFFFFFFFFFFFFFFF)
    return ((bits >> 11) / float(1 << 53)) * 2.0 - 1.0

def phase_grid(f0, vibrato_hz, depth_cents, duration):
    # One shared 192 kHz phase trajectory is sampled/interpolated by both
    # output rates, avoiding rate-dependent oscillator phase accumulation.
    grid_rate = 192000
    count = int(math.ceil(duration * grid_rate)) + 2
    phases = [0.0] * count
    for i in range(1, count):
        tm = (i - 0.5) / grid_rate
        inst = f0 * (2.0 ** ((depth_cents * math.sin(2.0 * math.pi * vibrato_hz * tm)) / 1200.0)) if vibrato_hz > 0.0 and depth_cents > 0.0 else f0
        phases[i] = phases[i - 1] + 2.0 * math.pi * inst / grid_rate
    return phases, grid_rate

def phase_at(phases, grid_rate, t):
    position = t * grid_rate
    index = int(position)
    fraction = position - index
    return phases[index] + (phases[index + 1] - phases[index]) * fraction

def expected_guarded_drop(window_samples, sample_rate_hz, reference_f0_hz):
    """Whether a voiced frame has fewer than the detector's required 3.5 cycles."""
    if window_samples <= 0 or sample_rate_hz <= 0 or reference_f0_hz <= 0:
        return False
    return (float(window_samples) * float(reference_f0_hz) /
            float(sample_rate_hz)) < 3.5

def render(spec, sr, seed):
    duration = max(float(spec.get("duration_ms", 1200.0)), 250.0) / 1000.0
    transient_duration = float(spec.get("transient_ms", 18.0)) / 1000.0
    count = int(round(duration * sr))
    ratios = spec.get("harmonic_ratios", [1.0])
    f0 = float(spec.get("f0_ref_hz", 0.0))
    vib_hz = float(spec.get("vibrato_hz", 0.0))
    depth = float(spec.get("vibrato_depth_cents", 0.0))
    snr = float(spec.get("noise_snr_db", 120.0))
    signal = []
    phases, phase_rate = phase_grid(f0, vib_hz, depth, duration) if f0 > 0.0 else ([0.0,0.0],192000)
    for n in range(count):
        t = n / float(sr)
        if spec["category"] == "short_transient":
            # 18 ms Hann-windowed deterministic broadband impulse; no periodic source.
            dur = min(duration, transient_duration)
            env = 0.5 - 0.5 * math.cos(2.0 * math.pi * min(t / max(dur, 1e-9), 1.0)) if t < dur else 0.0
            value = env * noise_at(seed, n)
        else:
            phase = phase_at(phases, phase_rate, t)
            value = sum(float(a) * math.sin((i + 1) * phase) for i, a in enumerate(ratios))
            value /= max(1.0, sum(abs(float(a)) for a in ratios))
            if spec.get("noise_snr_db") is not None:
                rms_signal = 0.25
                noise_amp = rms_signal / (10.0 ** (snr / 20.0))
                value = 0.25 * value + noise_amp * noise_at(seed, n)
        signal.append(max(-0.999, min(0.999, value)))
    return signal

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--git-sha", required=True, help="Full 40-character source commit SHA")
    args = ap.parse_args()
    if len(args.git_sha) != 40 or any(ch not in "0123456789abcdef" for ch in args.git_sha):
        ap.error("--git-sha must be a full lowercase 40-character Git SHA")
    template = json.loads(TEMPLATE.read_text())
    matrix = json.loads(MATRIX.read_text())
    args.out.mkdir(parents=True, exist_ok=True)
    seed = int(template["source_definition"]["generator_seed"])
    records = []
    for spec in template["fixtures"]:
        for sr in template["source_definition"]["sample_rates_hz"]:
            samples = render(spec, sr, seed)
            stem = f'{spec["id"]}_{sr}'
            wav_path = args.out / f"{stem}.wav"
            pcm = b"".join(struct.pack("<h", int(round(x * 32767.0))) for x in samples)
            with wave.open(str(wav_path), "wb") as wf:
                wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr); wf.writeframes(pcm)
            labels_path = args.out / f"{stem}.labels.csv"
            with labels_path.open("w", newline="") as fp:
                writer = csv.writer(fp)
                writer.writerow(["frame_start_sample","frame_center_sample","window_samples","hop_samples","f0_ref_hz","voiced_ref","expected_guarded_drop","vibrato_hz_ref","notes"])
                for cfg in matrix["configurations"]:
                    if cfg["sample_rate_hz"] != sr: continue
                    nwin, hop = cfg["window_samples"], cfg["hop_samples"]
                    for start in range(0, max(0, len(samples)-nwin+1), hop):
                        center = start + nwin//2
                        voiced = spec["category"] != "short_transient"
                        center_t = center / float(sr)
                        depth_cents = float(spec.get("vibrato_depth_cents", 0.0))
                        vibrato_rate_hz = float(spec.get("vibrato_hz", 0.0))
                        f0_nominal_hz = float(spec.get("f0_ref_hz", 0.0))
                        fref = (f0_nominal_hz * (2.0 ** ((depth_cents * math.sin(2.0 * math.pi * vibrato_rate_hz * center_t)) / 1200.0))) if voiced else ""
                        guarded = bool(voiced and expected_guarded_drop(nwin, sr, float(fref)))
                        writer.writerow([start,center,nwin,hop,fref,int(voiced),int(guarded),vibrato_rate_hz if voiced and vibrato_rate_hz else "",spec["category"]])
            records.append({
                "id":spec["id"],"sample_rate_hz":sr,"wav":wav_path.name,
                "labels":labels_path.name,"frames":len(samples),
                "sha256_wav":hashlib.sha256(wav_path.read_bytes()).hexdigest(),
                "sha256_labels":hashlib.sha256(labels_path.read_bytes()).hexdigest(),
                "expected_voiced":bool(spec["expected_voiced"]), "f0_ref_hz":float(spec.get("f0_ref_hz",0.0)), "vibrato_hz":float(spec.get("vibrato_hz",0.0)),
                "expected_result_by_matrix":{f'{cfg["sample_rate_hz"]}_{cfg["window_samples"]}':("pass_or_guarded_drop" if expected_guarded_drop(cfg["window_samples"], cfg["sample_rate_hz"], float(spec.get("f0_ref_hz",0.0))) else ("unvoiced" if not spec["expected_voiced"] else "voiced")) for cfg in matrix["configurations"] if cfg["sample_rate_hz"]==sr}
            })
    manifest = {
      "schema_version":"1.0.0",
      "git_sha":args.git_sha,
      "generator_seed":seed,"prng_algorithm":"SplitMix64 counter-based (sample-index keyed)",
      "phase_aligned":True,"sample_time_rule":"t = n / sample_rate_hz",
      "voiced_window_rule":"reference_frame_window",
      "tolerance_cents":template["source_definition"]["tolerance_cents"],
      "fixtures":records
    }
    (args.out/"fixtures.generated.json").write_text(json.dumps(manifest,indent=2)+"\n")
    print(f"Generated {len(records)} WAV/label pairs in {args.out}")
if __name__ == "__main__": main()
