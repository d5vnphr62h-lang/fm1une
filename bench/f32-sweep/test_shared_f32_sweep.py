import hashlib, json, math, struct, subprocess, unittest
from pathlib import Path
from generate_shared_f32_sweep import main as generate_main

ROOT = Path(__file__).resolve().parents[2]
NATIVE = ROOT / "build" / "print_fm1_yin_decimated_vectors"

class SharedF32SweepTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run(["make", "build/print_fm1_yin_decimated_vectors"], cwd=ROOT, check=True)

    def test_manifest_payloads_hashes_shapes_and_post_dynamics_rms(self):
        import sys
        import tempfile
        with tempfile.TemporaryDirectory() as temp:
            old = sys.argv
            try:
                sys.argv = ["generate_shared_f32_sweep.py", "--out", temp, "--git-sha", "a"*40]
                generate_main()
            finally:
                sys.argv = old
            root = Path(temp)
            manifest = json.loads((root / "manifest.json").read_text())
            self.assertEqual(manifest["fixture_count"], 22)
            self.assertEqual(set(manifest["sample_rates_hz"]), {44100, 48000})
            self.assertEqual(manifest["low_frequency_targets_hz"], [65.0,70.0,75.0,80.0,82.0])
            self.assertEqual(manifest["rms_gate_targets"], [0.0020,0.0025,0.0030])
            for row in manifest["fixtures"]:
                payload = (root / row["file"]).read_bytes()
                self.assertEqual(len(payload), 4096*4)
                self.assertEqual(hashlib.sha256(payload).hexdigest(), row["payload_sha256"])
                values = [x[0] for x in struct.iter_unpack("<f", payload)]
                rms = math.sqrt(sum(x*x for x in values)/len(values))
                self.assertAlmostEqual(rms, row["dynamics"]["post_dynamics_input_rms"], places=10)
                self.assertEqual(row["dynamics"]["stage"], "post-dynamics detector input")
                self.assertEqual(row["dynamics"]["profile"], "identity-bypass")
                self.assertEqual(row["expected_voiced"], rms >= 0.0025,
                    f'{row["fixture_id"]} expected_voiced must match the detector RMS gate')

    def test_native_decimated_detector_covers_low_band_and_rms_gate(self):
        import sys
        import tempfile
        with tempfile.TemporaryDirectory() as temp:
            old = sys.argv
            try:
                sys.argv = ["generate_shared_f32_sweep.py", "--out", temp, "--git-sha", "b"*40]
                generate_main()
            finally:
                sys.argv = old
            root = Path(temp)
            manifest = json.loads((root / "manifest.json").read_text())
            rows = manifest["fixtures"]
            for row in rows:
                payload = (root / row["file"]).read_bytes()
                run = subprocess.run([str(NATIVE), str(row["sample_rate_hz"])],
                    input=payload, capture_output=True, check=True)
                result = json.loads(run.stdout)
                if row["category"] == "low_frequency_coverage":
                    self.assertTrue(result["voiced"], row["fixture_id"])
                    self.assertLessEqual(abs(result["frequencyHz"]-row["reference_f0_hz"]), 5.0,
                        f'{row["fixture_id"]} at {row["sample_rate_hz"]} Hz')
                if row["category"] == "rms_gate_boundary":
                    measured = row["dynamics"]["post_dynamics_input_rms"]
                    self.assertEqual(bool(result["voiced"]), measured >= 0.0025,
                        f'{row["fixture_id"]} measured RMS={measured}')

if __name__ == "__main__":
    unittest.main()
