import unittest

from pydantic import ValidationError

from host.character import motion
from host.model import InvalidReply
from host.writing import WritingChoice
from tests.test_perspective import decision
from tests.test_sequence import PACK, REACH, sequence

WRITE = REACH | {"action": "write", "text": "东门", "size": 0.037}


def check(action):
    final = decision(None) | {"action": action, "face": None, "head": None}
    answer = WritingChoice.model_validate({"choice": {"finish": final}})
    answer.check(PACK)
    return motion(answer.choice.finish.model_dump())


class WritingTest(unittest.TestCase):
    def test_use_the_current_private_image(self):
        for act in (WRITE, sequence(REACH, WRITE), sequence(WRITE, WRITE)):
            self.assertEqual(check(act)["action"], act)
        for change in ({"frame": 2}, {"uv": [-0.1, 0.2]}, {"text": "  "}, {"text": "A\nB"}):
            with self.assertRaises(InvalidReply):
                check(WRITE | change)
            with self.assertRaises(InvalidReply):
                check(sequence(WRITE | change, REACH))
        with self.assertRaises(InvalidReply):
            check(sequence(WRITE, REACH | {"frame": 2}))

    def test_forbid_handles_and_unbounded_commands(self):
        for change in (
            {"item": "page"},
            {"author": "someone"},
            {"text": "一" * 17},
            {"size": 0.01},
            {"size": 0.055},
        ):
            with self.assertRaises(ValidationError):
                check(WRITE | change)
