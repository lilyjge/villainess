"""Read-only local review of all viewpoints. No labels or scores return to a turn."""

import argparse
import base64
import hashlib
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from .character import signature
from .court_review import metrics
from .mind import INSTRUCTIONS, Choice
from .model import attempt_request, fingerprint
from .social_checks import history, require
from .store import Store, compact

ROLES = {
    "gates": ["Visitor", "Guide"],
    "bow": ["Guest", "Host"],
    "exchange": ["Giver", "Recipient"],
    "promise": ["Courier", "Steward", "Clerk"],
}


def overlap(calls):
    """Count only inference intervals, excluding gaps and waiting for the camera."""
    points = []
    total = 0
    for c in calls:
        if c["ms"]:
            points.extend([(c["startMs"], 1), (c["startMs"] + c["ms"], -1)])
            total += c["ms"]
    previous = peak = active = union = simultaneous = 0
    for t, delta in sorted(points):
        if active:
            union += t - previous
        if active > 1:
            simultaneous += t - previous
        active += delta
        peak = max(active, peak)
        previous = t
    return {"sumMs": total, "unionMs": union, "simultaneousMs": simultaneous, "peak": peak}


def private(store, name, seat, expected):
    records = history(store, name, seat)
    path = store.directory / "private" / f"{name}-{seat}.sqlite3"
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        require(signature(db) == expected, "Changed private database")
        for digest, raw in db.execute("SELECT digest,data FROM pictures"):
            target = store.directory / "frames" / f"{digest}.png"
            if not target.exists() or target.read_bytes() != raw:
                target.write_bytes(raw)
    for row in records:
        digest = row.pop("digest")
        if row["kind"] == "sight":
            row["src"] = f"frames/{digest}.png"
    return records


def explain(store, call, step, receipts, sources):
    key = tuple(call["key"])
    attempts = receipts[key]
    last = attempts[-1]
    if last["status"] == "ok":
        decision = store.decision(key)
        packet, choice = decision["input"], decision["answer"]["choice"]
    else:
        saved = store.db.execute(
            "SELECT packet FROM unanswered WHERE trial=? AND step=? AND job=?", key
        ).fetchone()
        require(saved is not None, "Missing timed-out input")
        packet, choice = json.loads(saved[0]), None
    wire = attempt_request(store, key, last["model"], packet, INSTRUCTIONS, Choice)
    require(fingerprint(wire) == call["digest"] == last["digest"], "Changed private dispatch")
    require(not {"seat", "serial", "decision", "actor", "job"} & packet.keys(), "Routing leak")
    require(packet["opened"] == step["opened"] and packet["tick"] <= call["start"], "Wrong time")
    if choice:
        Choice.model_validate({"choice": choice}).check(packet)
    for ref in packet["availableSources"]:
        if ref in ("goal", "self"):
            continue
        if ref.startswith("plan:"):
            matches = [
                row
                for row in sources.values()
                if row.get("id") == ref and int(row["turn"].split(":")[1]) < step["serial"]
            ]
            require(matches, "Missing earlier notebook revision")
            entry = matches[-1]
        else:
            entry = sources[ref]
        require(entry["tick"] is None or entry["tick"] <= call["start"], "Source from the future")
    for image in packet["images"]:
        data = base64.b64decode(image.pop("png").split(",")[1], validate=True)
        sample = sources[f"frame:{image['frame']}"]
        require(
            sample["tick"] == image["tick"] <= call["start"]
            and sample["src"] == f"frames/{hashlib.sha256(data).hexdigest()}.png",
            "Image does not match private history",
        )
    for cue in packet["sensations"] + packet["dialogue"]:
        if cue.get("words"):
            heard = sources[cue["ref"]]
            require(
                heard["kind"] == "hearing"
                and all(
                    heard.get(k) == cue.get(k)
                    for k in ("words", "tick", "bearing", "strength", "speaker")
                ),
                "Untraceable words",
            )
    return call | {
        "serial": step["serial"],
        "decision": step["decision"],
        "packet": packet,
        "choice": choice,
        "attempts": attempts,
        "result": step["result"] if call is step["calls"][-1] else None,
    }


