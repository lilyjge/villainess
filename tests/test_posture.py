import unittest

from pydantic import ValidationError

from host.model import InvalidReply
from host.posture import PostureChoice, WatchingChoice
from tests.test_expression import PACKET
from tests.test_perspective import decision


class PostureTest(unittest.TestCase):
    def test_only_aims_in_personal_evidence(self):
        def check(action):
            finish = decision(None) | {"action": action, "face": None}
            reply = PostureChoice.model_validate({"choice": {"finish": finish}})
            reply.check(
                PACKET | {"images": [{"frame": 1}, {"frame": 2}], "targets": [{"frame": 1}]}
            )

        valid = {"action": "sit", "frame": 1, "uv": [0.35, 0.72]}
        check(valid)
        check({"action": "stand"})
        check({"action": "wait"})
        for patch in [{"frame": 2}, {"frame": 3}, {"uv": [-1, 0.22]}]:
            with self.assertRaises(InvalidReply):
                check(valid | patch)
        with self.assertRaises(ValidationError):
            check(valid | {"support": 0})

    def test_pursuit(self):
        def watch(frame, u):
            finish = decision(None) | {
                "action": {"action": "watch", "frame": frame, "uv": [u, 0.28]},
                "face": None,
            }
            answer = {"choice": {"finish": finish}}
            with self.assertRaises(ValidationError):
                PostureChoice.model_validate(answer)
            reply = WatchingChoice.model_validate(answer)
            reply.check(
                PACKET | {"images": [{"frame": 1}, {"frame": 2}], "targets": [{"frame": 2}]}
            )

        watch(2, 0.45)
        for invalid in [(1, 0.45), (2, 1.1), (8, 0.4)]:
            with self.assertRaises(InvalidReply):
                watch(*invalid)

    def test_schema_has_distinct_initial_keys(self):
        for base, cls in [("PostureFinal", PostureChoice), ("WatchingFinal", WatchingChoice)]:
            self.alternatives(base, cls)

    def alternatives(self, base, cls):
        defs = cls.model_json_schema()["$defs"]
        arms = defs[base]["properties"]["action"]["anyOf"]
        first = [
            next(iter(defs[a["$ref"].split("/")[-1]]["properties"])) for a in arms if "$ref" in a
        ]
        self.assertEqual(len(first), len(set(first)))
