"""Transfer a load to one's other hand. Only the source hand is specified."""

from typing import Literal

from pydantic import Field

from .follow import FollowingChoice, FollowingFinal, FollowingFinish
from .mind import Read
from .model import Reply
from .posture import replace_actions
from .sequence import Movement
from .writing import Write, WrittenSequence


class ChangeHands(Reply):
    # The first field also distinguishes this from a pointing gesture.
    fromHand: Literal["left", "right"]
    action: Literal["switch"]


class ChangingSequence(WrittenSequence):
    sequence: list[Movement | Write | ChangeHands] = Field(min_length=2, max_length=3)


class ChangingFinal(FollowingFinal):
    action: replace_actions(FollowingFinal, {WrittenSequence: ChangingSequence}) | ChangeHands


class ChangingFinish(FollowingFinish):
    finish: ChangingFinal


class ChangingChoice(FollowingChoice):
    choice: Read | ChangingFinish

    def check_step(self, step, final, packet):
        # Like a turn in place this needs no target or privileged handle.
        # The schema checks the hand. The controller gates the capability.
        if not isinstance(step, ChangeHands):
            super().check_step(step, final, packet)


CHANGE = """
To move a load to your other hand give fromHand (currently carrying), action
"switch". Requires a free hand and room to regrip. May be part of a sequence.
"""
