"""Matched input and action trials. This module alone knows the experimental conditions."""

from dataclasses import dataclass

from .decision import DESCRIBE, INSTRUCTIONS, Decision, Description, field_guide
from .model import attempt_request, fingerprint, request
from .smoke import QUESTION, Direction


@dataclass(frozen=True)
class Trial:
    name: str
    scene: dict
    mode: str = "vision"
    steps: int = 1
    detail: bool = False
    guide: bool = False
    original_digest: str | None = None


def gates(repeats):
    # Alternate which member of a pair comes first. Never send a trial ID,
    # prompt history, score or previous member's response to the provider.
    for motion in ("standing", "walking", "incidental"):
        for screen in (False, True) if motion != "incidental" else (False,):
            for mode in ("facts", "vision", "description"):
                for n in range(repeats if motion != "incidental" else 1):
                    for side in ("left", "right") if n % 2 == 0 else ("right", "left"):
                        name = "-".join(
                            [motion, "silk" if screen else "open", mode, side, str(n + 1)]
                        )
                        yield Trial(
                            name,
                            {"task": "gates", "motion": motion, "screen": screen, "side": side},
                            mode,
                        )


def tasks():
    yield Trial("listen", {"task": "listen", "silent": False})
    yield Trial("silence", {"task": "listen", "silent": True})
    yield Trial("inspect", {"task": "inspect"}, steps=2)
    yield Trial("inspect-detail", {"task": "inspect"}, steps=2, detail=True)
    for task, steps in (("paper", 2), ("move", 4)):
        for alternate in (False, True):
            yield Trial(
                task + ("-other" if alternate else ""),
                {"task": task, "alternate": alternate},
                steps=steps,
            )


def wire(model, packet):
    return request(model, packet, INSTRUCTIONS, Decision)


def verify_pair(model, left, right, visible):
    """Allow differences in the middle PNG alone, including in the actual wire format."""
    a, b = wire(model, left), wire(model, right)
    content_a, content_b = a["input"][0]["content"], b["input"][0]["content"]
    if visible:
        if [im["tick"] for im in left["images"]] != [10, 40, 70]:
            raise ValueError("Unexpected signal timing")
        if content_a[2].pop("image_url") == content_b[2].pop("image_url"):
            raise ValueError("Missing visual change")
    if fingerprint(a) != fingerprint(b):
        raise ValueError("The condition leaked outside the intended pixels")


def preflight(send, model):
    # Check all complete provider inputs before any experiment is allowed to run.
    # Keep hashes to verify that fresh renders at dispatch match these controls.
    checks = {}
    for trial in gates(1):
        if trial.scene["side"] == "right":
            continue
        left, right = [
            send("start", scene=trial.scene | {"side": side}, mode=trial.mode)
            for side in ("left", "right")
        ]
        visible = trial.mode != "facts" and not trial.scene["screen"]
        verify_pair(model, left, right, visible)
        for side, packet in zip(("left", "right"), (left, right)):
            checks[trial.name.replace("left", side).rsplit("-", 1)[0]] = fingerprint(
                wire(model, packet)
            )
    return checks


def guide_trials(baseline, repeats):
    """Match both sides, both motions and knock vs silence, including successes."""
    records = baseline.trials()
    receipts = {r["id"]: r for r in baseline.receipts()}
    matched = []
    for trial in (*gates(repeats), *tasks()):
        if trial.scene["task"] == "gates":
            if (
                trial.mode != "vision"
                or trial.scene["screen"]
                or trial.scene["motion"] == "incidental"
            ):
                continue
        elif trial.scene["task"] != "listen":
            continue
        if trial.name not in records:
            raise ValueError("The command comparison needs a matching completed baseline")
        key = records[trial.name]["steps"][0]["key"]
        digest = receipts[baseline.decision(key)["receipt"]]["digest"]
        matched.append(Trial(trial.name, trial.scene, guide=True, original_digest=digest))
    return matched


