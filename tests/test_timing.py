import unittest

from host.timing import opportunities


def turn(t, views, words=(), stale=False, progress=False):
    return {
        "tick": t,
        "resolved": t + 60,
        "stale": stale,
        "words": words,
        "views": views,
        "triggers": ["progress"] if progress else ["periodic"],
    }


class TimingReview(unittest.TestCase):
    def test_delayed_views_are_counted_once_even_if_the_actor_reconsiders(self):
        signals = [
            {"tick": 11, "kind": "voice"},
            {"tick": 31, "kind": "start", "command": {"action": "point", "ticks": 40}},
        ]
        turns = [
            turn(0, [0]),
            turn(320, [50, 320], [11], stale=True),
            turn(390, [50, 390], [11]),
            turn(460, [460], progress=True),
            turn(700, [700]),
        ]
        report = opportunities(signals, turns)
        self.assertEqual(report["missed"], 0)
        self.assertEqual(report["unmarked"], 3)
        self.assertEqual(report["idleChecks"], 1)
        self.assertEqual(report["signals"][0]["responseTicks"], 439)
        self.assertEqual(report["signals"][1]["dispatchTicks"], 289)

    def test_arrival_does_not_imply_a_response_or_recognition(self):
        signals = [
            {"tick": 1, "kind": "voice"},
            {"tick": 10, "kind": "start", "command": {"action": "point", "ticks": 40}},
        ]
        turns = [turn(0, [0]), turn(310, [49, 310], [1], stale=True)]
        report = opportunities(signals, turns)
        self.assertEqual(report["missed"], 1)
        self.assertIsNone(report["signals"][1]["step"])
        self.assertIsNone(report["signals"][0]["responseTicks"])
        self.assertEqual(report["unmarked"], 0)

    def test_stale_plan_revision_is_not_a_completion_claim(self):
        from host.delivery import evaluate

        personal = {"goal": "Observe"}
        request = "Bring it across."
        note = {
            "id": "plan:1",
            "source": {"tick": 10, "ref": "cue:0"},
            "state": "active",
        }
        opening = {
            "input": {
                "tick": 10,
                "personal": personal,
                "plans": [],
                "sensations": [{"words": request}],
            },
            "answer": {"changes": [{"ref": "cue:0", "state": "active"}], "evidence": ["cue:0"]},
            "outcome": {"end": 20},
        }
        late = {
            "input": {"tick": 20, "personal": personal, "plans": [note], "sensations": []},
            "answer": {"changes": [{"ref": "plan:1", "state": "complete"}], "evidence": ["plan:1"]},
            "outcome": {"end": 100, "stale": "action"},
        }
        tape = {
            "moments": [
                {
                    "state": {
                        "people": [{"id": p} for p in ("a", "b", "c")],
                        "tables": [{}, {}],
                        "items": [{"id": "item"}],
                    }
                }
            ],
            "effects": [{"kind": "voice", "actor": "b", "tick": 0, "voice": {"text": request}}],
        }
        trial = {"steps": [opening, late]}
        result = evaluate(trial, tape)
        self.assertFalse(result["premature"])
        self.assertEqual(result["timeline"][-1]["state"], "active")
        late["outcome"]["stale"] = None
        self.assertTrue(evaluate(trial, tape)["premature"])
