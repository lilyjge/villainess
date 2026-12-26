"""Visual recall authorizes one personal walk, never a new hand target."""

import unittest

from pydantic import ValidationError

from host.character import motion
from host.model import InvalidReply
from host.retrace import RouteChoice
from tests.test_expression import PACKET
from tests.test_perspective import decision
from tests.test_sequence import PLACE, sequence

WALK = {"action": "walk", "retrace": 1}
NOW = PACKET | {
    "tick": 11000,
    "opened": 10990,
    "images": [{"frame": 1, "tick": 201}, {"frame": 2, "tick": 11000}],
    "targets": [{"frame": 2}],
}


def choose(action):
    final = decision(None) | {"face": None, "action": action}
    result = RouteChoice.model_validate({"choice": {"finish": final}})
    result.check(NOW)
    return result.choice.finish.model_dump()


class Backtrack(unittest.TestCase):
    def test_earlier_picture_required(self):
        choose(WALK)
        for attempt in [WALK | {"retrace": 2}, WALK | {"retrace": 3}, PLACE]:
            with self.subTest(attempt=attempt), self.assertRaises(InvalidReply):
                choose(attempt)
        for patch in [{"retrace": 0}, {"retrace": True}, {"actor": "other"}, {"tick": 201}]:
            with self.subTest(patch=patch), self.assertRaises(ValidationError):
                choose(WALK | patch)
        with self.assertRaises(ValidationError):
            choose(sequence(WALK, PLACE))
        reply = RouteChoice.model_validate({"choice": {"finish": choose(WALK)}})
        with self.assertRaises(InvalidReply):
            reply.check(NOW | {"tick": 11002})
        with self.assertRaises(InvalidReply):
            reply.check(NOW | {"opened": 201})

    def test_only_local_host_can_attach_a_receipt(self):
        final = choose(WALK)
        self.assertNotIn("recalledFrame", motion(final))
        self.assertNotIn("recalledFrame", motion(final, {2: {"frame": 2}}))
        sent = motion(final, {1: {"frame": 1, "png": "not shared"}})
        self.assertEqual(sent["recalledFrame"], 1)
        self.assertNotIn("png", str(sent))
        self.assertNotIn("recalledFrame", final)
        forged = final | {"recalledFrame": 1}
        with self.assertRaises(ValidationError):
            RouteChoice.model_validate({"choice": {"finish": forged}})
