import unittest

from pydantic import ValidationError

from host.character import motion
from host.head import HeadChoice
from host.model import InvalidReply
from tests.test_expression import FACE
from tests.test_perspective import decision, guess
from tests.test_sequence import PACK, PLACE, REACH, sequence


def choose(head, reach=REACH):
    intent = decision(guess("I suspect the visitor misunderstood.")) | {
        "face": FACE,
        "head": head,
        "action": sequence(reach, PLACE),
        "speech": {"volume": "normal", "text": "Thank you."},
    }
    reply = HeadChoice.model_validate({"choice": {"finish": intent}})
    reply.check(PACK)
    return motion(reply.choice.finish.model_dump())


TILT = {"degrees": -9, "cycles": 2, "axis": "roll"}


class Signals(unittest.TestCase):
    def test_face_head_speech_and_authorized_sequence(self):
        for request in (None, TILT, dict(TILT, degrees=18, axis="pitch"), dict(TILT, axis="yaw")):
            with self.subTest(head=request):
                movement = choose(request)
                self.assertEqual(movement["face"], FACE)
                self.assertEqual(movement["head"], request)
                self.assertNotIn("misunderstood", str(movement))
                self.assertEqual(len(movement["action"]["sequence"]), 2)
        with self.assertRaises(InvalidReply):
            choose(TILT, REACH | {"frame": 2})

    def test_ranges_and_no_privileged_labels(self):
        for patch in [
            {"degrees": -19},
            {"degrees": 1},
            {"degrees": 0},
            {"degrees": True},
            {"cycles": 0},
            {"cycles": 1.5},
            {"cycles": 4},
            {"axis": "agree"},
            {"meaning": "agree"},
            {"recipient": "other"},
        ]:
            with self.assertRaises(ValidationError):
                choose(TILT | patch)
