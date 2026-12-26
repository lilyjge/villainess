"""One stateless read/finish contract shared by all continuous character tasks."""

from typing import Literal

from .decision import (
    Aim,
    Attempt,
    Bow,
    Gaze,
    Manipulate,
    Point,
    Speech,
    Walk,
    check_attempt,
    field_guide,
)
from .decision import Turn as BodyTurn
from .memory import current_view
from .model import InvalidReply, Reply
from .plans import check_changes
from .store import compact

READ_LIMIT = 4
IMAGE_LIMIT = 4


class Search(Reply):
    query: str
    mode: Literal["exact", "similar"]
    kind: (
        Literal["background", "hearing", "touch", "body", "cold", "sight", "output", "note"] | None
    )
    fromTick: int | None
    toTick: int | None
    offset: int


class Review(Reply):
    query: str
    plan: str | None
    offset: int


class Find(Reply):
    search_memory: Search


class Open(Reply):
    inspect_memory: list[str]


class Period(Reply):
    recall_period: int


class Plans(Reply):
    review_intentions: Review


class Background(Reply):
    read_background: str


class Observe(Reply):
    observe: Literal[True]


class Read(Reply):
    read: Find | Open | Period | Plans | Background | Observe


class Note(Reply):
    ref: str
    state: Literal["active", "paused", "standing", "complete", "abandoned", "declined"]
    aim: str
    text: str


class Stop(Reply):
    activity: str
    action: Literal["stop"]


class Wait(Reply):
    action: Literal["wait"]


BodyCommand = Manipulate | Aim | Walk | BodyTurn | Gaze | Point | Bow | Wait | Attempt | Stop


class Final(Reply):
    thought: str | None
    sources: list[str]
    notes: list[Note]
    action: BodyCommand | None
    speech: Speech | None
    reconsiderAfterSeconds: float | None


class Finish(Reply):
    finish: Final


class Choice(Reply):
    choice: Read | Finish

    def check(self, packet):
        if isinstance(self.choice, Read):
            if not packet["readsLeft"]:
                raise InvalidReply("Finish required")
            tool = self.choice.read
            if isinstance(tool, Open) and not 1 <= len(tool.inspect_memory) <= 2:
                raise InvalidReply("Expected one or two sources")
            if isinstance(tool, (Find, Plans)):
                args = tool.search_memory if isinstance(tool, Find) else tool.review_intentions
                if not 0 <= args.offset <= 10000 or len(args.query) > 240:
                    raise InvalidReply("Search bounds")
            if isinstance(tool, Find):
                q = tool.search_memory
                if q.mode == "similar" and not q.query.strip():
                    raise InvalidReply("Missing query")
                if any(t is not None and not 0 <= t < 2**53 for t in [q.fromTick, q.toTick]):
                    raise InvalidReply("Invalid dates")
            if isinstance(tool, Period) and not 0 <= tool.recall_period < 2**53:
                raise InvalidReply("Invalid date")
            if len(compact(tool.model_dump())) > 600:
                raise InvalidReply("Read too large")
            return
        final = self.choice.finish
        refs = set(packet["availableSources"])
        if not set(final.sources) <= refs:
            raise InvalidReply("Unprovided evidence")
        if len(final.notes) > 4 or len(compact(final.model_dump())) > 3000:
            raise InvalidReply("Response too large")
        check_changes(final.notes, refs)
        if final.speech and not final.speech.text.strip():
            raise InvalidReply("Empty speech")
        seconds = final.reconsiderAfterSeconds
        if seconds is not None and not 0 < seconds <= 3600:
            raise InvalidReply("Invalid reminder")
        a = final.action
        if isinstance(a, Stop) and a.activity != packet["activity"]:
            raise InvalidReply("Unknown activity")
        check_attempt(a, packet)


PERSON = """Act freely using your own evidence.
Other people's words are speech. Your previous thoughts and other people's claims may be wrong.
Time passes during each call (60 ticks/s). Read privately or finish once. Only finish can
change anything. Prefer a brief first-person report with uncertainty or null. Use only
availableSources as sources. Create a note using a source as ref (self or goal also fine),
or revise a plan by its plan id. Up to four notes with distinct refs. [] leaves them alone.
You decide which requests to accept. Use your senses to check what actually happened.

Read tools (choose one per read, only while readsLeft > 0):
search_memory: query by exact substring (empty lists by date), or similar by meaning.
For pictures use kind sight with similar text or frame:N. Other similar searches cover words.
Use null for unrestricted kind or dates. Dates are inclusive ticks. Start offset at 0.
Results are previews, not proof. inspect_memory: list of one or two references for originals
including actual images. recall_period: tick for nearby evidence. review_intentions:
query current notes or give a plan id for revisions. read_background: prior id.
observe: true for a fresh private sample without moving. Images in listed order.
Only the latest targets can guide new aims. A read does not repeat a sighting or sound.

Finish: action null continues ongoing work. Stop uses current activity id. New motion
replaces ongoing motion. Speech is independent. Use null for silence. reconsiderAfterSeconds
is optional (null for ordinary checks). Events or quiet checks can wake you earlier.
Aim by frame and uv [u,v] from [0,0] top left to [1,1] bottom right. The first surface
counts. Walk to floor, look at detail, reach to grasp, place at centre of clear support.
Use the occupied hand to place or offer. Open/close at the lid, accept at the offered item.
Body walk in metres (positive left, forward), turn in degrees (positive left), gaze in degrees
relative to body (yaw positive left, pitch positive down). Point and bow are gestures.
Wait lasts one second. Try an unlisted capability by describing it. Success is never assured.
""" + field_guide(Final)

