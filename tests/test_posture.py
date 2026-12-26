import unittest

from pydantic import ValidationError

from host.model import InvalidReply
from host.posture import PostureChoice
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

    def test_schema_has_distinct_initial_keys(self):
        defs = PostureChoice.model_json_schema()["$defs"]
        arms = defs["PostureFinal"]["properties"]["action"]["anyOf"]
        first = [
            next(iter(defs[a["$ref"].split("/")[-1]]["properties"])) for a in arms if "$ref" in a
        ]
        self.assertEqual(len(first), len(set(first)))
