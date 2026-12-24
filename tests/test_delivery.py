import unittest

from host.delivery import greeting, verify_groups


class DeliveryReview(unittest.TestCase):
    def test_greeting_needs_both_movements_in_order_with_a_free_hand(self):
        actor = "a"
        events = []

        def emit(kind, **details):
            events.append({"actor": actor, "kind": kind, "tick": len(events), **details})

        def gesture(action, ending="finish"):
            emit("start", command={"action": action, "hand": "left"})
            emit(ending)

        gesture("bow")
        gesture("point")
        gesture("bow", "cancel")
        gesture("point")
        hand = {"owner": actor, "hand": "left"}
        emit("transfer", **{"from": {"at": {}}, "to": hand})
        gesture("bow")
        gesture("point")
        score = greeting(events, actor, 1)
        self.assertIsNone(score["greeting"])
        self.assertEqual(score["occupiedPoints"], 1)
        emit("transfer", **{"from": hand, "to": {"at": {}}})
        gesture("point")
        self.assertEqual(greeting(events, actor, 1)["greeting"], len(events) - 1)
        self.assertIsNone(greeting(events, actor, None)["greeting"])

    def test_reject_unmatched_opening_or_old_aim(self):
        step = {
            "input": {"images": [{"frame": 8}], "targets": [{"frame": 8}], "tick": 10},
            "outcome": {"tick": 10},
            "answer": {},
            "receipt": 1,
        }
        t = {"group": "one", "scene": {"interrupt": "before-grasp"}, "steps": [step]}
        verify_groups([t, t])
        with self.assertRaisesRegex(ValueError, "Different opening"):
            verify_groups([t, t | {"steps": [step | {"receipt": 2}]}])
        step["input"]["targets"][0]["frame"] = 1
        with self.assertRaisesRegex(ValueError, "old target"):
            verify_groups([t])
