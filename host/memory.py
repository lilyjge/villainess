"""One actor, one paused run. Only private packets and validated choices enter here."""

from copy import deepcopy
from typing import Literal

from .decision import INSTRUCTIONS, Decision, field_guide


class Reflection(Decision):
    guess: str | None
    progress: Literal["unfinished", "complete", "uncertain"]


def instructions():
    return (
        INSTRUCTIONS
        + "\n\n"
        + field_guide()
        + """

Keep direct observations separate from guesses about identity or meaning (guess may be
null). Give your assessment of the whole goal BEFORE the new attempt in progress.
Include any destination you have chosen in your intention. You may revise your plan.
If supplied, history contains your own fallible past reports, attempts and subsequent
sensations. A body's last effect may predate an attempt. Refer to a past entry as
turn:T using its tick. Old evidence IDs within it refer to that turn's input.
Earlier images are memories. You can cite them but aim only at frames in targets."""
    )


def current_view(packet, previous=None):
    """A remembered view cannot confer a live target on a new turn."""
    current = packet["images"][-1]
    if current["tick"] != packet["tick"] or (previous and previous["tick"] >= packet["tick"]):
        raise ValueError("Expected a fresh private image")
    targets = [t for t in packet["targets"] if t["frame"] == current["frame"]]
    if len(targets) != 1:
        raise ValueError("Missing current target")
    return current, targets


class Context:
    """Keep a starting reference and recent experience, or replay the entire short run."""

    def __init__(self, policy):
        if policy not in ("current", "working", "persistent", "views"):
            raise ValueError("Unknown context policy")
        self.policy = policy
        self.entries = []
        self.views = []

    def input(self, packet):
        # Remove the legacy controller's automatic one-turn pre-grasp view.
        # The same contemporary depth target is available under every policy.
        current, targets = current_view(packet, self.views[-1] if self.views else None)
        return deepcopy(
            packet
            | {
                "images": [*self.views, current],
                "targets": targets,
                "history": self.entries,
            }
        )

    def remember(self, packet, answer, after):
        if self.policy == "current":
            return
        view = packet["images"][-1]
        self.views.append(deepcopy(view))
        if self.policy != "persistent":
            del self.views[1:-1]
        if self.policy == "views":
            return
        # No recursive history, simulator results, inferred transfers or developer gaps.
        entry = {
            "tick": packet["tick"],
            "frame": view["frame"],
            "self": packet["self"],
            "sensations": packet["sensations"],
            "report": {
                k: answer[k]
                for k in ("observation", "guess", "indication", "progress", "evidence", "intention")
            },
            "attempt": answer["action"],
            "speech": answer["speech"],
            "after": {"self": after["self"], "sensations": after["sensations"]},
        }
        self.entries.append(deepcopy(entry))
        if self.policy == "working":
            del self.entries[1:-2]
