"""Return towards a place one remembers seeing, with no named destination."""

from typing import Literal

from pydantic import Field

from .mind import Read
from .model import InvalidReply, Reply
from .posture import Watching
from .sequence import Sequence, SequenceChoice, SequenceFinal, SequenceFinish


class Retrace(Reply):
    retrace: int = Field(ge=1)
    action: Literal["walk"]


class RouteFinal(SequenceFinal):
    action: Watching | Sequence | Retrace


class RouteFinish(SequenceFinish):
    finish: RouteFinal


class RouteChoice(SequenceChoice):
    choice: Read | RouteFinish

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, Read):
            return
        a = self.choice.finish.action
        if isinstance(a, Retrace) and not any(
            im["frame"] == a.retrace
            and im["tick"] < packet["opened"]
            and packet["tick"] - im["tick"] <= 3 * 60 * 60
            for im in packet["images"]
        ):
            raise InvalidReply("Missing earlier personal view")


RETRACE = """
You can try to retrace your steps toward a place you remember, even if you
don't know its name. Use retrace (an earlier attached image's frame number),
action "walk". To bring back an old picture use inspect_memory on its frame
reference first. This is a separate action outside a sequence. It retraces
up to about 24 metres over the last three minutes. You may miss the spot.
The scene can change. An old picture still cannot direct a hand.
"""
