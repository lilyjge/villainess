from unittest import TestCase

from host.decision import Decision, field_guide
from host.memory import Context, Reflection, instructions
from host.trials import Trial, continuity, gates, tasks


def packet(n):
    return {
        "tick": n * 140,
        "images": [{"frame": n + 1, "tick": n * 140, "png": str(n)}],
        "targets": [{"frame": n + 1}],
        "sensations": [{"sense": "hearing", "words": "A gift."}],
        "personal": {"memories": []},
        "self": {"last": "grasp" if n else None},
    }


def choice(n):
    return {
        "observation": "I heard a voice.",
        "guess": "Perhaps a present.",
        "intention": f"Plan {n}",
        "indication": "none",
        "evidence": ["cue:0"],
        "progress": "uncertain",
        "action": {"action": "wait"},
        "speech": None,
    }


class MemoryTests(TestCase):
    def test_bounded_and_persistent_keep_sources_without_repeating_history(self):
        for policy, turns, frames in (
            ("current", [], [7]),
            ("views", [], [1, 6, 7]),
            ("working", [0, 4, 5], [1, 6, 7]),
            ("persistent", list(range(6)), list(range(1, 8))),
        ):
            context = Context(policy)
            for n in range(6):
                before = context.input(packet(n))
                answer = choice(n)
                after = packet(n + 1) | {"gap": "private audit", "failure": "miss"}
                context.remember(before, answer, after)
                before["images"][-1]["png"] = "tamper"
                after["self"].clear()
                answer["intention"] = "tamper"
            result = context.input(packet(6))
            self.assertNotIn("tamper", str(result))
            self.assertNotIn("audit", str(result))
            self.assertEqual([im["frame"] for im in result["images"]], frames)
            self.assertEqual(result["targets"], [{"frame": 7}])
            self.assertEqual([t["tick"] for t in result["history"]], [n * 140 for n in turns])
            for t in result["history"]:
                self.assertNotIn("history", t)
                self.assertEqual(t["after"]["self"]["last"], "grasp")
                self.assertEqual(t["report"]["guess"], "Perhaps a present.")
                self.assertEqual(t["sensations"][0]["words"], "A gift.")
            self.assertEqual(Context(policy).input(packet(0))["history"], [])

    def test_only_current_view_is_actionable_even_after_a_grasp(self):
        first, held = packet(0), packet(1)
        for key in ("images", "targets"):
            held[key] = first[key] + held[key]
        self.assertEqual(Context("current").input(held), packet(1) | {"history": []})
        context = Context("working")
        context.remember(first, choice(0), held)
        current = context.input(held)
        aim = {"action": "look", "frame": 2, "uv": [0, 1]}
        decision = Reflection.model_validate(
            choice(1) | {"action": aim, "evidence": ["turn:0", "frame:1"]}
        )
        decision.check(current)
        for change in ({"action": aim | {"frame": 1}}, {"evidence": ["turn:1"]}):
            with self.assertRaises(ValueError):
                Reflection.model_validate(decision.model_dump() | change).check(current)
        with self.assertRaises(ValueError):
            context.input(first)

    def test_matched_budgets_and_legacy_instructions(self):
        self.assertTrue(Trial("new", {}).guide)
        self.assertTrue(all(not t.guide for t in (*gates(1), *tasks())))
        self.assertIn(field_guide(), instructions())
        self.assertEqual(
            Decision.model_json_schema()["$defs"], Reflection.model_json_schema()["$defs"]
        )
        groups = {}
        for trial in continuity(2):
            self.assertTrue(trial.guide)
            groups.setdefault(trial.group, []).append(trial)
        self.assertEqual(len(groups), 6)
        for group in groups.values():
            self.assertTrue(
                all(t.scene == group[0].scene and t.steps == group[0].steps for t in group)
            )
            self.assertTrue({"current", "working"} <= {t.context for t in group})
