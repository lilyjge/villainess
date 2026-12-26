"""Short motor sequences must keep ordinary evidence and response bounds."""

import unittest

from pydantic import ValidationError

from host.cognition import hand_expectation
from host.model import InvalidReply
from host.sequence import SequenceChoice
from tests.test_expression import PACKET
from tests.test_perspective import decision

REACH = {"action": "reach", "frame": 1, "uv": [0.3, 0.7], "hand": "right"}
PLACE = REACH | {"action": "place", "uv": [0.56, 0.67]}
WAIT = {"action": "wait"}
ROUTE = {"action": "walk", "place": "A"}
STOP = {"action": "stop", "activity": "sequence:2"}
PACK = PACKET | {
    "images": [{"frame": 1}, {"frame": 2}],
    "targets": [{"frame": 1}],
    "personal": {"places": ["A"]},
    "activity": STOP["activity"],
}


def check(action):
    finish = decision(None) | {"action": action, "face": None}
    reply = SequenceChoice.model_validate({"choice": {"finish": finish}})
    reply.check(PACK)


def sequence(*steps):
    return {"action": "sequence", "sequence": list(steps)}


class Group(unittest.TestCase):
    def test_full_validation_per_part(self):
        check(sequence(REACH, PLACE))
        check(sequence(REACH, ROUTE, PLACE))
        check(STOP)
        check(None)
        for invalid in [
            ROUTE | {"place": "B"},
            PLACE | {"frame": 2},
            REACH | {"uv": [1.01, 0.1]},
            {"action": "try", "capability": "  "},
            PLACE | {"action": "slide", "shift": [0.3, 0.25]},
            {"action": "point", "hand": "left", "frame": 2, "pointAt": [0, 0]},
        ]:
            with self.subTest(invalid=invalid), self.assertRaises(InvalidReply):
                check(sequence(WAIT, WAIT, invalid))
        with self.assertRaises(InvalidReply):
            check(STOP | {"activity": "activity:2"})

    def test_restrict_recursion_and_calls(self):
        for group in [
            sequence(REACH),
            sequence(WAIT, WAIT, WAIT, WAIT),
            sequence(WAIT, None),
            sequence(WAIT, STOP),
            sequence(WAIT, sequence(WAIT, WAIT)),
            sequence(REACH, {"action": "watch", "frame": 1, "uv": [0.2, 0.3]}),
        ]:
            with self.subTest(group=group), self.assertRaises(ValidationError):
                check(group)
        defs = SequenceChoice.model_json_schema()["$defs"]
        for arms in [
            defs["SequenceFinal"]["properties"]["action"]["anyOf"],
            defs["Sequence"]["properties"]["sequence"]["items"]["anyOf"],
        ]:
            keys = [
                next(iter(defs[a["$ref"].split("/")[-1]]["properties"]))
                for a in arms
                if "$ref" in a
            ]
            self.assertEqual(len(keys), len(set(keys)))

    def test_do_not_report_future_load(self):
        last = [{"ref": "action:1", "action": sequence(ROUTE, REACH, PLACE)}]

        def feedback(index=None, activity="idle", pending=False):
            body = {"activity": activity, "hands": {"right": "light load"}}
            if index:
                body["step"] = {"index": index, "total": 3, "pending": pending}
            return hand_expectation(last, body)

        self.assertIsNone(feedback(1, "walk"))
        self.assertIsNone(feedback(2, pending=True))
        self.assertEqual(feedback(2, "reach")["comparison"], "pending")
        self.assertEqual(feedback(3, pending=True)["comparison"], "consistent")
        self.assertEqual(feedback(3, "place")["comparison"], "pending")
        self.assertEqual(feedback()["comparison"], "unexpected")
