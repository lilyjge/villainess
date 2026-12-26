"""Audit alternative memory inputs on a locked physical replay, with no model calls."""

import argparse
import asyncio
import json
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace

from host.day import play
from host.store import compact


def receipts(path):
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        return db.execute("SELECT id, digest, status, ms FROM attempts ORDER BY id").fetchall()


async def audit(directory):
    path = directory / "run.sqlite3"
    before = receipts(path)
    counts = Counter()

    def compare(dispatch, old, new):
        assert old["opened"] == new["opened"] == dispatch["packet"]["tick"]
        for key in ("tick", "self", "activity", "personal", "sensations", "triggers", "targets"):
            assert old[key] == new[key], key
        assert old["images"][-1] == new["images"][-1]
        assert new["targets"] == [
            {"frame": new["images"][-1]["frame"], "coordinates": "uv from top left"}
        ]
        focus = new["intentions"] + new["recalled"]
        assert len(focus) <= 4
        for e in focus:
            assert e["tick"] <= new["opened"]
            assert e["ref"] in new["availableSources"]
            assert e["kind"] in ("hearing", "note")
        counts["openings"] += 1
        counts["previous_images"] += len(old["images"])
        counts["proposed_images"] += len(new["images"])
        counts["previous_text_bytes"] += len(compact(old | {"images": []}).encode())
        counts["proposed_text_bytes"] += len(compact(new | {"images": []}).encode())
        counts["with_reminders"] += bool(focus)
        counts["with_cues"] += any(e["reason"] == "cue" for e in focus)
        counts["earlier_testimony"] += bool(new["recalled"])
        counts["new_recent_words"] += len(
            {e["ref"] for e in new["dialogue"]} - {e["ref"] for e in old["dialogue"]}
        )
        if "handPrediction" in new:
            counts["hands_" + new["handPrediction"]["comparison"]] += 1

    await play(SimpleNamespace(out=directory, replay=True), compare_opening=compare)
    assert receipts(path) == before
    print(directory.name, json.dumps(counts, sort_keys=True), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directories", type=Path, nargs="+")
    for folder in parser.parse_args().directories:
        asyncio.run(audit(folder))
