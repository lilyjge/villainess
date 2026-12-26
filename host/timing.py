"""Post-hoc clocks and physical checks. Nothing here is sent back to the actor."""

import json
from math import hypot

from . import delivery
from .attention import ticks
from .continuity import placement


def guide_signals(events, actor):
    return [
        e
        for e in events
        if e["actor"] != actor
        and (e["kind"] == "voice" or (e["kind"] == "start" and e["command"]["action"] == "point"))
    ]


def opportunities(signals, turns):
    """Measure when each recorded point or utterance first entered a decision.

    A frame during a point establishes timing only. Count a cited direction
    separately and leave the actual images available for inspection.
    """
    result = []
    for event in signals:
        tick = event["tick"]
        voice = event["kind"] == "voice"
        end = tick if voice else tick + event["command"]["ticks"] - 1
        matches = []
        for i, turn in enumerate(turns):
            if voice:
                found = tick in turn["words"]
            else:
                found = any(tick <= t < end for t in turn["views"])
            if found:
                matches.append(i)
        first = matches[0] if matches else None
        valid = next((i for i in matches if not turns[i]["stale"]), None)
        result.append(
            {
                "kind": "speech" if voice else "point",
                "tick": tick,
                "end": end,
                "step": first,
                "dispatchTicks": turns[first]["tick"] - tick if first is not None else None,
                "responseTicks": turns[valid]["resolved"] - tick if valid is not None else None,
            }
        )
    # A request with no new cue is a cost proxy. Some of these checks are
    # intentional. Expose the subset without body progress or a stale reply.
    marked = {r["step"] for r in result}
    unmarked = [i for i in range(1, len(turns)) if i not in marked]
    return {
        "signals": result,
        "missed": sum(r["step"] is None for r in result),
        "unmarked": len(unmarked),
        "idleChecks": sum(
            not turns[i - 1]["stale"] and "progress" not in turns[i]["triggers"] for i in unmarked
        ),
    }


