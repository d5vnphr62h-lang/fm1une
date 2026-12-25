import unittest

from generate_fixtures import expected_guarded_drop


class ExpectedGuardLabelTests(unittest.TestCase):
    def test_110_hz_harmonic_fixtures_are_guarded_at_1024_samples_48khz(self):
        self.assertTrue(expected_guarded_drop(1024, 48000, 110.0))

    def test_110_hz_fixtures_are_not_guarded_at_2048_samples_48khz(self):
        self.assertFalse(expected_guarded_drop(2048, 48000, 110.0))

    def test_92_5_hz_fixture_is_guarded_at_1024_samples(self):
        self.assertTrue(expected_guarded_drop(1024, 44100, 92.5))

    def test_92_5_hz_fixture_is_not_guarded_at_2048_samples(self):
        self.assertFalse(expected_guarded_drop(2048, 44100, 92.5))

    def test_65_hz_fixture_has_enough_cycles_at_4096_samples(self):
        self.assertFalse(expected_guarded_drop(4096, 48000, 65.0))

    def test_exactly_3_5_cycles_is_not_guarded(self):
        self.assertFalse(expected_guarded_drop(1680, 48000, 100.0))

    def test_invalid_frequency_or_dimensions_are_not_guarded(self):
        self.assertFalse(expected_guarded_drop(0, 48000, 110.0))
        self.assertFalse(expected_guarded_drop(1024, 0, 110.0))
        self.assertFalse(expected_guarded_drop(1024, 48000, 0.0))


if __name__ == "__main__":
    unittest.main()
