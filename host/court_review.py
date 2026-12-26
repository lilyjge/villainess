"""Export a local, read-only timeline. This is the only join to the spectator archive."""

import argparse
import base64
import hashlib
import json
import math
import sqlite3
from contextlib import closing
from pathlib import Path

from .continuity import placement
from .delivery import greeting, parcel_location
from .mind import INSTRUCTIONS, Choice
from .model import attempt_request, fingerprint
from .store import Store, compact
from .timing import guide_signals, opportunities


def metrics(receipts):
    tokens = [(r["usage"] or {}).get("total_tokens") for r in receipts]
    return {
        "attempts": len(receipts),
        "images": sum(r["images"] for r in receipts),
        "retries": sum(r["retry"] > 0 for r in receipts),
        "tokens": sum(t for t in tokens if t is not None)
        if any(t is not None for t in tokens)
        else None,
        "unreported": tokens.count(None),
        "seconds": round(sum(r["ms"] or 0 for r in receipts) / 1000, 2),
    }


def cues(tape, steps, calls):
    """Score delivery by call, and response by the turn's final boundary."""
    actor = tape["moments"][0]["state"]["people"][0]["id"]
    dispatches = []
    for call in calls:
        packet = call.get("packet", {})
        step = steps[call["serial"] - 1]
        dispatches.append(
            {
                "tick": call["start"],
                "resolved": step["resolved"],
                "stale": step["result"]["status"] != "finished",
                "triggers": packet.get("triggers", []),
                "words": [
                    c["tick"]
                    for c in packet.get("sensations", []) + packet.get("dialogue", [])
                    if c.get("words")
                ],
                "views": [i["tick"] for i in packet.get("images", [])],
            }
        )
    return opportunities(guide_signals(tape["effects"], actor), dispatches)


def measure(trial, tape, calls, samples, events, outputs):
    """Post-hoc observations only. Never score intention from the action verb."""
    start = tape["moments"][0]["state"]
    end = tape["moments"][-1]["state"]
    actor = start["people"][0]
    scene = trial["character"]["scene"]
    task = scene["task"]
    if task == "watch":
        return cues(tape, trial["steps"], calls)
    if task == "delivery":
        caller = start["people"][2]["id"]
        onset = next(
            (e["tick"] for e in tape["effects"] if e["actor"] == caller and e["kind"] == "voice"),
            None,
        )
        request = next((e["ref"] for e in samples if e.get("words")), None)
        completed = [
            e["tick"]
            for e in outputs
            if e["kind"] == "note" and e["state"] == "complete" and e["source"]["ref"] == request
        ]
        setup = trial["character"]
        window = {}
        if "decisionTicks" in setup:
            window = {
                "decisionCutoff": trial["steps"][0]["opened"] + setup["decisionTicks"],
                "turnsUsed": len(trial["steps"]),
                "turnCeiling": setup["turns"],
                "turnCeilingReached": len(trial["steps"]) == setup["turns"],
            }
        return {
            **window,
            "parcel": parcel_location(tape, end["tick"]),
            "claimedComplete": completed,
            "interrupted": onset,
            **greeting(tape["effects"], actor["id"], onset),
        }
    if task in ("swap", "move"):
        items = start["items"]
        places = [
            placement(i, end["items"][j], items[-1 - j] if task == "swap" else i)
            for j, i in enumerate(items)
        ]
        return {
            "complete": all(p.get("atDestination" if task == "swap" else "clear") for p in places),
            "places": places,
        }
    if task == "gates":
        plane = next(p["z"] for p in start["panels"] if p.get("open"))
        crossing = next((e for e in events if e["kind"] == "move" and e["to"]["z"] < plane), None)
        return {
            "crossing": crossing and crossing["tick"],
            "passage": ("left" if crossing["to"]["x"] < 0 else "right") if crossing else None,
        }
    if task == "encounter":
        later = [c for c in calls if c.get("packet", {}).get("opened", 0) >= 551]
        operations = [
            next(iter(c["choice"]["read"])) for c in later if "read" in c.get("choice", {})
        ]
        early = sorted(
            {im["tick"] for c in later for im in c["packet"]["images"] if im["tick"] <= 30}
        )
        return {
            "questionReceived": any(
                s.get("words") and s["tick"] == 551 for c in later for s in c["packet"]["dialogue"]
            ),
            "consultedHistory": any(
                op in ("recall_period", "search_memory", "inspect_memory") for op in operations
            ),
            "earlyViewsOpened": early,
            "visibleAtEntry": not scene["covered"] and not scene["absent"],
            "reply": next(
                (e["voice"]["text"] for e in events if e["kind"] == "voice" and e["tick"] >= 551),
                None,
            ),
        }
    return {}


