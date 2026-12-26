"""Add support changes without adding a destination or passing object identity."""

from functools import reduce
from operator import or_
from typing import Literal, get_args

from .decision import Aim
from .expression import VisibleChoice, VisibleFinal, VisibleFinish
from .mind import Read, Wait


class PictureAction(Aim):
    action: Literal["look", "walk", "sit"]


class InPlace(Wait):
    action: Literal["wait", "stand"]


# Keep each strict schema alternative distinguishable by its first key.
# Extending Aim also preserves the normal private-frame validation.
def replace_actions(final, extensions):
    return replace_members(final.model_fields["action"].annotation, extensions)


def replace_members(choices, extensions):
    return reduce(or_, (extensions.get(action, action) for action in get_args(choices)))


PostureAction = replace_actions(VisibleFinal, {Aim: PictureAction, Wait: InPlace})


class PostureFinal(VisibleFinal):
    action: PostureAction


class PostureFinish(VisibleFinish):
    finish: PostureFinal


class PostureChoice(VisibleChoice):
    choice: Read | PostureFinish


POSTURE = """
To sit, aim at a clear patch on the top of a nearby low, flat solid surface in
your picture (frame, uv, action "sit"). Get within two metres and look down if
needed. You take a few steps, turn and lower yourself if there is room. Check
self.posture. You can look, speak, gesture and reach from a seat. Use action
"stand" to rise. Walking, turning or bowing will first bring you to your feet.
"""


class WatchAction(Aim):
    action: Literal["look", "walk", "sit", "watch"]


Watching = replace_actions(PostureFinal, {PictureAction: WatchAction})


class WatchingFinal(PostureFinal):
    action: Watching


class WatchingFinish(PostureFinish):
    finish: WatchingFinal


class WatchingChoice(PostureChoice):
    choice: Read | WatchingFinish


PURSUIT = """
To keep watching a moving patch in a picture, give frame, uv, action "watch".
Pick a distinct detail. Your eyes can try to follow it for six seconds while
you walk or speak. You may lose it, or follow something that looks similar.
personal.tracking reports following, lost or finished. A fresh action other
than wait redirects attention. This does not move your feet or guide your hands.
"""