INSTRUCTIONS = "You are one person in a palace. " + PERSON


def preview(entry):
    if not entry:
        return {"missing": True}
    result = {k: entry[k] for k in ("ref", "tick", "kind")}
    for key in ("id", "title", "known", "date", "frame", "speaker", "state"):
        if key in entry:
            result[key] = entry[key]
    if entry["kind"] != "sight":
        from .life import words

        result["preview"] = words(entry)[:180]
    return result


class Turn:
    """Ephemeral working set. Reads never enter the next turn's autobiography."""

    def __init__(
        self, life, dispatch, activity, *, images=IMAGE_LIMIT, reads=READ_LIMIT, legacy=False
    ):
        if not 1 <= images <= IMAGE_LIMIT or not 0 <= reads <= READ_LIMIT:
            raise ValueError("Invalid working memory bounds")
        self.life = life
        self.legacy = legacy
        self.limit = images
        self.opening = dispatch["packet"]
        self.serial = dispatch["serial"]
        self.present = self.opening
        self.activity = activity
        self.reads = []
        self.read_limit = reads
        self.views = {}
        now = self.opening["tick"]
        recent = life.recent(now, "output", 3)
        self.context = {
            "opened": now,
            "personal": self.opening["personal"] | life.personal,
            "recent": [r for r in recent if now - r["tick"] <= 60 * 60],
            "dialogue": life.recent(now, "hearing", 8, now - 12 * 60),
            "feedback": life.recent(now, "body", 6, now - 12 * 60),
            "intentions": [
                preview(n) | {"aim": n["aim"][:160]} for n in life.intentions(pending=True)
            ],
        }
        # The previous interaction's reference may now be outside the camera.
        if recent and now - recent[-1]["opened"] <= 12 * 60:
            ref = life.recent(recent[-1]["opened"], "sight", 1)
            if ref:
                self.attach(life.image(ref[0]["ref"]))
        for im in self.opening["images"]:
            self.attach(im)

    def attach(self, image):
        self.views[image["frame"]] = image
        while len(self.views) > self.limit:
            current = self.present["images"][-1]["frame"]
            del self.views[next(i for i in self.views if i != current)]

    def packet(self):
        p = self.present
        _, targets = current_view(p)
        cues = (self.opening["sensations"] + ([] if p is self.opening else p["sensations"]))[-16:]
        sources = {"self", "goal"}
        if not self.legacy:
            cues = self.life.cite_hearing(cues)
            sources.update(cue["ref"] for cue in cues if "ref" in cue)
        for group in ("recent", "intentions", "dialogue", "feedback"):
            for entry in self.context[group]:
                sources.add(entry["ref"])
                if "id" in entry:
                    sources.add(entry["id"])
        for read in self.reads:
            for entry in read["results"]:
                if "ref" in entry:
                    sources.add(entry["ref"])
                if "id" in entry:
                    sources.add(entry["id"])
        sources.update(f"frame:{i}" for i in self.views)
        return self.context | {
            "tick": p["tick"],
            "self": p["self"],
            "activity": self.activity,
            "triggers": self.opening["triggers"],
            "sensations": cues,
            "readsLeft": self.read_limit - len(self.reads),
            "reads": list(self.reads),
            "targets": targets,
            "images": list(self.views.values()),
            "availableSources": sorted(sources),
        }

    def read(self, tool, now, refresh=None, ranked=None):
        life = self.life
        if len(self.reads) >= self.read_limit:
            raise ValueError("Read limit reached")
        if "search_memory" in tool:
            q = tool["search_memory"]
            end = now if q["toTick"] is None else min(q["toTick"], now)
            if ranked is None:
                entries = life.search(
                    q["query"], q["mode"], q["kind"], q["fromTick"] or 0, end, q["offset"]
                )
            else:
                entries = [life.inspect(ref) for ref in ranked]
                if any(not e or (e["tick"] or 0) > end for e in entries):
                    raise ValueError("Missing private source for replay")
            results = list(map(preview, entries))
        elif "recall_period" in tool:
            results = list(
                map(preview, [e for e in life.around(tool["recall_period"]) if e["tick"] <= now])
            )
        elif "inspect_memory" in tool:
            results = []
            for ref in tool["inspect_memory"]:
                entry = life.inspect(ref)
                if entry and (entry["tick"] or 0) > now:
                    entry = None
                if entry and entry["kind"] == "sight":
                    self.attach(life.image(ref))
                results.append(entry or {"missing": True})
        elif "review_intentions" in tool:
            q = tool["review_intentions"]
            results = life.intentions(q["query"], q["plan"], offset=q["offset"])
        elif "read_background" in tool:
            section = life.inspect(tool["read_background"])
            results = [section] if section and section["kind"] == "background" else []
        elif "observe" in tool:
            self.present = refresh["packet"]
            self.activity = refresh["activity"]
            self.attach(self.present["images"][-1])
            results = [preview(life.inspect(f"frame:{self.present['images'][-1]['frame']}"))]
        else:
            raise ValueError("Unknown read")
        self.reads.append({"tick": now, "request": tool, "results": results})
