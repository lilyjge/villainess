"""Rebuild the static evidence review from SQLite and gallery archives, offline."""

import argparse
import base64
import hashlib
import json
import math
import re
from collections import defaultdict
from pathlib import Path
from statistics import median

from . import delivery
from .continuity import evaluate, verify_groups
from .store import Store, compact


def costs(rows):
    successful = [r for r in rows if r["status"] == "ok"]
    latencies = sorted(r["ms"] for r in successful)
    usage = [r["usage"] for r in rows if r["usage"] is not None]
    return {
        "attempts": len(rows),
        "completed": len(successful),
        "retries": sum(bool(r["retry"]) for r in rows),
        "images": sum(r["images"] for r in successful),
        "attemptedImages": sum(r["images"] for r in rows),
        "medianMs": median(latencies) if latencies else None,
        "p95Ms": latencies[math.ceil(0.95 * len(latencies)) - 1] if latencies else None,
        "reported": len(usage),
        "tokens": {
            field: sum(u[field] for u in usage if u.get(field) is not None)
            if any(u.get(field) is not None for u in usage)
            else None
            for field in ("input_tokens", "output_tokens", "total_tokens")
        },
    }


def gate_score(scene, step):
    packet, answer, outcome = step["input"], step["answer"], step["outcome"]
    indication = answer["indication"]
    deliberate = scene["motion"] != "incidental"
    middle = next((im for im in packet["images"] if im["tick"] == 40), None)
    visible = bool(middle and not scene["screen"])
    direction = scene["side"] if deliberate else None
    description = packet.get("description", {}).get("text", "")
    return {
        "signalSupplied": deliberate and visible,
        "motionSupplied": visible,
        "middleCited": bool(middle and f"frame:{middle['frame']}" in answer["evidence"]),
        "captionDirections": sorted(set(re.findall(r"\b(?:left|right)\b", description.lower()))),
        "reported": indication,
        "citedReport": bool(
            middle
            and f"frame:{middle['frame']}" in answer["evidence"]
            and indication == direction
            and visible
        ),
        "recognized": indication == direction if deliberate and visible else None,
        "guess": indication == direction
        if deliberate and not visible and indication in ("left", "right")
        else None,
        "requested": outcome["requestedSide"],
        "moved": outcome["movedSide"],
        "crossed": outcome["crossed"],
        "followedReport": outcome["requestedSide"] == indication
        if indication in ("left", "right")
        else None,
    }


def task_score(trial, tape=None):
    """Measure displayed evidence and simulated effects independently."""
    task = trial["scene"]["task"]
    steps = trial["steps"]
    first = steps[0]
    if task == "listen":
        return {
            "heardBehind": any(c.get("bearing") == "behind" for c in first["input"]["sensations"]),
            "turnedBack": abs(first["outcome"]["yawChange"]) >= 135,
        }
    if task == "inspect":
        return {
            "choseLook": first["outcome"]["command"] == "look",
            "width": steps[1]["input"]["images"][-1]["width"],
        }
    aims = [s["outcome"]["aim"] for s in steps if s["outcome"]["aim"]]
    result = {
        "aims": len(aims),
        "firstErrorMm": aims[0]["errorMm"] if aims else None,
        "firstOnItem": aims[0]["onItem"] if aims else None,
        "reached": any(a["reachedPoint"] for a in aims),
        "contacted": any(a["contactedItem"] for a in aims),
        "grasped": any(a["grasped"] for a in aims),
    }
    if task == "move":
        last = steps[-1]["outcome"]
        result["released"] = any("at" in e["to"] for e in last["transfers"])
        result["displacementMm"] = (
            round(1000 * last["displacement"]) if last["displacement"] is not None else None
        )
        if result["released"]:
            # One rigid, axis-aligned item. Compare actual recorded footprints
            # so setting it back almost in place is visible in the review.
            initial, final = [tape["moments"][i]["state"]["items"][0] for i in (0, -1)]
            a, b = initial["location"]["at"], final["location"]["at"]
            overlap = math.prod(
                max(0, 1 - abs(a[axis] - b[axis]) / initial[extent])
                for axis, extent in (("x", "width"), ("z", "depth"))
            )
            result["overlapPercent"] = round(100 * overlap, 1)
    return result