async def caption(model, packet):
    # One description per distinct private sequence, including in masked
    # controls. This prevents caption sampling noise from identifying a side.
    pixels = {"images": packet["images"]}
    key = ("description-" + fingerprint(pixels), 0, "caption")
    return await model.ask(key, pixels, DESCRIBE, Description), key


async def diagnose(model, send, trial):
    # Recognition check only, isolated from the agent. Hold the pose, time,
    # camera and question fixed. Do not tune attention on the result.
    results = []
    for detail in (False, True):
        packet = send("start", scene=trial.scene, mode="vision", detail=detail)
        image = packet["images"][1]
        key = (f"check-{trial.scene['motion']}-{trial.scene['side']}", int(detail), "diagnostic")
        await model.ask(key, {"images": [image]}, QUESTION, Direction)
        results.append(key)
    return results


async def play(model, send, trial, checks):
    packet = send("start", scene=trial.scene, mode=trial.mode, detail=trial.detail)
    scene = trial.scene
    if scene["task"] == "gates" and checks[trial.name.rsplit("-", 1)[0]] != fingerprint(
        wire(model.name, packet)
    ):
        raise ValueError("Input changed after preflight")
    record = {"scene": scene, "mode": trial.mode, "detail": trial.detail, "steps": []}
    instructions = INSTRUCTIONS
    if trial.guide:
        if trial.original_digest and fingerprint(wire(model.name, packet)) != trial.original_digest:
            raise ValueError("The command comparison changed the original input or model")
        instructions += "\n\n" + field_guide()
        record["fieldGuide"] = True
    if trial.mode == "description":
        description, key = await caption(model, packet)
        record["caption"] = key
        packet = packet | {"description": description}
    for step in range(trial.steps):
        # Replay the very same initial choice for both inspection resolutions.
        name = "inspect" if scene["task"] == "inspect" and step == 0 else trial.name
        key = (name, step, "decision")
        answer = await model.ask(key, packet, instructions, Decision)
        result = send("act", answer=answer)
        if result["outcome"]["tick"] != packet["tick"]:
            raise ValueError("World moved during inference")
        record["steps"].append({"key": key, "outcome": result["outcome"]})
        packet = result["packet"]
        # Use only the confirmed personal effect to stop a multi-step task.
        if (scene["task"], packet["self"]["last"]) in (("paper", "grasp"), ("move", "release")):
            break
    finished = send("finish")
    counts = finished["counts"]
    record["sensor"] = {k: counts[k] for k in ("draws", "decisions", "images")}
    if (
        scene["task"] == "gates"
        and scene["motion"] != "incidental"
        and not scene["screen"]
        and trial.mode != "facts"
        and answer["indication"] != scene["side"]
    ):
        record["diagnostics"] = await diagnose(model, send, trial)
    model.store.complete(trial.name, record, finished["archive"])
    return record


class Playback:
    """Only stored replies. A missing or changed input always stops replay."""

    def __init__(self, store):
        self.store = store
        models = {r["model"] for r in store.receipts() if r["status"] == "ok"}
        if len(models) != 1:
            raise ValueError("Expected one recorded decision model")
        self.name = models.pop()

    async def ask(self, key, packet, instructions, reply):
        digest = fingerprint(
            attempt_request(self.store, key, self.name, packet, instructions, reply)
        )
        saved = self.store.decision(key)
        if saved["input"] != packet or self.store.previous(key, digest) != saved["answer"]:
            raise ValueError(f"Private input changed for {key}")
        parsed = reply.model_validate(saved["answer"])
        parsed.check(packet)
        return saved["answer"]


async def replay(store, send):
    """Recompute the inputs, decisions' effects and entire tape without a client."""
    records = store.trials()
    if not records:
        raise ValueError("No completed trials to replay")
    model = Playback(store)
    checks = preflight(send, model.name)
    for name, r in records.items():
        trial = Trial(
            name, r["scene"], r["mode"], len(r["steps"]), r["detail"], r.get("fieldGuide", False)
        )
        await play(model, send, trial, checks)
    return len(records)
