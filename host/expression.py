"""Independent, timed facial movements with no mapping from a private motive."""

from typing import Annotated

from pydantic import Field

from .mind import Read
from .model import Reply
from .perspective import PersonalChoice, PersonalFinal, PersonalFinish

Level = Annotated[float, Field(ge=0, le=1)]


class Face(Reply):
    smile: Level
    knit: Level
    lift: Level
    widen: Level
    holdSeconds: float = Field(ge=0, le=8)


class VisibleFinal(PersonalFinal):
    face: Face | None


class VisibleFinish(PersonalFinish):
    finish: VisibleFinal


class VisibleChoice(PersonalChoice):
    choice: Read | VisibleFinish


FACIAL_MOVEMENT = """
Use face null to let your face continue as it is. To deliberately move your face,
set smile (mouth corners up), knit (brows together), lift (inner brows up) and
widen (eyes wider) from 0 to 1, then holdSeconds from 0 to 8. Movements ease in
and fade. Zero all four to relax. Others may see your movement and interpret it
differently. You can act and speak at the same time.
"""
