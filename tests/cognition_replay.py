"""Audit alternative memory inputs on a locked physical replay, with no model calls."""

import argparse
import asyncio
import json
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace

from host.cognition import Attention, SituatedTurn
from host.day import play
from host.store import compact


def receipts(path):
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        return db.execute("SELECT id, digest, status, ms FROM attempts ORDER BY id").fetchall()


async def audit(directory):
    path = directory / "run.sqlite3"
    before = receipts(path)
    counts = Counter()

    def alternative(life, dispatch, activity):
        base = SituatedTurn(life, dispatch, activity)
        original = base.packet()
        augmented = SituatedTurn(
            life, dispatch, activity, policy=Attention(exchanges=True)
        ).packet()
        changed = {"intentions", "recalled", "availableSources"}
        assert {k: v for k, v in original.items() if k not in changed} == {
            k: v for k, v in augmented.items() if k not in changed
        }
        assert len(augmented["intentions"]) + len(augmented["recalled"]) <= 4
        own = None
        for item in augmented["recalled"]:
            assert item["ref"] in augmented["availableSources"]
            assert item["tick"] <= original["opened"]
            historical = life.inspect(item["ref"])
            if item["kind"] == "output":
                assert own is None
                assert item["words"] == historical["speech"]["text"][:220]
                assert historical.get("unspoken") is None
                own = item
                counts["own_speech"] += 1
            if item["reason"] == "adjacent":
                assert own and 0 < item["tick"] - own["tick"] <= 360
                assert historical["words"][:220] == item["words"]
                counts["heard_after"] += 1
        counts["with_exchange_bytes"] += len(compact(augmented | {"images": []}).encode())
        return base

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

    await play(
        SimpleNamespace(out=directory, replay=True),
        compare_opening=compare,
        comparison_turn=alternative,
    )
    assert receipts(path) == before
    print(directory.name, json.dumps(counts, sort_keys=True), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directories", type=Path, nargs="+")
    for folder in parser.parse_args().directories:
        asyncio.run(audit(folder))