def audit(trial, tape):
    case = trial["continuous"]
    scene = case["scene"]
    steps = trial["steps"]
    task = scene["task"]
    states = [m["state"] for m in tape["moments"]]
    actor = states[0]["people"][0]["id"]
    events = tape["effects"]
    own = [e for e in events if e["actor"] == actor]
    transfers = [e for e in own if e["kind"] == "transfer"]
    captured = [
        e for s in steps for e in s["outcome"]["during"]["transfers"] + s["outcome"]["transfers"]
    ]
    if transfers != captured:
        raise ValueError("Transfer history differs across decision boundaries")
    for i, step in enumerate(steps):
        p, o = step["input"], step["outcome"]
        if p["tick"] != o["tick"] or o["resolved"] - o["tick"] != ticks(
            step["latencyMs"], case["speed"]
        ):
            raise ValueError("Inconsistent measured clock")
        if o["resolved"] >= o["end"] or (i and steps[i - 1]["outcome"]["end"] != o["tick"]):
            raise ValueError("Decision intervals overlap or skip time")
        if i and [t["frame"] for t in p["targets"]] != [p["images"][-1]["frame"]]:
            raise ValueError("An intervening view became actionable")
        if o["stale"] and (o["accepted"] or o["command"]):
            raise ValueError("A stale decision issued a command")
        if o["stale"] and i + 1 < len(steps):
            after = steps[i + 1]["input"]
            if after["plans"] != p["plans"] or after["previous"] != p["previous"]:
                raise ValueError("Stale decision changed the actor's notes")
        if o["command"] == "reach":
            # Follow a reach across request boundaries. An intervening
            # transfer belongs to the original movement, even if the next
            # decision is discarded as stale.
            event = next(
                (
                    e
                    for e in own
                    if e["tick"] > o["resolved"]
                    and e["kind"] in ("fail", "cancel", "pause", "transfer", "finish")
                ),
                None,
            )
            if event:
                step["reach"] = {"tick": event["tick"], "result": event.get("why", event["kind"])}
            if task == "late" and i == 0 and o["aim"]:
                item = states[0]["items"][0]
                center = item["location"]["at"]
                point = o["aim"]["point"]
                step["originalErrorMm"] = 1000 * hypot(
                    point["x"] - center["x"],
                    point["y"] - center["y"] - item["height"],
                    point["z"] - center["z"],
                )
    trial.update(scene=scene, mode="vision", detail=case["detail"], fieldGuide=True)
    trial["timing"] = {
        "end": steps[-1]["outcome"]["end"],
        "pendingTicks": sum(s["outcome"]["resolved"] - s["outcome"]["tick"] for s in steps),
        "resumes": sum(e["kind"] == "resume" for e in own),
        "transfers": len(transfers),
        "lateUtterances": len(
            {
                (c["tick"], c["words"])
                for s in steps
                for c in s["input"]["sensations"]
                if c.get("words") and s["input"]["tick"] - c["tick"] > 180
            }
        ),
        "pauses": sum(e["kind"] == "pause" for e in own),
        "continued": sum(
            s["answer"]["action"]["action"] == "continue" and s["outcome"]["accepted"]
            for s in steps
        ),
    }
    if task == "watch":
        signals = guide_signals(events, actor)
        turns = [
            {
                "tick": s["input"]["tick"],
                "resolved": s["outcome"]["resolved"],
                "stale": s["outcome"]["stale"],
                "triggers": s["input"]["triggers"],
                "words": [c["tick"] for c in s["input"]["sensations"] if c.get("words")],
                "views": [im["tick"] for im in s["input"]["images"]],
            }
            for s in steps
        ]
        trial["watch"] = opportunities(signals, turns)
        for signal in trial["watch"]["signals"]:
            if signal["kind"] != "point" or signal["step"] is None:
                continue
            step = steps[signal["step"]]
            signal["citedDirection"] = step["answer"]["indication"] == scene["side"] and any(
                signal["tick"] <= im["tick"] < signal["end"]
                and f"frame:{im['frame']}" in step["answer"]["evidence"]
                for im in step["input"]["images"]
            )
    elif task == "delivery":
        trial["group"] = "delivery-1"
        check = trial["delivery"] = delivery.evaluate(trial, tape)
        when = check["interruption"]
        check["pending"] = when is not None and any(
            s["outcome"]["tick"] < when <= s["outcome"]["resolved"]
            and s["outcome"]["during"]["paused"]
            for s in steps
        )
        check["heardAfter"] = next(
            (
                s["input"]["tick"] - when
                for s in steps
                if any(c.get("words") and c["tick"] == when for c in s["input"]["sensations"])
            ),
            None,
        )
    elif task == "gates":
        gate = next(p for p in states[0]["panels"] if p.get("open"))
        crossing = next((e for e in own if e["kind"] == "move" and e["to"]["z"] < gate["z"]), None)
        trial["timing"]["crossed"] = (
            ("left" if crossing["to"]["x"] < 0 else "right") if crossing else None
        )
    elif task in ("move", "paper", "late"):
        initial = states[0]["items"][0]
        final = states[-1]["items"][0]
        trial["item"] = placement(initial, final, initial) | {
            "grasps": sum(e["to"].get("owner") == actor for e in transfers),
            "releases": sum(e["from"].get("owner") == actor for e in transfers),
            "misses": sum(e["kind"] == "fail" and e["why"] == "miss" for e in own),
            "movedDuringFirst": any(
                e["kind"] == "transfer"
                and e["actor"] != actor
                and e["tick"] <= steps[0]["outcome"]["resolved"]
                for e in events
            ),
        }


