"""Short, interruptible groups of existing physical requests."""

from functools import reduce
from operator import or_
from types import NoneType
from typing import Literal, get_args

from pydantic import Field

from .mind import Read, Stop
from .model import Reply
from .posture import (
    PostureAction,
    Watching,
    WatchingChoice,
    WatchingFinal,
    WatchingFinish,
)

# One layer, no new privileged targets and no stop embedded in another act.
Movement = reduce(or_, (a for a in get_args(PostureAction) if a not in (NoneType, Stop)))


class Sequence(Reply):
    sequence: list[Movement] = Field(min_length=2, max_length=3)
    action: Literal["sequence"]


class SequenceFinal(WatchingFinal):
    action: Watching | Sequence


class SequenceFinish(WatchingFinish):
    finish: SequenceFinal


class SequenceChoice(WatchingChoice):
    choice: Read | SequenceFinish

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, Read):
            return
        final = self.choice.finish
        if isinstance(final.action, Sequence):
            for step in final.action.sequence:
                # Reuse every single-request validator, including private
                # evidence, familiar places and limited surface strokes.
                # Concurrent gestures added by later contracts are validated
                # once at the top level. They are not repeated at each step.
                answer = final.model_dump(include=set(WatchingFinal.model_fields))
                answer["action"] = step.model_dump()
                part = WatchingChoice.model_validate({"choice": {"finish": answer}})
                part.check(packet)


SEQUENCES = """
For a short familiar movement, you can give sequence (a list of two or three
ordinary actions), action "sequence". The actions run in order. Do not nest a
stop or watch. All picture aims must be in the current targets. A spot stays
where you saw it. Relative steps, turns and arm directions use your pose when
that part begins. A failed step ends the sequence. Earlier effects remain.
self.step gives index starting at 1, total and pending if the next part
has yet to start. Use null to continue, or stop with the current activity.
Speech begins with the first step. Check your senses before assuming the result.
"""