def record(store, name, trial, receipts, folder):
    archive = f"archives/{name}.json"
    tape = json.loads((store.directory / archive).read_text())
    opening = tape["moments"][0]["state"]
    end = tape["moments"][-1]["state"]
    actor = opening["people"][0]
    events = [e for e in tape["effects"] if e["actor"] == actor["id"]]
    body = []
    distances = []
    for event in events:
        if event["kind"] == "move":
            last = body[-1]
            point = event["to"]
            distance = math.hypot(actor["x"] - point["x"], actor["z"] - point["z"])
            distances.append((event["tick"], distance))
            last["metres"] = last.get("metres", 0) + distance
            actor = point
        elif event["kind"] == "start":
            body.append(event | {"end": end["tick"]})
        elif event["kind"] in ("fail", "gap", "cancel", "finish", "pause") and body:
            body[-1]["end"] = event["tick"]
    effects = [e for e in events if e["kind"] not in ("move", "gaze", "noise", "start", "touch")]
    attention = [
        {
            "tick": w["selected"]["tick"],
            "triggers": w["selected"]["triggers"],
            "frames": [i["frame"] for i in w["selected"]["images"]],
        }
        for moment in tape["moments"]
        for w in moment["witnesses"]
        if w["seat"] == 0
    ]
    path = store.directory / "private" / f"{name}.sqlite3"
    samples, outputs, pictures = [], [], {}
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for ref, kind, tick, data, digest in db.execute(
            "SELECT ref,kind,tick,data,digest FROM history ORDER BY rowid"
        ):
            entry = {"ref": ref, "kind": kind, "tick": tick, **json.loads(data)}
            if kind == "sight":
                entry["src"] = f"frames/{digest}.png"
                pictures[entry["frame"]] = entry
            if kind in ("output", "note", "background"):
                outputs.append(entry)
            else:
                samples.append(entry)
        for digest, raw in db.execute("SELECT digest,data FROM pictures"):
            target = folder / f"{digest}.png"
            if not target.exists() or target.read_bytes() != raw:
                target.write_bytes(raw)
    calls = []
    for step in trial["steps"]:
        step["travelMetres"] = round(
            sum(
                distance
                for tick, distance in distances
                if step["opened"] < tick <= step["resolved"]
            ),
            3,
        )
        for call in step["calls"]:
            key = tuple(call["key"])
            item = call | {"serial": step["serial"], "attempts": receipts[key]}
            if receipts[key][-1]["status"] == "ok":
                saved = store.decision(key)
                item.update(packet=saved["input"], choice=saved["answer"]["choice"])
            elif store.db.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='unanswered'"
            ).fetchone():
                row = store.db.execute(
                    "SELECT packet FROM unanswered WHERE trial=? AND step=? AND job=?", key
                ).fetchone()
                if row:
                    item["packet"] = json.loads(row[0])
            if "packet" in item:
                model = receipts[key][-1]["model"]
                wire = attempt_request(store, key, model, item["packet"], INSTRUCTIONS, Choice)
                if fingerprint(wire) != item["digest"]:
                    raise ValueError("The review input differs from the dispatched request")
                for image in item["packet"]["images"]:
                    raw = base64.b64decode(image.pop("png").split(",")[1])
                    src = pictures[image["frame"]]["src"]
                    if src != "frames/" + hashlib.sha256(raw).hexdigest() + ".png":
                        raise ValueError("Attachment differs from private sample")
            calls.append(item)
    return {
        "name": name,
        "measures": measure(trial, tape, calls, samples, events, outputs),
        "archive": archive,
        "settings": trial["character"],
        "body": body,
        "effects": effects,
        "end": end["tick"],
        "initial": opening["items"],
        "items": end["items"],
        "finalBody": end["people"][0],
        "samples": samples,
        "outputs": outputs,
        "attention": attention,
        "calls": calls,
        "steps": trial["steps"],
        "privateBytes": path.stat().st_size,
        "cost": metrics([r for c in calls for r in c["attempts"]]),
    }


def export(directory):
    if not (directory / "run.sqlite3").is_file():
        raise ValueError("No local character study")
    store = Store(directory)
    folder = directory / "frames"
    folder.mkdir(exist_ok=True)
    with closing(store.db):
        receipts = store.receipts()
        jobs = {}
        for r in receipts:
            key = (r["trial"], r["step"], r["job"])
            jobs.setdefault(key, []).append(
                {
                    k: r[k]
                    for k in ("id", "status", "images", "retry", "ms", "usage", "model", "served")
                }
            )
        trials = [record(store, name, t, jobs, folder) for name, t in store.trials().items()]
    if not trials:
        raise ValueError("No completed trials")
    scale = directory / "scale.json"
    if not scale.exists() and (directory / "controls" / "scale.json").exists():
        scale = directory / "controls" / "scale.json"
    data = {
        "model": receipts[0]["model"],
        "cost": metrics(receipts),
        "trials": trials,
        "instructions": INSTRUCTIONS,
        "schema": Choice.model_json_schema(),
        "scale": json.loads(scale.read_text()) if scale.exists() else None,
    }
    payload = compact(data)
    (directory / "timeline.json").write_text(payload)
    template = Path(__file__).with_name("court.html").read_text()
    (directory / "review.html").write_text(
        template.replace("/*DATA*/", payload.replace("<", "\\u003c"))
    )
    print(len(trials), "timelines", data["cost"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("test-results/court/controls"))
    export(parser.parse_args().out)
