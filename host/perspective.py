"""Revisable interpretations in one person's private life.

A report can describe someone else's beliefs without access to that person's
background or history. There is no truth score and no update by the world.
"""

from typing import Literal

from pydantic import Field

from .cognition import Attention, SituatedTurn
from .locomotion import ExchangeChoice, ExchangeFinal, ExchangeFinish
from .mind import Read
from .model import InvalidReply, Reply


class Belief(Reply):
    about: Literal["situation", "another person", "myself"]
    claim: str = Field(min_length=1, max_length=180)
    confidence: Literal["possible", "likely", "unlikely", "withdrawn"]
    basis: str
    revises: str | None


class PersonalFinal(ExchangeFinal):
    belief: Belief | None


class PersonalFinish(ExchangeFinish):
    finish: PersonalFinal


class PersonalChoice(ExchangeChoice):
    choice: Read | PersonalFinish

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, Read):
            return
        b = self.choice.finish.belief
        if b is None:
            return
        if not b.claim.strip() or b.basis not in packet["availableSources"]:
            raise InvalidReply("Expected a personal source and a claim")
        if not (b.basis == "self" or b.basis.startswith(("sense:", "frame:", "turn:", "prior:"))):
            raise InvalidReply("Cite a sample, background, own report or self")
        if b.revises is None:
            if b.confidence == "withdrawn":
                raise InvalidReply("Only existing beliefs can be withdrawn")
        elif b.revises not in packet["mayRevise"]:
            raise InvalidReply("Unknown or outdated belief")


PERSONAL_POLICY = Attention(beliefs=2)


class PerspectiveTurn(SituatedTurn):
    """A revision names a current entry this person actually recalled or read."""

    def __init__(self, life, dispatch, activity, *, policy=PERSONAL_POLICY):
        super().__init__(life, dispatch, activity, policy=policy)
        self.context.setdefault("beliefs", [])

    def read(self, tool, now, refresh=None, ranked=None):
        super().read(tool, now, refresh, ranked)
        for entry in self.reads[-1]["results"]:
            if entry.get("kind") == "belief":
                entry["superseded"] = self.life.superseded(entry["ref"], now)

    def packet(self):
        packet = super().packet()
        refs = set(packet["availableSources"])
        revisable = set()
        for entry in packet["beliefs"]:
            refs.add(entry["ref"])
            revisable.add(entry["ref"])
        for read in packet["reads"]:
            for entry in read["results"]:
                if entry.get("kind") == "belief" and not entry["superseded"]:
                    revisable.add(entry["ref"])
        packet["mayRevise"] = sorted(revisable)
        packet["availableSources"] = sorted(refs)
        return packet


def recorded_basis(packet, ref):
    """Format a citation for the viewer from this packet alone."""
    if ref == "self":
        return {"kind": "self"}
    for image in packet["images"]:
        if ref == f"frame:{image['frame']}":
            return {"kind": "sight", "tick": image["tick"]}
    for group in ("dialogue", "sensations", "feedback", "recent", "recalled"):
        for e in packet.get(group, []):
            if e.get("ref") == ref:
                return {"kind": e.get("kind", e.get("sense"))} | {
                    k: e[k] for k in ("tick", "speaker") if k in e
                }
            for part in e.get("continuation", ()):
                if part["ref"] == ref:
                    return {"kind": "hearing", "tick": part["tick"]} | (
                        {"speaker": e["speaker"]} if "speaker" in e else {}
                    )
    for read in packet.get("reads", []):
        for e in read["results"]:
            if e.get("ref") == ref:
                return {k: e[k] for k in ("kind", "tick", "speaker") if k in e}
    for entry in packet.get("intentions", []):
        origin = entry.get("origin") or {}
        if origin.get("ref") == ref:
            return origin
    return None


INTERPRETATION = """
Beliefs are your private interpretations. What someone might know or want is a
guess. They can miss things you see or hear. Keep belief null unless a useful
impression forms or changes. Give one short claim, your confidence in it and
a basis from availableSources (sense, frame, prior, your turn or self).
Use revises null for a new belief. To change or withdraw one, cite its current
ref from mayRevise. Older versions remain in memory. Use search_memory with
kind null to find them. Speech, beliefs and intentions are separate.
"""
