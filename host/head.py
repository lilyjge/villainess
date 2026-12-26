"""Small, visible movements that do not require a new gaze target."""

from typing import Annotated, Literal

from pydantic import Field

from .mind import Read
from .model import Reply
from .retrace import RouteChoice, RouteFinal, RouteFinish


class Head(Reply):
    axis: Literal["pitch", "yaw", "roll"]
    degrees: Annotated[float, Field(ge=2, le=18)] | Annotated[float, Field(ge=-18, le=-2)]
    cycles: int = Field(ge=1, le=3)


class GestureFinal(RouteFinal):
    head: Head | None


class GestureFinish(RouteFinish):
    finish: GestureFinal


class HeadChoice(RouteChoice):
    choice: Read | GestureFinish


HEAD_MOVEMENT = """
Use head null to leave your head alone. To move it briefly, choose pitch
(nod down), yaw (shake, left first), or roll (tilt toward your right).
Use 2 to 18 degrees, negative to reverse direction, and 1 to 3 cycles.
You can still look, speak or act. Wait for self.head to finish before
another gesture. Movement carries no guaranteed meaning.
"""
