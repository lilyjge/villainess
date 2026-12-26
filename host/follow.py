"""Briefly pace a visible detail, even while a later decision is pending."""

from typing import Annotated, Literal

from pydantic import Field

from .decision import UV, Aim, check_attempt
from .mind import Read
from .model import Reply
from .writing import Writing, WritingChoice, WritingFinal, WritingFinish


class Follow(Reply):
    gap: Annotated[float, Field(ge=0.85, le=3)] | Literal["beside"]
    frame: int
    uv: UV
    action: Literal["follow"]


class FollowingFinal(WritingFinal):
    action: Writing | Follow


class FollowingFinish(WritingFinish):
    finish: FollowingFinal


class FollowingChoice(WritingChoice):
    choice: Read | FollowingFinish

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, FollowingFinish):
            a = self.choice.finish.action
            if isinstance(a, Follow):
                check_attempt(Aim(frame=a.frame, uv=a.uv, action="walk"), packet)


FOLLOW = """
While standing, follow a visible patch on foot for up to 12s. Give gap (0.85–3 m
behind, or "beside" to come alongside when there is space), frame, uv, action
"follow". Aim for a distinct detail. Stops on lost sight or a block.
It can drift. A new look redirects you. Use alone outside a sequence.
"""
