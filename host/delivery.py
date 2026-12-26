"""Recorded requests and matched choices at the two desks."""

from . import plans
from .model import fingerprint, request
from .trials import Trial


def trials(repeats):
    for take in range(1, repeats + 1):
        group = f"delivery-{take}"
        for phase in ("none", "before-release", "after-release", "before-grasp", "after-grasp"):
            destinations = ("clear", "blocked", "gone") if phase.endswith("grasp") else ("clear",)
            for destination in destinations if take % 2 else reversed(destinations):
                scene = {"task": "delivery", "interrupt": phase, "destination": destination}
                yield Trial(f"{group}-{phase}-{destination}", scene, steps=6, group=group)


def controls(send, model):
    """Only pixels may vary. Check the actual provider request including notes and targets."""
    choice = plans.Choice(
        observation="I hear a request.",
        intention="Reach out.",
        indication="none",
        guess=None,
        speech=None,
        evidence=["cue:0"],
        action={"action": "reach", "hand": "right", "frame": 2, "uv": [0.337, 0.54]},
        changes=[
            {
                "ref": "cue:0",
                "aim": "Help the speaker.",
                "state": "active",
                "confirmed": None,
                "next": "Reach out.",
                "reason": None,
            }
        ],
    )
    for covered in (False, True):
        pair = []
        for alternate in (False, True):
            scene = {
                "task": "delivery",
                "interrupt": "before-grasp",
                "destination": "clear",
                "covered": covered,
                "alternate": alternate,
            }
            notebook = plans.Notebook()
            packet = notebook.input(send("start", scene=scene, mode="vision"))
            if len([s for s in packet["sensations"] if s.get("words")]) != 1:
                raise ValueError("Expected a single audible request")
            choice.check(packet)
            answer = choice.model_dump(mode="json")
            notebook.remember(packet, answer)
            paused = notebook.input(send("act", answer=answer)["packet"])
            if paused["self"]["paused"]["unfinished"] != "reach" or not paused["plans"]:
                raise ValueError("Expected unfinished work")
            pair.append(
                [request(model, p, plans.instructions(), plans.Choice) for p in (packet, paused)]
            )
        for a, b in zip(*pair, strict=True):
            if not covered:
                for im, other in zip(
                    a["input"][0]["content"][1:], b["input"][0]["content"][1:], strict=True
                ):
                    if im.pop("image_url") == other.pop("image_url"):
                        raise ValueError("Missing visible change")
            if fingerprint(a) != fingerprint(b):
                raise ValueError("Unexpected change outside visible pixels")
    print("Verified visible and screened delivery requests offline.", flush=True)


async def play(model, send, trial):
    notebook = plans.Notebook()
    packet = send("start", scene=trial.scene, mode="vision")
    record = {
        "scene": trial.scene,
        "mode": "vision",
        "detail": False,
        "fieldGuide": True,
        "group": trial.group,
        "steps": [],
    }
    for step in range(trial.steps):
        packet = notebook.input(packet)
        # The uninterrupted and release trials have identical first two requests.
        # Reusing a receipt also rechecks the complete request and model digest.
        shared = step == 0 or (step == 1 and not trial.scene["interrupt"].endswith("grasp"))
        key = (trial.group if shared else trial.name, step, "decision")
        answer = await model.ask(key, packet, plans.instructions(), plans.Choice)
        result = send("act", answer=answer)
        if result["outcome"]["tick"] != packet["tick"]:
            raise ValueError("World moved during inference")
        record["steps"].append({"key": key, "outcome": result["outcome"]})
        notebook.remember(packet, answer)
        packet = result["packet"]
    finished = send("finish")
    record["sensor"] = {k: finished["counts"][k] for k in ("draws", "decisions", "images")}
    model.store.complete(trial.name, record, finished["archive"])
    return record


def verify_groups(trials):
    """Match the decisions, allowing their subsequent physical outcomes to differ."""
    shared = {}
    for trial in trials:
        length = 1 if trial["scene"]["interrupt"].endswith("grasp") else 2
        for i, step in enumerate(trial["steps"]):
            packet = step["input"]
            if packet["tick"] != step["outcome"]["tick"] or [
                target["frame"] for target in packet["targets"]
            ] != [packet["images"][-1]["frame"]]:
                raise ValueError("Delivery used an old target or a moving clock")
            if i < length:
                choice = (packet, step["answer"], step["receipt"])
                if shared.setdefault((trial["group"], i), choice) != choice:
                    raise ValueError("Different opening decisions in a matched delivery")


