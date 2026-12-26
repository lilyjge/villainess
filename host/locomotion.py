"""Resolve personal landmarks and picture-relative destinations on any walkable set.

The reply never accepts world coordinates or another person's identifier.
The older CourtChoice schema is kept for exact playback of the first sessions.
"""

from math import hypot, isfinite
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


class Slide(Reply):
    shift: list[float] = Field(min_length=2, max_length=2)
    frame: int
    uv: UV
    hand: Literal["left", "right"]
    action: Literal["slide"]


PhysicalAction = BodyCommand | Destination | Approach | Slide


class PhysicalFinal(WalkFinal):
    action: PhysicalAction | None


class PhysicalFinish(WalkFinish):
    finish: PhysicalFinal


class PhysicalChoice(WalkChoice):
    choice: Read | PhysicalFinish

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, PhysicalFinish):
            action = self.choice.finish.action
            if isinstance(action, Slide):
                if not 0 < hypot(*action.shift) <= 0.36:
                    raise InvalidReply("Invalid distance for one stroke")
                check_attempt(Aim(frame=action.frame, uv=action.uv, action="look"), packet)


SLIDING = """
You can try sliding a resting object on a level surface with a free hand. Supply
shift [left, forward] in metres relative to your body (negative is right or back),
frame, uv, hand, action "slide" in that order. Aim at the object in your picture.
A stroke can be up to 0.36 m. Resistance, reach, edges and other objects can stop
you partway. You do not pick anything up. Look at the result before assuming success.
"""


class Indicate(Reply):
    pointAt: UV
    frame: int
    hand: Literal["left", "right"]
    action: Literal["point"]


class GestureFinal(PhysicalFinal):
    action: PhysicalAction | Indicate | None


class GestureFinish(PhysicalFinish):
    finish: GestureFinal


class GestureChoice(PhysicalChoice):
    choice: Read | GestureFinish

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, GestureFinish):
            a = self.choice.finish.action
            if isinstance(a, Indicate):
                check_attempt(Aim(frame=a.frame, uv=a.pointAt, action="look"), packet)


POINTING = """
To point at a particular spot with a free hand, supply pointAt [u,v], frame,
hand, action "point" in that order. You briefly look there and extend your
finger. Your gesture can be missed or misunderstood. The shorter hand-only
point indicates that side of your body.
"""


class Extend(Reply):
    extend: list[float] = Field(min_length=3, max_length=3)
    holdSeconds: float = Field(ge=1, le=18)
    hand: Literal["left", "right"]
    action: Literal["offer"]


class ExchangeFinal(GestureFinal):
    action: PhysicalAction | Indicate | Extend | None


class ExchangeFinish(GestureFinish):
    finish: ExchangeFinal


class ExchangeChoice(GestureChoice):
    choice: Read | ExchangeFinish

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, ExchangeFinish):
            a = self.choice.finish.action
            if isinstance(a, Extend) and not all(map(isfinite, a.extend)):
                raise InvalidReply("Invalid hand displacement")


HANDOVERS = """
To offer something you hold in open air, use extend [left, height above floor,
forward] in metres relative to your body, holdSeconds (1 to 18), hand, action
"offer" in that order. A point near [0, 1.2, 0.45] is usually within reach.
An offer aimed by picture holds for eight seconds. You can look, speak, wait
with action null, or withdraw by stopping that activity. To take an offered
object, aim "accept" at a visible part of it. Both hands must reach it in time.
"""
