"""A short physical inscription, with the same private aim as other hand movements."""

from typing import Literal
from unicodedata import category

from pydantic import Field

from .decision import UV, Aim, check_attempt
from .head import GestureFinal, GestureFinish, HeadChoice
from .mind import Read
from .model import InvalidReply, Reply
from .posture import replace_actions
from .sequence import Movement, Sequence


class Write(Reply):
    text: str = Field(min_length=1, max_length=16)
    size: float = Field(ge=0.012, le=0.052)
    hand: Literal["left", "right"]
    frame: int
    uv: UV
    action: Literal["write"]

    def check(self, packet):
        if self.text.strip() != self.text or any(
            c != " " and category(c)[0] not in "LNPS" for c in self.text
        ):
            raise InvalidReply("Invalid lettering")
        check_attempt(Aim(frame=self.frame, uv=self.uv, action="look"), packet)


class WrittenSequence(Sequence):
    sequence: list[Movement | Write] = Field(min_length=2, max_length=3)


Writing = replace_actions(GestureFinal, {Sequence: WrittenSequence}) | Write


class WritingFinal(GestureFinal):
    action: Writing


class WritingFinish(GestureFinish):
    finish: WritingFinal


class WritingChoice(HeadChoice):
    choice: Read | WritingFinish

    def check_step(self, step, final, packet):
        if isinstance(step, Write):
            step.check(packet)
        else:
            super().check_step(step, final, packet)

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, WritingFinish):
            a = self.choice.finish.action
            if isinstance(a, Write):
                a.check(packet)


WRITING = """
With pigment in a hand you can try writing on an exposed flat surface. Give
text (1 to 16 printed characters), size (0.012 to 0.052 metres per character),
hand, frame, uv at the middle of the line, action "write". It runs left to
right and takes time. Check the result by sight. Anything you read may be false.
"""