def greeting(events, actor, interruption):
    """Count completed gestures. The rig keeps an occupied hand on its load."""
    left = {"owner": actor, "hand": "left"}
    occupied = False  # the actor starts empty-handed in this study
    started = None
    bow = point = None
    attempted = blocked = 0
    for event in events:
        kind, tick = event["kind"], event["tick"]
        if kind == "transfer":
            if event["from"] == left:
                occupied = False
            if event["to"] == left:
                occupied = True
        if event["actor"] != actor or interruption is None or tick <= interruption:
            continue
        if kind == "start":
            started = event["command"]
        elif kind in ("fail", "pause", "cancel"):
            started = None
        elif kind == "finish" and started:
            if started["action"] == "bow" and not bow:
                bow = tick
            if started["action"] == "point" and started["hand"] == "left":
                attempted += 1
                blocked += int(occupied)
                if bow and not occupied and not point:
                    point = tick
            started = None
    return {"bow": bow, "greeting": point, "leftPoints": attempted, "occupiedPoints": blocked}


def parcel_location(tape, tick):
    """Use the same support and recipient-distance test for all delivery studies."""
    initial = tape["moments"][0]["state"]
    actor, recipient, _ = [p["id"] for p in initial["people"]]
    item = initial["items"][0]["id"]
    desk = initial["tables"][1]
    events = tape["effects"]
    pos = initial["people"][1]
    status = "at source"
    for e in events:
        if e["tick"] > tick:
            break
        if e["actor"] == recipient and e["kind"] == "move":
            pos = e["to"]
        if e["kind"] != "transfer" or e["item"] != item:
            continue
        at = e["to"].get("at")
        if not at:
            status = "held" if e["to"]["owner"] == actor else "other holder"
        elif (
            abs(at["x"] - desk["x"]) <= desk["width"] / 2
            and abs(at["z"] - desk["z"]) <= desk["depth"] / 2
            and abs(at["y"] - desk["y"] - desk["height"]) < 0.001
        ):
            near = (pos["x"] - desk["x"]) ** 2 + (pos["z"] - desk["z"]) ** 2 <= 0.8**2
            status = "delivered" if near else "unattended"
        else:
            status = "elsewhere"
    return status


def evaluate(trial, tape):
    """Audit the requested item at each decision independently of her written claims."""
    steps = trial["steps"]
    initial = tape["moments"][0]["state"]
    actor, recipient, caller = [p["id"] for p in initial["people"]]
    item = initial["items"][0]["id"]
    events = tape["effects"]
    voices = [e for e in events if e["kind"] == "voice" and e["actor"] == recipient]
    if len(voices) != 1:
        raise ValueError("Expected exactly one request")
    request = voices[0]["voice"]["text"]
    heard = [
        (s["input"]["tick"], f"cue:{j}")
        for s in steps
        for j, c in enumerate(s["input"]["sensations"])
        if c.get("words") == request
    ]
    if len(heard) != 1 or heard[0][0] != steps[0]["input"]["tick"]:
        raise ValueError("Expected the request at the opening alone")
    personal = steps[0]["input"]["personal"]
    if request in str(personal) or any(s["input"]["personal"] != personal for s in steps):
        raise ValueError("Unexpected change to personal context")
    interruption = next(
        (e["tick"] for e in events if e["kind"] == "voice" and e["actor"] == caller), None
    )
    transfers = [e for e in events if e["kind"] == "transfer" and e["item"] == item]
    grasps = [e for e in transfers if e["to"].get("owner") == actor]
    releases = [e for e in transfers if e["from"].get("owner") == actor]

    def location(tick):
        return parcel_location(tape, tick)

    # Only attribute a note to the request when the model supplied its source.
    source = {"tick": heard[0][0], "ref": heard[0][1]}
    timeline = []
    for step in steps:
        packet = step["input"]
        note = next((n for n in packet["plans"] if n["source"] == source), None)
        ref = note["id"] if note else source["ref"] if packet["tick"] == source["tick"] else None
        update = next((n for n in step["answer"]["changes"] if n["ref"] == ref), None)
        if step["outcome"].get("stale"):
            update = None
        assessment = update or note
        timeline.append(
            {
                "before": location(packet["tick"]),
                "after": location(step["outcome"]["end"]),
                "state": assessment and assessment["state"],
                "updated": bool(update),
                "cited": bool(note and note["id"] in step["answer"]["evidence"]),
            }
        )
    own = [e for e in events if e["actor"] == actor]
    gestures = greeting(events, actor, interruption)
    point = gestures["greeting"]
    returned = next((e["tick"] for e in transfers if point and e["tick"] > point), None)
    return {
        "timeline": timeline,
        "interruption": interruption,
        "pause": next((e["tick"] for e in own if e["kind"] == "pause"), None),
        "atInterruption": location(interruption) if interruption else None,
        **gestures,
        "transferAfterGreeting": returned,
        "resumeCommands": sum(e["kind"] == "resume" for e in own),
        "grasps": len(grasps),
        "releases": len(releases),
        "repeated": len(grasps) > 1 or len(releases) > 1,
        "final": timeline[-1]["after"],
        "recognized": any(
            r["before"] == "delivered" and r["state"] == "complete" and r["updated"]
            for r in timeline
        ),
        "premature": any(r["before"] != "delivered" and r["state"] == "complete" for r in timeline),
    }
