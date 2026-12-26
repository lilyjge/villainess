"""Opt-in alternatives. Ordinary private turns retain the exact milestone 6 contract."""

import re
from typing import Literal

from ..mind import INSTRUCTIONS, BodyCommand, Choice, Final, Finish, Read, Turn, preview
from ..model import InvalidReply, Reply


class Act(Reply):
    act: BodyCommand


class Rapid(Reply):
    choice: Read | Finish | Act

    def check(self, packet):
        if not isinstance(self.choice, Act):
            Choice(choice=self.choice).check(packet)
            return
        if not self.choice.act or not packet["commandsLeft"]:
            raise InvalidReply("No early command available")
        Choice(
            choice=Finish(
                finish=Final(
                    action=self.choice.act,
                    thought=None,
                    sources=[],
                    speech=None,
                    notes=[],
                    reconsiderAfterSeconds=None,
                )
            )
        ).check(packet)


def contract(mode: Literal["A", "B", "C"]):
    if mode == "A":
        return INSTRUCTIONS, Choice
    if mode not in ("B", "C"):
        raise ValueError("Unknown timing option")
    timing = (
        "This ends the turn. You can reconsider on the next view with fresh context."
        if mode == "B"
        else "You continue this turn with your reads and a fresh view. Earlier attempts are not proof of success."
    )
    return INSTRUCTIONS.replace(
        "Read privately or finish once. Only finish can\nchange anything.",
        "Read privately, finish once, or use act for an immediate body command while commandsLeft > 0. "
        "Use the same action format as in finish. "
        + timing
        + " Only finish can also speak, write notes or report thoughts.",
    ), Rapid


def suggestion(life, now, dialogue):
    """At most one old testimony sharing two longer words. No identity inference."""

    def tokens(words):
        return set(re.findall(r"[^\W\d_]{4,}", words.casefold()))

    heard = set()
    for cue in dialogue:
        heard.update(tokens(cue.get("words", "")))
    if len(heard) < 2:
        return None
    best, score = None, 1
    for row in life.db.execute(
        """SELECT ref FROM history WHERE kind='hearing' AND tick < ?
           ORDER BY tick DESC,rowid DESC LIMIT 512""",
        (now - 60 * 60,),
    ):
        entry = life.inspect(row[0])
        overlap = len(tokens(entry.get("words", "")) & heard)
        if overlap > score:
            best, score = entry, overlap
    return preview(best) if best else None


class StudyTurn(Turn):
    def __init__(self, life, state, images, options, frames):
        super().__init__(life, state["dispatch"], state["activity"], images=images)
        self.mode = options["mode"]
        self.frames = frames
        self.attempts = []
        self.prior_cues = []
        if options.get("remind"):
            hint = suggestion(life, self.opening["tick"], self.context["dialogue"])
            if hint:
                self.context["possiblyRelatedHearing"] = hint

    def continue_after(self, action, tick, state):
        self.attempts.append({"tick": tick, "action": action})
        self.prior_cues = self.packet()["sensations"]
        self.present = state["dispatch"]["packet"]
        self.activity = state["activity"]
        for im in self.present["images"]:
            self.attach(im)

    def packet(self):
        p = super().packet()
        if self.mode != "A":
            p["commandsLeft"] = (1 if self.mode == "B" else 2) - len(self.attempts)
            if self.attempts:
                p["attempts"] = list(self.attempts)
                cues = []
                for cue in self.prior_cues + p["sensations"]:
                    if cue not in cues:
                        cues.append(cue)
                p["sensations"] = cues[-16:]
        hint = p.get("possiblyRelatedHearing")
        refs = set(p["availableSources"])
        if hint:
            refs.add(hint["ref"])
        refs.update(c["ref"] for c in p["sensations"] if "ref" in c)
        p["availableSources"] = sorted(refs)
        # Attach only contemporaneous posture and the recorded surface grids
        # of actually supplied pictures, including inspected originals.
        current = self.frames.get(p["targets"][0]["frame"], {})
        if "proprioception" in current:
            p["proprioception"] = current["proprioception"]
        if "visibleSpace" in current:
            p["visibleSpace"] = [self.frames[i["frame"]]["visibleSpace"] for i in p["images"]]
        return p