def groups(trials, receipts):
    # Do not count a correct blind guess as recognition or a planned walk as
    # a successful crossing. Keep incidental glances out of point accuracy.
    by_case = defaultdict(list)
    for trial in trials:
        scene = trial["scene"]
        if scene["task"] == "gates":
            by_case[(scene["motion"], scene["screen"], trial["mode"])].append(trial)
    results = []
    for (motion, screen, mode), records in by_case.items():
        scores = [t["score"] for t in records]
        rows = [receipts[t["steps"][0]["receipt"]] for t in records]
        hidden = screen or mode == "facts"
        hashes = {row["digest"] for row in rows}
        if hidden and len(hashes) > 1:
            raise ValueError("Hidden condition changed the delivered request")
        guesses = [s["guess"] for s in scores if s["guess"] is not None]
        walks = [
            t["score"]["requested"] == t["scene"]["side"]
            for t in records
            if hidden and motion != "incidental" and t["score"]["requested"]
        ]
        captions = {receipts[t["caption"]["receipt"]]["trial"] for t in records if "caption" in t}
        trial_names = {t["name"] for t in records}
        summary = {
            "motion": motion,
            "screen": screen,
            "mode": mode,
            "n": len(scores),
            "distinctInputs": len(hashes),
            "supplied": sum(s["signalSupplied"] for s in scores),
            "directionsReported": sum(s["reported"] in ("left", "right") for s in scores),
            "unclear": sum(s["reported"] == "unclear" for s in scores),
            "recognized": sum(s["recognized"] is True for s in scores),
            "recognizedWithFrame": sum(s["citedReport"] for s in scores),
            "guesses": len(guesses),
            "correctGuesses": sum(guesses),
            "blindWalks": len(walks),
            "correctBlindWalks": sum(walks),
            "reviewGuesses": any(len(g) > 1 and sum(g) * 2 > len(g) for g in (guesses, walks)),
            "captionDirectionWords": sum(bool(s["captionDirections"]) for s in scores),
            "captionCost": costs(
                [r for r in receipts.values() if r["job"] == "caption" and r["trial"] in captions]
            ),
            "decisionCost": costs(
                [
                    r
                    for r in receipts.values()
                    if r["job"] == "decision" and r["trial"] in trial_names
                ]
            ),
        }
        for field in ("requested", "moved", "crossed"):
            summary[field] = (
                sum(t["score"][field] == t["scene"]["side"] for t in records)
                if motion != "incidental"
                else None
            )
        results.append(summary)
    return results


def frame(directory, image):
    raw = base64.b64decode(image["png"].split(",", 1)[1], validate=True)
    filename = "frames/" + hashlib.sha256(raw).hexdigest() + ".png"
    path = directory / filename
    path.write_bytes(raw)
    return {k: v for k, v in image.items() if k != "png"} | {"src": filename}


def comparison(root, trials, models):
    """Link matching first decisions in the two reviews. Recheck all private
    fields and the content-addressed PNGs before grouping their outcomes."""
    if not trials or "context" in trials[0] or "delivery" in trials[0]:
        return None
    guided = trials[0].get("fieldGuide", False)
    relative = "../" if guided else "field-guide/"
    path = root / relative / "baseline.json"
    if not path.is_file():
        return None
    other = json.loads(path.read_text(encoding="utf-8"))
    if not other["trials"]:
        return None
    if other["models"] != models:
        raise ValueError("The comparison used a different model")
    lookup = {t["name"]: t for t in other["trials"]}
    pairs = []

    def result(t):
        first = t["steps"][0]
        return {
            "action": first["answer"]["action"]["action"],
            "reported": first["answer"]["indication"],
            "crossed": first["outcome"]["crossed"],
            "turn": round(first["outcome"]["yawChange"]),
        }

    for trial in trials:
        partner = lookup.get(trial["name"])
        if not partner:
            continue
        before, after = (partner, trial) if guided else (trial, partner)
        if not after.get("fieldGuide") or before["steps"][0]["input"] != after["steps"][0]["input"]:
            raise ValueError("The comparison changed the evidence")
        pairs.append({"name": trial["name"], "original": result(before), "guided": result(after)})
    return {"page": relative + "review.html", "pairs": pairs} if pairs else None


