"""Offline measures. Compare a report to the state BEFORE its attempted action."""

from collections import defaultdict
from math import hypot, prod


def placement(initial, current, destination):
    at = current["location"].get("at")
    if at is None:
        return {"held": True}
    origin = initial["location"]["at"]
    target = destination["location"]["at"]
    dx, dz = at["x"] - origin["x"], at["z"] - origin["z"]
    axes = (("x", "width"), ("z", "depth"))
    overlap = prod(max(0, 1 - abs(at[a] - origin[a]) / initial[size]) for a, size in axes)
    return {
        "held": False,
        "dxMm": round(1000 * dx),
        "dzMm": round(1000 * dz),
        "displacementMm": round(1000 * hypot(dx, dz)),
        "overlapPercent": round(100 * overlap, 1),
        "clear": overlap == 0,
        "atDestination": all(abs(at[a] - target[a]) <= destination[size] / 2 for a, size in axes),
        "errorMm": round(1000 * hypot(at["x"] - target["x"], at["z"] - target["z"])),
    }


def evaluate(trial, tape):
    states = {m["state"]["tick"]: m["state"]["items"] for m in tape["moments"]}
    initial = states[trial["steps"][0]["input"]["tick"]]
    swap = trial["scene"]["task"] == "swap"

    def measure(tick):
        places = [
            placement(item, current, initial[-1 - i] if swap else item)
            for i, (item, current) in enumerate(zip(initial, states[tick], strict=True))
        ]
        complete = all(p.get("atDestination" if swap else "clear", False) for p in places)
        return {"complete": complete, "places": places}

    timeline = []
    for step in trial["steps"]:
        before = measure(step["input"]["tick"])
        after = measure(step["outcome"]["end"])
        reported = step["answer"]["progress"]
        timeline.append(
            {
                "progress": reported,
                "before": before["complete"],
                "recognized": before["complete"] and reported == "complete",
                "premature": not before["complete"] and reported == "complete",
                "after": after,
            }
        )
    return {
        "timeline": timeline,
        "final": timeline[-1]["after"],
        "recognized": any(t["recognized"] for t in timeline),
        "premature": any(t["premature"] for t in timeline),
        "undone": any(t["before"] and not t["after"]["complete"] for t in timeline),
        "releases": sum(
            "at" in e["to"] for step in trial["steps"] for e in step["outcome"]["transfers"]
        ),
    }


def verify_groups(trials):
    """Check matches again at export, including shared moves and the first divergent input."""

    def current(packet):
        return packet | {"history": [], "images": packet["images"][-1:]}

    by_group = defaultdict(list)
    for trial in trials:
        by_group[trial["group"]].append(trial)
    for group in by_group.values():
        first = group[0]
        policies = {}
        for trial in group:
            steps = trial["steps"]
            if (
                trial["scene"] != first["scene"]
                or len(steps) != len(first["steps"])
                or steps[0] != first["steps"][0]
                or not trial["fieldGuide"]
            ):
                raise ValueError("Unmatched opening, instructions or budget")
            policies[trial["context"]] = steps
            for step in steps:
                packet = step["input"]
                if [t["frame"] for t in packet["targets"]] != [packet["images"][-1]["frame"]]:
                    raise ValueError("A memory became actionable")
            # All branches see exactly the same immediate consequences of
            # the opening choice. History and remembered images may differ.
            if current(steps[1]["input"]) != current(first["steps"][1]["input"]):
                raise ValueError("Second observation changed outside memory")
        if "working" in policies:
            working = policies["working"]
            if "persistent" in policies and working[:3] != policies["persistent"][:3]:
                raise ValueError("Unmatched history prefix")
            if (
                "views" in policies
                and working[1]["input"] | {"history": []} != policies["views"][1]["input"]
            ):
                raise ValueError("Unmatched image control")
