"""Open a hand or drive a pad toward an image point. No object handles."""

from typing import Literal

from pydantic import Field

from .change import (
    ChangeHands,
    ChangingChoice,
    ChangingFinal,
    ChangingFinish,
    ChangingSequence,
)
from .decision import UV, Aim, check_attempt
from .mind import Read
from .model import Reply
from .posture import replace_actions
from .sequence import Movement
from .writing import Write


class Release(Reply):
    side: Literal["left", "right"]
    power: float = Field(ge=0, le=1)
    action: Literal["release"]


class Strike(Reply):
    limb: Literal["hand", "foot"]
    side: Literal["left", "right"]
    power: float = Field(ge=0, le=1)
    frame: int
    uv: UV
    action: Literal["strike"]

    def check(self, packet):
        check_attempt(Aim(frame=self.frame, uv=self.uv, action="look"), packet)


DrivenMovement = Movement | Write | ChangeHands | Release | Strike


class DrivenSequence(ChangingSequence):
    sequence: list[DrivenMovement] = Field(min_length=2, max_length=3)


class DrivenFinal(ChangingFinal):
    action: replace_actions(ChangingFinal, {ChangingSequence: DrivenSequence}) | Release | Strike


class DrivenFinish(ChangingFinish):
    finish: DrivenFinal


class DrivenChoice(ChangingChoice):
    choice: Read | DrivenFinish

    def check_step(self, step, final, packet):
        if isinstance(step, Strike):
            step.check(packet)
        elif not isinstance(step, Release):
            super().check_step(step, final, packet)

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, DrivenFinish) and isinstance(self.choice.finish.action, Strike):
            self.choice.finish.action.check(packet)


IMPULSES = """
To drop a load use side (left/right), power 0, action "release". More power up to 1 tosses forward. To tap a surface or nudge something low give limb (free hand or foot), side, power 0–1, frame, uv, action "strike". Either can be a step. Objects can fall, roll and collide. A knock gives no identity.
"""
