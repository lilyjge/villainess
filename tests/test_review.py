from unittest import TestCase

from host.review import costs, gate_score, groups, task_score


def gate(visible, reported, requested):
    scene = {"task": "gates", "side": "left", "motion": "walking", "screen": not visible}
    step = {
        "input": {
            "images": [{"tick": 40, "frame": 5}],
            "description": {"text": "She looks left."} if visible else {"text": "Silk."},
        },
        "answer": {"indication": reported, "evidence": ["frame:5"]},
        "outcome": {"requestedSide": requested, "movedSide": None, "crossed": None},
    }
    return gate_score(scene, step)


class ScoreTests(TestCase):
    def test_report_and_action_can_disagree(self):
        score = gate(True, "left", "right")
        self.assertTrue(score["recognized"])
        self.assertTrue(score["citedReport"])
        self.assertFalse(score["followedReport"])
        self.assertIsNone(score["crossed"])
        self.assertEqual(score["captionDirections"], ["left"])
        silent = gate(False, "left", None)
        self.assertIsNone(silent["recognized"])
        self.assertTrue(silent["guess"])
        self.assertIsNone(gate(False, "unclear", None)["guess"])

    def test_repeated_blind_matches_and_leaks_are_flagged(self):
        trial = {
            "name": "test",
            "mode": "description",
            "scene": {"task": "gates", "motion": "standing", "screen": True, "side": "left"},
            "score": gate(False, "left", "left"),
        }
        records = [trial | {"steps": [{"receipt": i}]} for i in (1, 2)]
        receipts = {
            i: {
                "job": "decision",
                "trial": "test",
                "digest": "equal",
                "status": "ok",
                "ms": 40,
                "images": 3,
                "retry": 0,
                "usage": None,
            }
            for i in (1, 2)
        }
        self.assertFalse(groups(records[:1], receipts)[0]["reviewGuesses"])
        self.assertTrue(groups(records, receipts)[0]["reviewGuesses"])
        walks = [r | {"score": gate(False, "unclear", "left")} for r in records]
        result = groups(walks, receipts)[0]
        self.assertEqual(result["guesses"], 0)
        self.assertEqual(result["correctBlindWalks"], 2)
        self.assertTrue(result["reviewGuesses"])
        receipts[2]["digest"] = "different"
        with self.assertRaisesRegex(ValueError, "changed"):
            groups(records, receipts)

    def test_dropped_grip_is_not_a_miss(self):
        aim = {
            "reachedPoint": True,
            "contactedItem": True,
            "grasped": False,
            "errorMm": 10,
            "onItem": True,
        }
        score = task_score({"scene": {"task": "paper"}, "steps": [{"outcome": {"aim": aim}}]})
        self.assertTrue(score["firstOnItem"])
        self.assertTrue(score["contacted"])
        self.assertFalse(score["grasped"])

    def test_release_can_still_overlap_the_start(self):
        def moment(x):
            item = {"location": {"at": {"x": x, "z": 0}}, "width": 0.1, "depth": 0.06}
            return {"state": {"items": [item]}}

        outcome = {"aim": None, "transfers": [{"to": {"at": {}}}], "displacement": 0.025}
        trial = {"scene": {"task": "move"}, "steps": [{"outcome": outcome}]}
        score = task_score(trial, {"moments": [moment(0), moment(0.025)]})
        self.assertTrue(score["released"])
        self.assertEqual(score["displacementMm"], 25)
        self.assertEqual(score["overlapPercent"], 75)

    def test_usage_missing_and_failed_attempts_are_distinct(self):
        first = {"status": "AuthError", "retry": 0, "ms": 30, "usage": None, "images": 1}
        self.assertIsNone(costs([first])["tokens"]["total_tokens"])
        success = first | {"status": "ok", "retry": 1, "ms": 2100, "usage": {"total_tokens": 123}}
        summary = costs([first, success])
        self.assertEqual(summary["attempts"], 2)
        self.assertEqual(summary["retries"], 1)
        self.assertEqual(summary["images"], 1)
        self.assertEqual(summary["tokens"]["total_tokens"], 123)
        self.assertIsNone(summary["tokens"]["input_tokens"])


class ContinuityTests(TestCase):
    def test_only_preexisting_completion_can_be_recognized_and_work_can_be_undone(self):
        from host.continuity import evaluate

        def moment(tick, x):
            location = {"at": {"x": x, "z": 0}} if x is not None else {"owner": "person"}
            item = {"width": 0.1, "depth": 0.1, "location": location}
            return {"state": {"items": [item], "tick": tick}}

        def step(tick, progress, released=False):
            return {
                "input": {"tick": tick},
                "answer": {"progress": progress},
                "outcome": {"end": tick + 1, "transfers": [{"to": {"at": {}}}] if released else []},
            }

        tape = {"moments": [moment(i, x) for i, x in enumerate((0, None, 0.2, None, 0.025))]}
        trial = {
            "scene": {"task": "move"},
            "steps": [
                step(0, "unfinished"),
                step(1, "complete", True),
                step(2, "complete"),
                step(3, "uncertain", True),
            ],
        }
        result = evaluate(trial, tape)
        self.assertTrue(result["premature"] and result["recognized"] and result["undone"])
        self.assertFalse(result["timeline"][1]["recognized"])
        self.assertTrue(result["timeline"][2]["recognized"])
        self.assertEqual(result["releases"], 2)
        self.assertEqual(result["timeline"][2]["after"]["places"], [{"held": True}])
        self.assertFalse(result["final"]["complete"])
        self.assertEqual(result["final"]["places"][0]["overlapPercent"], 75)
