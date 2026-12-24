"""An actor's own intentions, independent of the task, world and evaluation."""

from copy import deepcopy
from typing import Literal

from .decision import (
    INSTRUCTIONS,
    Aim,
    Attempt,
    Bow,
    Decision,
    Gaze,
    Manipulate,
    Point,
    Turn,
    Walk,
    field_guide,
)
from .model import InvalidReply, Reply


class Control(Reply):
    action: Literal["wait", "speak", "resume", "discard"]


class Change(Reply):
    ref: str
    aim: str
    state: Literal["active", "paused", "complete", "abandoned", "declined"]
    confirmed: str | None
    next: str | None
    reason: str | None


class Choice(Decision):
    action: Manipulate | Aim | Walk | Turn | Gaze | Point | Bow | Control | Attempt
    guess: str | None
    changes: list[Change]

    def check(self, packet):
        super().check(packet)
        refs = {"self", "goal"}
        refs.update(f"cue:{i}" for i in range(len(packet["sensations"])))
        refs.update(f"frame:{im['frame']}" for im in packet["images"])
        refs.update(p["id"] for p in packet["plans"])
        for change in self.changes:
            if change.ref not in refs or not change.aim.strip():
                raise InvalidReply("Invalid plan reference or aim")
            refs.remove(change.ref)


def instructions(reply=Choice):
    return (
        INSTRUCTIONS
        + "\n\n"
        + field_guide(reply)
        + """

Decide for yourself which requests to accept, postpone or refuse. Keep guesses about
identity or meaning separate in guess (or null). Your private plans are your own notes.
In changes write only new or revised notes, one per ref. Use [] to leave them alone.
To start a note, use the source cue:N, frame:N, self or goal as ref. To revise one,
use its plan:N id. You can also cite these ids as evidence. Give the aim in your own
words, status BEFORE acting, last confirmed progress, unfinished step and reason for
changing course or pausing. Use null where inapplicable. Keep each field brief.
The previous attempt may have been interrupted or failed. Check your own senses.
Only targets can guide an aim. You can act while a movement is paused. Resume retries
only its unfinished part at the original point. Discard clears the paused movement.
An idle unfinished part means no movement remains. Neither command undoes an effect."""
    )


class Notebook:
    """Only changes the actor writes survive. Never inject heard requests as goals."""

    def __init__(self):
        self.notes = {}
        self.previous = None
        self.view = None
        self.serial = 0

    def input(self, packet):
        current = packet["images"][-1]
        if current["tick"] != packet["tick"] or (self.view and self.view["tick"] >= packet["tick"]):
            raise ValueError("Expected a fresh private image")
        targets = [t for t in packet["targets"] if t["frame"] == current["frame"]]
        if len(targets) != 1:
            raise ValueError("Missing current target")
        return deepcopy(
            packet
            | {
                "actions": [*packet["actions"], "resume", "discard"],
                "targets": targets,
                "images": [self.view, current] if self.view else [current],
                "plans": list(self.notes.values()),
                "previous": self.previous,
            }
        )

    def remember(self, packet, answer):
        tick = packet["tick"]
        for note in answer["changes"]:
            fields = deepcopy(note)
            ref = fields.pop("ref")
            if ref.startswith("plan:"):
                origin = self.notes[ref]["source"]
            else:
                origin = {"tick": tick, "ref": ref}
                self.serial += 1
                ref = f"plan:{self.serial}"
            self.notes[ref] = {"id": ref, "source": origin, "updated": tick, **fields}
        # Keep unfinished commitments regardless of how many other actions pass.
        closed = sorted(
            (p for p in self.notes.values() if p["state"] not in ("active", "paused")),
            key=lambda p: p["updated"],
        )
        for old in closed[:-4]:
            del self.notes[old["id"]]
        self.view = deepcopy(packet["images"][-1])
        self.previous = deepcopy(
            {
                "tick": tick,
                "intention": answer["intention"],
                "attempt": answer["action"],
                "speech": answer["speech"],
            }
        )