def summary(store, trials, receipts):
    source = store.directory / "visibility.json"
    visibility = {}
    if source.is_file():
        visibility = {
            (row["name"], f["src"], f["tick"]): f["changed"]
            for row in json.loads(source.read_text(encoding="utf-8"))
            for f in row["frames"]
        }
    timing = {r["receipt"]: dict(r) for r in store.db.execute("SELECT * FROM latency")}
    rendering = dict(store.db.execute("SELECT trial,ms FROM rendering"))
    seen, pairs = set(), {}
    for trial in trials:
        case = trial["continuous"]
        opening = trial["steps"][0]["receipt"]
        name = case["name"]
        task = trial["scene"]["task"]
        if name.startswith(("normal-", "slow-")):
            key = name.split("-", 1)[1]
        elif task in ("watch", "delivery"):
            key = task
        else:
            key = name
        if pairs.setdefault(key, opening) != opening:
            raise ValueError("Different opening decisions within a matched set")
        trial["timing"]["renderMs"] = rendering[name]
        for cue in trial.get("watch", {}).get("signals", []):
            if cue["kind"] == "point" and cue["step"] is not None:
                changes = [
                    visibility.get((name, im["src"], im["tick"]))
                    for im in trial["steps"][cue["step"]]["input"]["images"]
                    if cue["tick"] <= im["tick"] < cue["end"]
                ]
                if changes and None not in changes:
                    cue["changedPixels"] = max(changes)
        for step in trial["steps"]:
            n = step["receipt"]
            measured = timing[n]
            if measured["ms"] != step["latencyMs"] or measured["during"] > ticks(
                measured["ms"], measured["speed"]
            ):
                raise ValueError("Unexpected inference duration")
            step["shared"] = n in seen
            step["clock"] = measured
            seen.add(n)
        if "delivery" in trial:
            when = trial["delivery"]["interruption"]
            trial["delivery"]["liveInterruption"] = when is not None and any(
                not step["shared"]
                and receipts[step["receipt"]]["model"] != "recorded"
                and step["input"]["tick"] < when <= step["input"]["tick"] + step["clock"]["during"]
                for step in trial["steps"]
            )
        trial["timing"]["tokens"] = sum(
            (receipts[s["receipt"]]["usage"] or {}).get("total_tokens", 0) for s in trial["steps"]
        )
    comparison = []
    phases = store.directory / "phases.json"
    check = store.directory / "rehearsal.json"
    if check.is_file():
        for r in json.loads(check.read_text(encoding="utf-8")):
            if r["name"].endswith(("-local", "-periodic")) and "signals" in r:
                comparison.append(
                    {"name": r["name"], **opportunities(r["signals"], r["dispatches"])}
                )
    return {
        "draws": sum(t["sensor"]["draws"] for t in trials),
        "renderMs": sum(t["timing"]["renderMs"] for t in trials),
        "rehearsal": comparison,
        "phases": json.loads(phases.read_text(encoding="utf-8"))["groups"]
        if phases.is_file()
        else [],
        "recorded": recorded(store.directory),
        "decisions": sum(len(t["steps"]) for t in trials),
        "updates": sum(t["sensor"]["attention"]["updates"] for t in trials),
        "views": sum(t["sensor"]["attention"]["views"] for t in trials),
        "pendingViews": sum(t["sensor"]["attention"]["pendingViews"] for t in trials),
        "selections": sum(t["sensor"]["attention"]["selections"] for t in trials),
        "attachments": sum(t["sensor"]["reasoning"]["attachments"] for t in trials),
        "stale": sum(t["sensor"]["reasoning"]["stale"] for t in trials),
    }


def recorded(root):
    result = []
    for file, name in (("recorded.json", "Original"), ("recorded-guide.json", "Field order")):
        path = root / file
        if not path.is_file():
            continue
        takes = json.loads(path.read_text(encoding="utf-8"))
        for key in ("paused", 0, 1):
            rows = [r[key] if key == "paused" else r["runs"][key] for r in takes]
            result.append(
                {
                    "set": name,
                    "n": len(rows),
                    "speed": rows[0].get("speed", 0),
                    "stale": sum(bool(s["stale"]) for r in rows for s in r.get("steps", [])),
                    "dispatches": sum(len(t["runs"][0]["steps"]) for t in takes),
                    "transfers": sum(r["transfers"] for r in rows),
                    "draws": sum((r.get("sensor") or r)["draws"] for r in rows),
                    "renderMs": sum(r["renderMs"] for r in rows),
                }
            )
    return result
