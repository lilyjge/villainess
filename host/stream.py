"""Matched visual trials on a moving clock. Only private packets enter a decision."""

from dataclasses import asdict, dataclass

from . import delivery
from .attention import Mind, ticks
from .model import fingerprint
from .trials import gates, tasks


@dataclass(frozen=True)
class Case:
    name: str
    scene: dict
    choices: int
    speed: float = 1
    detail: bool = False
    policy: str = "local"
    images: int = 24
    horizon: int = 0
    extra: int = 1

    def start(self, send):
        return send(
            "start",
            scene=self.scene,
            schedule={
                "images": self.images,
                "policy": self.policy,
                "watchStart": self.scene["task"] == "delivery",
                "horizon": self.horizon,
            },
            detail=self.detail,
        )

    def key(self, packet, step):
        # Match the first decision across speeds, including both resolutions
        # of the same inspection. Keep the two screened gate trials independent.
        task = self.scene["task"]
        name = self.name
        if task == "delivery" and packet["self"]["activity"] in ("reach", "place"):
            # Run inference during each intervention, even for identical starts.
            return (name, step, "decision")
        if task in ("delivery", "watch"):
            name = task + "-" + fingerprint(packet)[:20]
        elif step == 0 and task != "late":
            name = "inspect" if task == "inspect" else name.split("-", 1)[1]
        return (name, step, "decision")


def original():
    return [t for t in gates(1) if t.mode == "vision"] + list(tasks())


def cases():
    for trial in original():
        speeds = (("slow", 1 / 16), ("normal", 1))
        for label, speed in reversed(speeds) if trial.scene.get("side") == "left" else speeds:
            yield Case(label + "-" + trial.name, trial.scene, trial.steps, speed, trial.detail)
    for alternate in (False, True):
        name = "late-weight" if alternate else "late-paper"
        yield Case(name, {"task": "late", "alternate": alternate}, 2)
    for trial in delivery.trials(1):
        yield Case(trial.name, trial.scene, trial.steps, extra=4)
    for activity in ("quiet", "busy", "conversation"):
        for policy in ("periodic", "local"):
            yield Case(
                f"{activity}-{policy}",
                {"task": "watch", "activity": activity, "side": "left"},
                4,
                speed=0.25,
                policy=policy,
                images=4,
                horizon=720,
            )


async def play(case, send, clock, openings=None):
    """Count a rejected stale reply as a cost, never an action or a memory."""
    dispatch = case.start(send)
    actor = Mind()
    steps = []
    fresh = 0
    attachments = 0
    while dispatch:
        packet = actor.input(dispatch["packet"])
        if not steps and openings is not None and fingerprint(packet) != openings[case.name]:
            raise ValueError("Opening changed since rehearsal")
        attachments += len(packet["images"])
        key = case.key(packet, len(steps))
        answer, ms = await clock.choose(key, dispatch, packet, case.speed)
        last = len(steps) + 1 == case.choices + case.extra
        if not last and fresh + 1 == case.choices:
            last = "if-current"
        result = send("respond", serial=dispatch["serial"], answer=answer, last=last)
        outcome = result["outcome"]
        if outcome["tick"] != packet["tick"] or outcome["resolved"] != packet["tick"] + ticks(
            ms, case.speed
        ):
            raise ValueError("Unexpected decision time")
        if outcome["stale"]:
            if outcome["accepted"] or outcome["command"]:
                raise ValueError("Stale reply was applied")
        else:
            actor.remember(packet, answer)
            fresh += 1
        steps.append({"key": key, "latencyMs": ms, "outcome": outcome})
        dispatch = result["dispatch"]
    finished = send("finish")
    counts = finished["counts"]
    usage = counts["reasoning"]
    if usage["requests"] != len(steps) or usage["attachments"] != attachments:
        raise ValueError("Scheduler and host counts differ")
    if case.scene["task"] == "watch" and attachments != case.images:
        raise ValueError("Unequal image budgets")
    summary = {"continuous": asdict(case), "steps": steps, "sensor": counts}
    clock.record(case.name, summary, finished)
    return summary