def record(store, name, trial, receipts):
    archive = f"archives/{name}.json"
    tape = json.loads((store.directory / archive).read_text())
    start, end = [tape["moments"][i]["state"] for i in (0, -1)]
    actors = []
    task = trial["shared"]["scene"]["task"]
    roles = ROLES[task] if name != "together" else ["Librarian", "Dyer"]
    for seat, role in enumerate(roles):
        rows = private(store, name, seat, trial["private"][seat])
        sources = {row["ref"]: row for row in rows}
        steps = [s for s in trial["steps"] if s["seat"] == seat]
        calls = [
            explain(store, call, step, receipts, sources)
            for step in steps
            for call in step["calls"]
        ]
        # A reference to a plan denotes the revision that was available then.
        # Keep the whole chain for inspection, without feeding it to other actors.
        decisions = {c["serial"]: c["choice"] for c in calls}
        for step in steps:
            output = sources.get(f"turn:{step['serial']}")
            require(bool(output) == (step["result"]["status"] == "finished"), "Bad output count")
            if output:
                require(output["tick"] == step["resolved"], "Misdated private output")
                finish = decisions[step["serial"]]["finish"]
                require(all(output[k] == v for k, v in finish.items()), "Different saved decision")
                for i, n in enumerate(finish["notes"]):
                    revision = sources[f"revision:{step['serial']}.{i}"]
                    prior = n["ref"]
                    if prior.startswith("plan:"):
                        require(revision["id"] == prior, "Revised a different plan")
                    else:
                        require(revision["source"]["ref"] == prior, "Lost the original source")
        selected = [
            m["state"]["tick"]
            for m in tape["moments"]
            if any(w["seat"] == seat for w in m["witnesses"])
        ]
        actors.append(
            {
                "seat": seat,
                "role": role,
                "calls": calls,
                "history": rows,
                "selected": selected,
                "counts": trial["counts"]["actors"][seat],
                "cost": metrics([r for c in calls for r in c["attempts"]]),
            }
        )
    commands = [e for e in tape["effects"] if e["kind"] not in ("move", "noise", "gaze")]
    crossing = None
    if task == "gates":
        plane = next(p["z"] for p in start["panels"] if p.get("open"))
        for e in tape["effects"]:
            if (
                e["kind"] == "move"
                and e["actor"] == start["people"][0]["id"]
                and e["to"]["z"] < plane
            ):
                crossing = {"tick": e["tick"], "passage": "left" if e["to"]["x"] < 0 else "right"}
                break
    calls = [c for actor in actors for c in actor["calls"]]
    rendering = None
    if "stop" not in trial["shared"]:
        rendering = store.db.execute("SELECT ms FROM rendering WHERE trial=?", (name,)).fetchone()
    return {
        "name": name,
        "task": task,
        "archive": archive,
        "actors": actors,
        "stop": trial["shared"].get("stop"),
        "speed": trial["shared"]["speed"],
        "schedule": trial["shared"]["schedule"],
        "end": end["tick"],
        "initial": start["items"],
        "items": end["items"],
        "people": [b["id"] for b in start["people"]],
        "effects": commands,
        "crossing": crossing,
        "overlap": overlap(calls),
        "draws": trial["counts"]["draws"],
        "renderMs": round(rendering[0]) if rendering else None,
        "cost": metrics([r for c in calls for r in c["attempts"]]),
    }


def export(directory):
    if not (directory / "run.sqlite3").exists():
        raise ValueError("Missing local study")
    store = Store(directory)
    (directory / "frames").mkdir(exist_ok=True)
    with closing(store.db):
        receipts = store.receipts()
        jobs = {}
        for r in receipts:
            key = (r["trial"], r["step"], r["job"])
            jobs.setdefault(key, []).append(
                {
                    k: r[k]
                    for k in (
                        "id",
                        "status",
                        "images",
                        "retry",
                        "ms",
                        "usage",
                        "model",
                        "served",
                        "digest",
                    )
                }
            )
        records = store.trials()
        trials = [record(store, name, t, jobs) for name, t in records.items()]
    require(bool(trials), "No completed encounters")
    visibility = directory / "visibility.json"
    if visibility.exists():
        index = json.loads(visibility.read_text())
        for t in trials:
            evidence = index.get(t["name"])
            if evidence:
                require(
                    evidence["calls"] == [c["digest"] for c in t["actors"][0]["calls"]],
                    "Visibility check belongs to a different recording",
                )
                t["visibility"] = evidence["frames"]
    account = directory / "account.json"
    if account.exists():
        pair = json.loads(account.read_text())
        for t in trials:
            if t["name"] == pair["name"]:
                require(
                    pair["private"] == records[t["name"]]["private"]
                    and pair["digests"] == [c["digest"] for c in t["actors"][2]["calls"]],
                    "Testimony comparison belongs to a different recording",
                )
                t["account"] = pair
    probes = sum(r["trial"] == "image-check" for r in receipts)
    data = {
        "model": receipts[0]["model"],
        "cost": metrics(receipts),
        "probes": probes,
        "unarchived": len(receipts) - probes - sum(t["cost"]["attempts"] for t in trials),
        "trials": trials,
        "instructions": INSTRUCTIONS,
        "schema": Choice.model_json_schema(),
    }
    payload = compact(data)
    (directory / "timeline.json").write_text(payload)
    template = Path(__file__).with_name("social.html").read_text()
    (directory / "review.html").write_text(
        template.replace("/*DATA*/", payload.replace("<", "\\u003c"))
    )
    print(directory / "review.html", data["cost"])
    if data["unarchived"]:
        print(f"{data['unarchived']} attempts belong to an unfinished encounter.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("test-results/social/controls"))
    export(parser.parse_args().out)
