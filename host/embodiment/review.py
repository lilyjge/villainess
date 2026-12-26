"""Export only verified recorded requests, private pictures and separate world outcomes."""

import argparse
import base64
import hashlib
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from ..character import signature
from ..court_review import metrics
from ..store import Store, compact
from .audit import require, results, verify
from .mind import contract


def originals(directory, name, trial):
    path = directory / "private" / f"{name}.sqlite3"
    samples = []
    folder = directory / "frames"
    folder.mkdir(exist_ok=True)
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        require(signature(db) == trial["private"], "Changed private history")
        for ref, kind, tick, data, digest in db.execute(
            "SELECT ref,kind,tick,data,digest FROM history ORDER BY rowid"
        ):
            entry = {"ref": ref, "kind": kind, "tick": tick, **json.loads(data)}
            if kind == "sight":
                entry["src"] = f"frames/{digest}.png"
            samples.append(entry)
        for digest, raw in db.execute("SELECT digest,data FROM pictures"):
            target = folder / f"{digest}.png"
            if not target.exists() or target.read_bytes() != raw:
                target.write_bytes(raw)
    return samples


def export(directory, source=None):
    if not (directory / "run.sqlite3").is_file():
        raise ValueError("Missing ledger")
    store = Store(directory)
    with closing(store.db):
        trials = store.trials()
        receipts = (source or store).receipts()
        if source:
            keys = {
                tuple(c["key"])
                for t in trials.values()
                for step in t["steps"]
                for c in step["calls"]
            }
            receipts = [r for r in receipts if (r["trial"], r["step"], r["job"]) in keys]
        if not receipts:
            raise ValueError("Missing request ledger. Rebuild a matched window from its source.")
        if not trials:
            raise ValueError("No completed trials")
        if receipts[0]["model"] == "recorded":
            verify(store)
        rows = []
        for name, m, calls, orders, events, attention, end in results(store, source):
            t = trials[name]
            samples = originals(directory, name, t)
            views = {s["frame"]: s for s in samples if s["kind"] == "sight"}
            for call in calls:
                for image in call["packet"]["images"]:
                    raw = base64.b64decode(image.pop("png").split(",")[1], validate=True)
                    src = f"frames/{hashlib.sha256(raw).hexdigest()}.png"
                    view = views[image["frame"]]
                    require(
                        view["src"] == src and view["tick"] == image["tick"],
                        "Changed private picture",
                    )
                    image["src"] = src
            rows.append(
                {
                    "name": name,
                    "settings": t["character"],
                    "archive": f"archives/{name}.json",
                    "measures": m,
                    "calls": calls,
                    "orders": orders,
                    "samples": samples,
                    "attention": attention,
                    "end": end,
                    "effects": [e for e in events if e["kind"] not in ("noise", "move", "gaze")],
                }
            )
        included = set(trials)
        outside = [
            r for r in receipts if r["trial"] not in included and r["trial"] != "image-check"
        ]
        data = {
            "partial": sorted({r["trial"] for r in outside}),
            "comparisonTurns": rows[0]["settings"]["turns"] if source else None,
            "model": receipts[0]["model"],
            "cost": metrics(receipts),
            "trials": rows,
            "contracts": {
                mode: {
                    "instructions": contract(mode)[0],
                    "schema": contract(mode)[1].model_json_schema(),
                }
                for mode in "ABC"
            },
        }
        summary = {
            "partial": data["partial"],
            "comparisonTurns": data["comparisonTurns"],
            "model": data["model"],
            "cost": data["cost"],
            "trials": {r["name"]: r["measures"] for r in rows},
        }
        (directory / "summary.json").write_text(json.dumps(summary, indent=2))
        payload = compact(data)
        (directory / "timeline.json").write_text(payload)
        template = Path(__file__).with_name("review.html").read_text()
        (directory / "review.html").write_text(
            template.replace("/*DATA*/", payload.replace("<", "\\u003c"))
        )
        print(f"Verified {len(rows)} trials and {len(receipts)} attempts. Review in {directory}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    export(parser.parse_args().directory)
