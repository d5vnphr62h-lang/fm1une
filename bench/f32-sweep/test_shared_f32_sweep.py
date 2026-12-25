import hashlib, json, math, struct, tempfile, unittest
from pathlib import Path
from generate_shared_f32_sweep import main as generate_main

class SharedF32SweepTests(unittest.TestCase):
    def test_manifest_payloads_hashes_shapes_and_post_dynamics_rms(self):
        with tempfile.TemporaryDirectory() as temp:
            import sys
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

if __name__ == "__main__":
    unittest.main()