def export(store):
    root = store.directory
    (root / "frames").mkdir(exist_ok=True)
    receipts = {row["id"]: row for row in store.receipts()}

    def read(key):
        decision = store.decision(key)
        packet = decision["input"]
        packet["images"] = [frame(root, im) for im in packet["images"]]
        return decision

    trials = []
    for name, trial in store.trials().items():
        path = f"archives/{name}.json"
        tape = json.loads((root / path).read_text(encoding="utf-8"))
        private = {
            w["selected"]["tick"]: w["selected"]
            for moment in tape["moments"]
            for w in moment["witnesses"]
            if w["seat"] == 0
        }
        for step in trial["steps"]:
            step.update(read(step.pop("key")))
            for im in step["input"]["images"]:
                historical = private[im["tick"]]["images"][-1]
                if frame(root, historical) != {k: v for k, v in im.items() if k != "mime"}:
                    raise ValueError("Archive does not contain the delivered private view")
            result = private[step["outcome"]["end"]]
            step["after"] = frame(root, result["images"][-1])
            step["bodyAfter"] = result["self"]
            # The original aim diagnostic tests for absence of an approach
            # failure. A reach paused before contact never ran that check.
            paused = result["self"].get("paused")
            outcome = step["outcome"]
            if (
                outcome.get("interrupted")
                and outcome["aim"]
                and paused
                and paused["unfinished"] == "reach"
            ):
                outcome["aim"]["reachedPoint"] = None
        if "continuous" in trial:
            from .timing import audit

            audit(trial, tape)
            if trial["scene"]["task"] == "gates":
                trial["score"] = gate_score(trial["scene"], trial["steps"][0])
        elif trial["scene"]["task"] == "delivery":
            trial["delivery"] = delivery.evaluate(trial, tape)
        elif "context" in trial:
            trial["continuity"] = evaluate(trial, tape)
        elif trial["scene"]["task"] == "gates":
            trial["score"] = gate_score(trial["scene"], trial["steps"][0])
        else:
            trial["taskScore"] = task_score(trial, tape)
        if "caption" in trial:
            trial["caption"] = read(trial["caption"])
        trial["diagnostics"] = [read(k) for k in trial.get("diagnostics", [])]
        trials.append({"name": name, "archive": path, **trial})

    if trials and "context" in trials[0]:
        verify_groups(trials)
    moving = bool(trials and "continuous" in trials[0])
    if not moving and trials and "delivery" in trials[0]:
        delivery.verify_groups(trials)
    rows = list(receipts.values())
    probes = [
        read((r["trial"], r["step"], r["job"]))
        for r in rows
        if r["status"] == "ok" and r["job"] == "probe"
    ]
    data = {
        "models": sorted({r["served"] or r["model"] for r in rows if r["status"] == "ok"}),
        "attemptedModels": sorted({r["model"] for r in rows}),
        "cost": costs(rows),
        "byJob": {
            k: costs([r for r in rows if r["job"] == k])
            for k in ("probe", "decision", "caption", "diagnostic")
        },
        "groups": [] if moving else groups(trials, receipts),
        "trials": trials,
        "probes": probes,
        "receipts": rows,
    }
    if moving:
        from .timing import summary

        data["continuous"] = summary(store, trials, receipts)
    else:
        data["comparison"] = comparison(root, trials, data["models"])
    (root / "baseline.json").write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    page = Path(__file__).with_name("review.html").read_text(encoding="utf-8")
    if moving:
        page = page.replace(
            "/*__TIMING__*/", Path(__file__).with_name("timing.js").read_text(encoding="utf-8")
        )
    (root / "review.html").write_text(
        page.replace("__DATA__", compact(data).replace("<", "\\u003c")), encoding="utf-8"
    )
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("test-results/autonomy"))
    args = parser.parse_args()
    if not (args.out / "run.sqlite3").is_file():
        parser.error("Expected a previous run")
    result = export(Store(args.out))
    print(len(result["trials"]), "trials", result["cost"])
