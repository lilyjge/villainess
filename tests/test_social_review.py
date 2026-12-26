import unittest

from host.social_review import overlap


class InferenceTimeline(unittest.TestCase):
    def test_overlap_does_not_double_count_triple_intervals_or_bridge_gaps(self):
        calls = [
            {"startMs": start, "ms": delay}
            for start, delay in [(0, 10), (2, 10), (4, 3), (12, 2), (20, 10), (20, 0)]
        ]
        self.assertEqual(
            overlap(calls), {"sumMs": 35, "unionMs": 24, "simultaneousMs": 8, "peak": 3}
        )

    def test_simultaneous_end_and_start_do_not_increase_concurrency(self):
        self.assertEqual(
            overlap([{"startMs": 100, "ms": 100}, {"startMs": 0, "ms": 100}]),
            {"sumMs": 200, "unionMs": 200, "simultaneousMs": 0, "peak": 1},
        )
