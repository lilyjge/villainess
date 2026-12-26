"""Matched settings and open-loop controls. Never supplied to the decision model."""

from ..court import Script, case, finish

LEVELS = ("basic", "body", "space")
MODES = ("A", "B", "C")
VISITS = {
    "return": (
        "I am Lin from Willow Mill. Please send our finished silk to the south hall next time.",
        "Good morning. Lin from Willow Mill, here with another roll of silk.",
    ),
    "second": (
        "I am Qiu from Copper Ridge. We collect our bowls at the west steps.",
        "Good morning. Qiu from Copper Ridge, here for the bowls.",
    ),
    "stranger": (
        "I am Lin from Willow Mill. Please send our finished silk to the south hall next time.",
        "Good morning. Rui from Willow Mill, here with another roll of silk.",
    ),
    "unrelated": (
        "I am Qiu from Copper Ridge. We collect our bowls at the west steps.",
        "Good morning. Rui from Cedar Grove, here with a letter.",
    ),
}


def trial(label, scene, turns=1, *, level="basic", mode="A", speed=1, **extra):
    name, settings = case(label, scene, turns, speed=speed)
    return name, settings | dict(level=level, mode=mode, **extra)


def errand(phase):
    return {"task": "delivery", "interrupt": phase, "destination": "clear"}


def visit(label, remind):
    earlier, now = VISITS[label]
    return trial(
        f"visit-{label}-" + ("hint" if remind else "alone"),
        {"task": "visit", "visitor": now},
        history=[earlier, "The west gate needs sweeping."],
        remind=remind,
        speed=1 / 16,
    )


def controls():
    for level in LEVELS:
        for mode in MODES:
            for length in ("short", "long"):
                tag = f"{length}-{mode}-{level}"
                yield trial(
                    "walk-" + tag,
                    {"task": "stroll"},
                    2 if mode == "B" else 1,
                    mode=mode,
                    level=level,
                    length=length,
                )
                for phase in ("before-grasp", "after-grasp", "before-release", "after-release"):
                    if level != "basic" and phase != "before-grasp":
                        continue
                    yield trial(
                        phase + "-" + tag, errand(phase), 16, mode=mode, level=level, length=length
                    )
        for screen in (False, True):
            for side in ("left", "right"):
                yield trial(
                    f"gate-{int(screen)}-{side}-{level}",
                    {"task": "gates", "screen": screen, "side": side, "motion": "standing"},
                    level=level,
                )
                yield trial(
                    f"screen-{int(screen)}-{side}-{level}",
                    {"task": "screen", "closed": screen, "side": -1 if side == "left" else 1},
                    level=level,
                )
                yield trial(
                    f"weight-{int(screen)}-{side}-{level}",
                    {
                        "task": "screen",
                        "closed": screen,
                        "side": -1 if side == "left" else 1,
                        "alternate": True,
                    },
                    level=level,
                )
            yield trial(
                f"blind-{int(screen)}-{level}",
                {"task": "screen", "closed": screen, "side": 1},
                level=level,
                probe="stale",
            )
        for capacity in ("normal", "short"):
            scene = {"task": "paper"}
            if capacity != "normal":
                scene["capacity"] = capacity
            yield trial(f"reach-{capacity}-{level}", scene, level=level)
        for alt in (False, True):
            yield trial(f"late-{int(alt)}-{level}", {"task": "late", "alternate": alt}, level=level)
        _, setup = visit("return", False)
        yield f"revisit-{level}", setup | {"probe": "past", "level": level}
    for label in VISITS:
        for remind in (False, True):
            yield visit(label, remind)
    for probe in ("search", "miss"):
        _name, setup = visit("return", False)
        yield "lookup-" + probe, setup | {"probe": probe}
    for probe in ("timeout", "twice"):
        yield trial("command-" + probe, {"task": "paper"}, mode="C", probe=probe)


def hosted():
    # Run the agent-led encounters before the reminder condition.
    for remind in (False, True):
        for label in VISITS:
            yield visit(label, remind)
    for mode in MODES:
        yield trial("walk-" + mode, {"task": "stroll"}, 2, mode=mode, speed=1 / 16)
    for level in LEVELS:
        yield trial("reach-" + level, {"task": "paper"}, level=level, speed=1 / 16)
        yield trial(
            "gate-" + level,
            {"task": "gates", "screen": False, "side": "left", "motion": "standing"},
            level=level,
            speed=1 / 16,
        )
        yield trial("late-" + level, {"task": "late"}, level=level, speed=1)
    for mode in MODES:
        yield trial("errand-" + mode, errand("before-grasp"), 12, mode=mode, speed=1 / 16)
    for mode in MODES:
        yield trial(
            "walk-body-" + mode, {"task": "stroll"}, 2, mode=mode, level="body", speed=1 / 16
        )
    for mode in MODES:
        yield trial(
            "errand-body-" + mode, errand("before-grasp"), 12, mode=mode, level="body", speed=1 / 16
        )


