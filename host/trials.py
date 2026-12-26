"""Matched input and action trials. This module alone knows the experimental conditions."""

from dataclasses import dataclass

from . import memory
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
    guide: bool = True
    original_digest: str | None = None
    context: str | None = None
    group: str | None = None


def continuity(repeats):
    """Alternate order within matched sets. All branches replay the same first choice."""
    for task, steps, count, policies in (
        ("move", 5, 2 * repeats, ("current", "working")),
        ("swap", 8, repeats, ("current", "working", "persistent")),
        # Follow up the matched pairs with identical view retention but no written record.
        ("move", 5, 2 * repeats, ("views",)),
    ):
        for take in range(1, count + 1):
            group = f"{task}-{take}"
            for policy in policies if take % 2 else reversed(policies):
                yield Trial(
                    f"{group}-{policy}", {"task": task}, steps=steps, context=policy, group=group
                )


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
                            guide=False,
                        )


def tasks():
    yield Trial("listen", {"task": "listen", "silent": False}, guide=False)
    yield Trial("silence", {"task": "listen", "silent": True}, guide=False)
    yield Trial("inspect", {"task": "inspect"}, steps=2, guide=False)
    yield Trial("inspect-detail", {"task": "inspect"}, steps=2, detail=True, guide=False)
    for task, steps in (("paper", 2), ("move", 4)):
        for alternate in (False, True):
            yield Trial(
                task + ("-other" if alternate else ""),
                {"task": task, "alternate": alternate},
                steps=steps,
                guide=False,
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
    context = memory.Context(trial.context) if trial.context else None
    instructions = INSTRUCTIONS
    reply = Decision
    if context:
        if not trial.guide or not trial.group:
            raise ValueError("Expected a matched group with action field order")
        instructions = memory.instructions()
        reply = memory.Reflection
        record.update(fieldGuide=True, context=trial.context, group=trial.group)
    elif trial.guide:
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
        if context:
            packet = context.input(packet)
            # Working and full history are identical through the third input.
            # Store.previous enforces byte-identical requests before sharing.
            if step == 0:
                name = trial.group
            elif trial.context == "persistent" and step < 3:
                name = f"{trial.group}-working"
        key = (name, step, "decision")
        answer = await model.ask(key, packet, instructions, reply)
        result = send("act", answer=answer)
        if result["outcome"]["tick"] != packet["tick"]:
            raise ValueError("World moved during inference")
        record["steps"].append({"key": key, "outcome": result["outcome"]})
        if context:
            context.remember(packet, answer, result["packet"])
        packet = result["packet"]
        # Only the legacy baseline stops on contact. Keep sampling after a
        # release to observe recognition, reconsideration or repeated work.
        if not context and (scene["task"], packet["self"]["last"]) in (
            ("paper", "grasp"),
            ("move", "release"),
        ):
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

    def __init__(self, store, *, local_only=False):
        self.store = store
        receipts = store.receipts()
        if local_only:
            if receipts:
                raise ValueError("Unexpected service receipts in a local-only replay")
            self.name = "recorded"
            return
        models = {r["model"] for r in receipts if r["status"] == "ok"}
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
    if any("continuous" in record for record in records.values()):
        raise ValueError("Use npm run continuous -- --replay with this moving-clock study.")
    model = Playback(store)
    checks = preflight(send, model.name)
    for name, r in records.items():
        trial = Trial(
            name,
            r["scene"],
            r["mode"],
            len(r["steps"]),
            r["detail"],
            r.get("fieldGuide", False),
            context=r.get("context"),
            group=r.get("group"),
        )
        if trial.scene["task"] == "delivery":
            from . import delivery

            await delivery.play(model, send, trial)
        else:
            await play(model, send, trial, checks)
    return len(records)


def memory_controls(send, model):
    """Change an earlier view alone, then mask the same change. Compare whole requests."""
    decision = memory.Reflection(
        observation="A partition.",
        guess=None,
        indication="none",
        progress="unfinished",
        intention="Look up.",
        evidence=["frame:1"],
        speech=None,
        action={"action": "look", "yaw": 0, "pitch": -30},
    )
    for covered in (False, True):
        pairs = []
        for alternate in (False, True):
            scene = {"task": "inspect", "covered": covered, "alternate": alternate}
            first = send("start", scene=scene, mode="vision")
            answer = decision.model_dump(mode="json")
            after = send("act", answer=answer)["packet"]
            send("finish")
            inputs = {}
            for policy in ("current", "working", "persistent", "views"):
                context = memory.Context(policy)
                packet = context.input(first)
                decision.check(packet)
                context.remember(packet, answer, after)
                inputs[policy] = request(
                    model, context.input(after), memory.instructions(), memory.Reflection
                )
            pairs.append(inputs)
        left, right = pairs
        for policy in left:
            if not covered and policy != "current":
                a, b = [p[policy]["input"][0]["content"][1].pop("image_url") for p in pairs]
                if a == b:
                    raise ValueError("Missing remembered visual change")
            if fingerprint(left[policy]) != fingerprint(right[policy]):
                raise ValueError("Private history leaked the condition")
    print("Verified recalled, absent and occluded cues offline.", flush=True)
