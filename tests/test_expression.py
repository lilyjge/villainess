import unittest

from pydantic import ValidationError

from host.character import motion
from host.expression import VisibleChoice
from host.model import InvalidReply
from tests.test_perspective import decision, guess

FACE = {"smile": 0.74, "knit": 0, "lift": 0.17, "widen": 0.04, "holdSeconds": 1.2}
PACKET = {"availableSources": ["frame:1"], "mayRevise": [], "activity": None}


class VisibleSignals(unittest.TestCase):
    def test_face_and_speech_are_public_but_basis_is_private(self):
        intent = decision(guess("Someone else may be mistaken.")) | {
            "action": {"action": "wait"},
            "face": FACE,
            "speech": {"volume": "normal", "text": "Thank you."},
        }
        parsed = VisibleChoice.model_validate({"choice": {"finish": intent}})
        parsed.check(PACKET)
        public = motion(parsed.choice.finish.model_dump())
        self.assertEqual(set(public), {"action", "speech", "face", "reconsiderAfterSeconds"})
        self.assertEqual(public["face"], FACE)
        self.assertEqual(public["speech"], intent["speech"])
        self.assertNotIn("mistaken", str(public))
        self.assertNotIn("face", motion(decision(None)))
        invalid = decision(guess("A", "frame:3")) | {"face": FACE}
        bad = VisibleChoice.model_validate({"choice": {"finish": invalid}})
        with self.assertRaises(InvalidReply):
            bad.check(PACKET)

    def test_reject_out_of_range_or_invented_face_channels(self):
        for patch in (
            {"smile": 1.03},
            {"widen": -0.1},
            {"holdSeconds": 11},
            {"truth": 1},
            {"lift": float("nan")},
        ):
            with self.assertRaises(ValidationError):
                VisibleChoice.model_validate(
                    {"choice": {"finish": decision(None) | {"face": FACE | patch}}}
                )