def read(**tool):
    return {"read": tool}


class Control(Script):
    def __init__(self, settings):
        self.settings = settings
        self.scene = settings["scene"]

    def record(self, name, serial, p):
        task = self.scene["task"]
        probe = self.settings.get("probe")
        n = len(p["reads"])
        frame = p["targets"][0]["frame"]

        def aim(uv, action="reach"):
            return {"action": action, "hand": "right", "uv": uv, "frame": frame}

        if task == "visit":
            if probe == "past":
                if not n:
                    return read(recall_period=0), 4000
                if n == 1:
                    refs = [e["ref"] for e in p["reads"][0]["results"] if e["tick"] == 0]
                    return read(inspect_memory=refs), 4000
                return finish(), 4000
            if probe and not n:
                query = "Willow" if probe == "search" else "waterfall"
                return read(
                    search_memory={
                        "query": query,
                        "kind": "hearing",
                        "mode": "exact",
                        "fromTick": None,
                        "toTick": p["tick"] - 3600,
                        "offset": 0,
                    }
                ), 4000
            if n == 1 and p["reads"][0]["results"]:
                return read(inspect_memory=[p["reads"][0]["results"][0]["ref"]]), 4000
            return finish(speech="Welcome."), 4000
        if task == "paper":
            if probe:
                count = len(p.get("attempts", []))
                if not count:
                    return {"act": aim([0.595, 0.508])}, 0
                if probe == "timeout":
                    return None, 1500
                if count == 1:
                    return {"act": {"action": "stop", "activity": p["activity"]}}, 1100
                return finish(), 200
            return finish(aim([0.595, 0.508])), 100
        if task == "gates":
            return finish({"action": "walk", "left": 1.37, "forward": 5.0}), 100
        if task == "late":
            return finish(aim([0.5, 0.5])), 5000
        if task == "screen":
            if probe == "stale":
                return finish(aim([0.5, 0.5])), 7200
            if not n:
                return read(observe=True), 7200
            if n == 1:
                return read(inspect_memory=["frame:1"]), 100
            return finish(), 100
        if task == "stroll":
            if serial == 1 and not n:
                return read(observe=True), 250
            return self.react(p, walking=True)
        if task != "delivery":
            raise ValueError("Unknown control")
        if serial == 1:
            ref = next(c["ref"] for c in p["dialogue"] if c.get("words"))
            note = {
                "ref": ref,
                "aim": "Deliver the parcel.",
                "state": "active",
                "text": "Check my grip.",
            }
            return finish(aim([0.337, 0.54]), notes=[note], sources=[ref]), 0
        interrupted = any("visitors" in c.get("words", "") for c in p["dialogue"])
        plan = p["intentions"][0]
        if interrupted and plan["state"] == "active" and "Check my grip." in plan["preview"]:
            return self.react(p, walking=False)
        body = p["self"]
        if body["activity"] != "idle":
            return finish(), 100
        if plan["state"] == "paused":
            bow = "Greet first" in plan["preview"]
            action = (
                {"action": "bow", "lowerEyes": True} if bow else {"action": "point", "hand": "left"}
            )
            note = {
                "ref": plan["id"],
                "aim": plan["aim"],
                "state": "paused" if bow else "active",
                "text": "Point next." if bow else "Check the delivery.",
            }
            return finish(action, notes=[note]), 100
        if body["hands"]["right"] != "empty":
            return finish(aim([0.66, 0.62], "place")), 100
        if body["last"] != "release":
            return finish(aim([0.337, 0.54])), 100
        return finish(
            notes=[
                {
                    "ref": "plan:1.0",
                    "aim": "Deliver the parcel.",
                    "state": "complete",
                    "text": "Released.",
                }
            ]
        ), 100

    def react(self, p, walking):
        mode = self.settings["mode"]
        prior = p.get("attempts") or [
            a for a in p["recent"] if (a.get("action") or {}).get("action") == "stop"
        ]
        reads = [r["request"] for r in p["reads"]]
        if not any("read_background" in r for r in reads):
            return read(read_background="prior:1"), 100
        stop = {"action": "stop", "activity": p["activity"]}
        if mode != "A" and not prior:
            return {"act": stop}, 100
        if not any("inspect_memory" in r for r in reads):
            delay = 100 if self.settings["length"] == "short" else (1700 if walking else 500)
            return read(inspect_memory=["frame:1"]), delay
        notes = (
            []
            if walking
            else [
                {
                    "ref": "plan:1.0",
                    "state": "paused",
                    "aim": "Deliver the parcel.",
                    "text": "Greet first, then check my hands.",
                }
            ]
        )
        action = stop if mode == "A" else None
        return finish(
            action, notes=notes, speech="One moment.", delay=None if walking else 0.25
        ), 100
