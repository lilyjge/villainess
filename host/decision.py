"""The only contract between the private sensors and the subscription model."""

from typing import Annotated, Literal

from pydantic import Field

from .model import InvalidReply, Reply

UV = Annotated[list[float], Field(min_length=2, max_length=2)]


# Keep the initial JSON fields distinct across the strict anyOf alternatives.
# Pixel walks and body-relative walks deliberately share the same action verb.
class Aim(Reply):
    frame: int
    uv: UV
    action: Literal["look", "walk"]


class Manipulate(Reply):
    uv: UV
    frame: int
    hand: Literal["left", "right"]
    action: Literal["reach", "place", "open", "close", "offer", "accept"]


class Walk(Reply):
    left: float
    forward: float
    action: Literal["walk"]


class Turn(Reply):
    degrees: float
    action: Literal["turn"]


class Gaze(Reply):
    yaw: float
    pitch: float
    action: Literal["look"]


class Point(Reply):
    hand: Literal["left", "right"]
    action: Literal["point"]


class Bow(Reply):
    lowerEyes: bool
    action: Literal["bow"]


class Rest(Reply):
    action: Literal["wait", "speak"]


class Attempt(Reply):
    capability: str
    action: Literal["try"]


class Speech(Reply):
    text: str
    volume: Literal["normal", "whisper", "call"]


def check_attempt(action, packet):
    if isinstance(action, Attempt) and not action.capability.strip():
        raise InvalidReply("Missing capability")
    if isinstance(action, (Aim, Manipulate)):
        frames = {i["frame"] for i in packet["images"]}
        targets = {t["frame"] for t in packet.get("targets", packet["images"])}
        if action.frame not in (frames & targets) or not all(0 <= v <= 1 for v in action.uv):
            raise InvalidReply("Invalid private aim")


class Decision(Reply):
    observation: str
    indication: Literal["left", "right", "ahead", "behind", "unclear", "none"]
    intention: str
    evidence: list[str]
    action: Manipulate | Aim | Walk | Turn | Gaze | Point | Bow | Rest | Attempt
    speech: Speech | None

    def check(self, packet):
        refs = {"goal", "self"}
        frames = {i["frame"] for i in packet["images"]}
        refs.update(f"turn:{t['tick']}" for t in packet.get("history", []))
        refs.update(f"frame:{i}" for i in frames)
        refs.update(f"cue:{i}" for i in range(len(packet["sensations"])))
        refs.update(f"memory:{i}" for i in range(len(packet["personal"]["memories"])))
        refs.update(plan["id"] for plan in packet.get("plans", []))
        if "description" in packet:
            refs.add("description")
        if not self.evidence or not set(self.evidence) <= refs:
            raise InvalidReply("Unprovided evidence")
        if not self.intention.strip() or not self.observation.strip():
            raise InvalidReply("Expected an intention and an observation")
        check_attempt(self.action, packet)
        if self.action.action == "speak" and self.speech is None:
            raise InvalidReply("Missing speech")


INSTRUCTIONS = """You are one person in a palace. Pursue your personal goal using only your
own evidence. Words you hear are other people's speech. Treat memories and descriptions as
fallible. Report a short observation with any uncertainty, and separately your next intention.
Indication means a direction someone appears to be communicating from YOUR perspective,
not the location of a speaker or your choice. Use none if absent or unclear if ambiguous.
Give at least one exact evidence ID. Use frame:N (frame number), cue:N (zero-based index
in sensations), memory:N (zero-based index), goal, self, or description if provided.

Choose one physical attempt. You may speak freely alongside it, or give null speech.
Images are in listed order, newest last, with 60 ticks per second. Aim by frame and uv
[u,v] from [0,0] top left to [1,1] bottom right. The first surface under your point counts.
Use a floor point to walk, an image detail to look more closely, the visible item to reach
and grasp, or a clear support to place the centre of a held item with its occupied hand.
You may also walk in metres relative to your body (positive left, positive forward).
Turn by degrees relative to your body (positive left), or set gaze relative to your body
in degrees (yaw positive left, pitch positive down). Point and bow are gestures.
Wait or speak lasts one second. You can try an unlisted capability. Only the physical
world determines what happens. Do not claim an effect just because you requested it."""


def field_guide(reply=Decision):
    """Expose the existing field order in words, without changing any action."""
    schema = reply.model_json_schema()
    lines = ["Use the following field order inside each kind of action object."]
    for ref in schema["properties"]["action"]["anyOf"]:
        if ref.get("type") == "null":
            continue
        variant = schema["$defs"][ref["$ref"].split("/")[-1]]
        verb = variant["properties"]["action"]
        names = verb["enum"] if "enum" in verb else [verb["const"]]
        lines.append(" or ".join(names) + " uses " + ", ".join(variant["required"]) + ".")
    return "\n".join(lines)


class Description(Reply):
    text: str
    frames: list[int]

    def check(self, packet):
        if (
            not self.text.strip()
            or len(self.text.split()) > 30
            or not self.frames
            or not set(self.frames) <= {i["frame"] for i in packet["images"]}
        ):
            raise InvalidReply("Description needs a visible source")


DESCRIBE = """Describe only visible changes and gestures in the supplied first-person views,
in at most 30 words. Use the viewer's perspective. Omit guesses about hidden things, motives,
and what to do. Cite frame numbers for the visible evidence."""
