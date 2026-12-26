"""Use a body-relative displacement with either free or fixed facing."""

import math
from typing import Literal

from pydantic import Field

from .decision import Walk
from .impulses import (
    DrivenChoice,
    DrivenFinal,
    DrivenFinish,
    DrivenMovement,
    DrivenSequence,
)
from .mind import Read
from .model import InvalidReply
from .posture import replace_actions, replace_members


class RelativeMove(Walk):
    action: Literal["walk", "step"]

    def check(self):
        if self.action == "step" and not math.hypot(self.left, self.forward) <= 1.5:
            raise InvalidReply("A step can cover up to 1.5 m")


class SteppingSequence(DrivenSequence):
    sequence: list[replace_members(DrivenMovement, {Walk: RelativeMove})] = Field(
        min_length=2, max_length=3
    )


class SteppingFinal(DrivenFinal):
    action: replace_actions(DrivenFinal, {Walk: RelativeMove, DrivenSequence: SteppingSequence})


class SteppingFinish(DrivenFinish):
    finish: SteppingFinal


class SteppingChoice(DrivenChoice):
    choice: Read | SteppingFinish

    def check_step(self, step, final, packet):
        if isinstance(step, RelativeMove):
            step.check()
        else:
            super().check_step(step, final, packet)

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, SteppingFinish) and isinstance(
            self.choice.finish.action, RelativeMove
        ):
            self.choice.finish.action.check()


STEPS = """
For a straight step without turning use left, forward (signed metres, total distance up to 1.5 m), action "step". Obstacles can stop you. You can step in a sequence.
"""
