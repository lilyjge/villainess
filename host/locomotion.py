"""Resolve personal landmarks and picture-relative destinations on any walkable set.

The reply never accepts world coordinates or another person's identifier.
The older CourtChoice schema is kept for exact playback of the first sessions.
"""

from typing import Literal

from pydantic import Field

from .decision import UV, Aim, check_attempt
from .mind import BodyCommand, Choice, Final, Finish, Read
from .model import InvalidReply, Reply


class Destination(Reply):
    place: str
    action: Literal["walk"]


class CourtFinal(Final):
    action: BodyCommand | Destination | None


class CourtFinish(Finish):
    finish: CourtFinal


class CourtChoice(Choice):
    choice: Read | CourtFinish

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, CourtFinish):
            action = self.choice.finish.action
            if isinstance(action, Destination) and action.place not in packet["personal"]["places"]:
                raise InvalidReply("Unfamiliar destination")


class Approach(Reply):
    shortOf: float = Field(ge=0.4, le=3)
    frame: int
    uv: UV
    action: Literal["approach"]


class WalkFinal(CourtFinal):
    action: BodyCommand | Destination | Approach | None


class WalkFinish(CourtFinish):
    finish: WalkFinal


class WalkChoice(CourtChoice):
    choice: Read | WalkFinish

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, WalkFinish):
            action = self.choice.finish.action
            if isinstance(action, Approach):
                check_attempt(Aim(frame=action.frame, uv=action.uv, action="walk"), packet)


WALKING = """
You may approach any visible surface. Use shortOf (0.4 to 3 metres), frame, uv, action
"approach" in that order. Stop that distance before the observed spot and face it, or
just face it if already close. A moving person may have gone elsewhere by then.
personal.gazeDegrees is your head direction at opening, relative to your body.
Allow time for travel and speech. You can let work continue while listening.
"""
