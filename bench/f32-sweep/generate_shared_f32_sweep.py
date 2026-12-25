#!/usr/bin/env python3
"""Generate shared Float32 sweep fixtures with immutable SHA-256 metadata."""
import argparse, hashlib, json, math, struct
from pathlib import Path

RATES = (44100, 48000)
WINDOW = 4096
LOW_F0 = (65.0, 70.0, 75.0, 80.0, 82.0)
RMS_LEVELS = (0.0020, 0.0025, 0.0030)

def make_samples(rate, f0, rms, harmonics=()):
    peak = rms * math.sqrt(2.0)
    out = []
    for n in range(WINDOW):
        phase = 2.0 * math.pi * f0 * n / rate
        value = peak * math.sin(phase)
        for multiple, relative in harmonics:
            value += peak * relative * math.sin(multiple * phase)
        out.append(struct.pack("<f", value))
    return b"".join(out)

def measured_rms(payload):
    values = [x[0] for x in struct.iter_unpack("<f", payload)]
    return math.sqrt(sum(x*x for x in values) / len(values))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path("bench/f32-sweep/generated"))
    ap.add_argument("--git-sha", required=True)
    args = ap.parse_args()
    if len(args.git_sha) != 40 or any(c not in "0123456789abcdef" for c in args.git_sha):
        ap.error("--git-sha must be a full lowercase Git SHA")
    args.out.mkdir(parents=True, exist_ok=True)
    specs = []
    for rate in RATES:
        for f0 in LOW_F0:
            specs.append((f"low_{int(f0)}hz", rate, f0, 0.10, (), "low_frequency_coverage"))
        for rms in RMS_LEVELS:
            specs.append((f"rms_{int(rms*10000):02d}", rate, 220.0, rms, (), "rms_gate_boundary"))
        specs.append(("harmonic_110hz", rate, 110.0, 0.20, ((2, 1.8), (3, .25)), "harmonic_discrimination"))
        specs.append(("noise_220hz", rate, 220.0, 0.20, (), "deterministic_clean_tone_baseline"))
        specs.append(("upper_1000hz", rate, 1000.0, 0.20, (), "upper_band_coverage"))
    records = []
    for fixture_id, rate, f0, rms, harmonics, category in specs:
        payload = make_samples(rate, f0, rms, harmonics)
        filename = f"{fixture_id}_{rate}.f32"
        path = args.out / filename
        path.write_bytes(payload)
        measured = measured_rms(payload)
        records.append({
            "fixture_id": fixture_id, "sample_rate_hz": rate,
            "window_samples": WINDOW, "format": "float32-le", "channels": 1,
            "file": filename, "payload_bytes": len(payload),
            "payload_sha256": hashlib.sha256(payload).hexdigest(),
            "reference_f0_hz": f0, "expected_voiced": True,
            "category": category,
            "dynamics": {
                "stage": "post-dynamics detector input",
                "profile": "identity-bypass",
                "linear_gain": 1.0,
                "post_dynamics_input_rms": measured,
                "post_dynamics_rms_target": rms,
                "rms_measurement": "sqrt(sum(float32_sample^2)/window_samples)"
            }
        })
    manifest = {
        "schema_version": "1.0.0", "git_sha": args.git_sha,
        "sample_rates_hz": list(RATES), "window_samples": WINDOW,
        "fixture_count": len(records),
        "rms_gate_targets": list(RMS_LEVELS),
        "low_frequency_targets_hz": list(LOW_F0),
        "dynamics_semantics": "RMS metadata is measured on the exact Float32 payload supplied as post-dynamics detector input; identity-bypass is explicit, not an assertion about a live hardware dynamics chain.",
        "fixtures": records
    }
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Generated {len(records)} shared Float32 fixtures for {len(RATES)} sample rates.")

if __name__ == "__main__":
    main()
