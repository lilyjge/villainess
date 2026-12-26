"""A four-way comparison of competing speech using fixed words and matched voice onsets."""

import argparse
import asyncio
import json
import math
import sqlite3
import subprocess
import tempfile
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from host.court import finish
from host.day import play
from host.model import fingerprint
from host.social_cases import Script


class Speech(Script):
    def __init__(self, word):
        super().__init__()
        self.word = word
        self.seen = []

    def record(self, name, seat, serial, packet):
        words = None
        if seat == 0:
            self.seen.append((packet["tick"], fingerprint(packet)))
        if seat and serial == 1:
            words = "West. West. West." if seat == 1 else " ".join([self.word + "."] * 3)
        reply = finish(speech=words, delay=1)
        reply["finish"].update(belief=None, face=None, head=None)
        return 300, reply


async def trial(root, position, word):
    fixture = Path("tests/fixtures")
    layout = json.loads((fixture / "workroom.json").read_text())
    workers = json.loads((fixture / "workers.json").read_text())
    workers.append(dict(workers[1], role="Assistant"))
    workers[0]["familiar"] = [1, 2]
    workers[0]["knownPlaces"] = []
    layout["places"] = {}
    layout["room"].update(tables=[], items=[], panels=[])
    layout["stations"] = [
        {"id": "observer", "x": 13, "z": -11, "voice": "observer", "yaw": position * math.pi / 2},
        {"id": "west", "x": 11, "z": -11, "voice": "west", "yaw": math.pi / 2},
        {"id": "east", "x": 15, "z": -11, "voice": "east", "yaw": -math.pi / 2},
    ]
    if position == 2:
        layout["room"]["panels"].append(
            {"x": 14, "z": -11, "width": 0.06, "depth": 5, "y": 0, "height": 2.55, "loss": 56}
        )
    path = root / "setting.json"
    path.write_text(json.dumps(layout))
    cast = root / "roles.json"
    cast.write_text(json.dumps(workers))
    args = SimpleNamespace(
        out=root / f"hearing-{position}-{word}",
        cast=cast,
        setting=path,
        people=3,
        seconds=3,
        interval=1,
        turns=3,
        live=False,
        replay=False,
        limit=12,
        speed=1,
    )
    control = Speech(word)
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    with closing(
        sqlite3.connect((args.out / "private/day-0.sqlite3").as_uri() + "?mode=ro", uri=True)
    ) as db:
        history = [
            json.loads(data)
            for (data,) in db.execute(
                "SELECT data FROM history WHERE kind='hearing' ORDER BY rowid"
            )
        ]
    heard = [e["words"] for e in history if e.get("words")]
    missing = [e for e in history if e.get("masked")]
    assert all("speaker" not in e and "words" not in e for e in missing)
    expected = word if position == 1 else "" if position == 0 else "West"
    assert heard == ([expected + "."] * 3 if expected else []), history
    assert len(missing) == {0: 6, 1: 3, -1: 3, 2: 0}[position], history
    before = json.loads((args.out / "day.json").read_bytes())
    if position in (0, 1):
        args.replay = True
        await play(args)
        assert before == json.loads((args.out / "day.json").read_bytes())
    await asyncio.to_thread(
        subprocess.run, ["node", "tests/day-audience.mjs", args.out], check=True
    )
    return control.seen, heard


async def compare(root):
    for position in [0, -1, 1, 2]:
        a, b = [await trial(root, position, word) for word in ["East", "Left"]]
        assert [tick for tick, _ in a[0]] == [0, 60, 120]
        assert a[0][0] == b[0][0]
        assert (a[0] == b[0]) == (position != 1)
        print("Listening", position, a[1], b[1], flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path)
    out = p.parse_args().output
    with tempfile.TemporaryDirectory() as d:
        if out:
            out.mkdir(exist_ok=False)
        asyncio.run(compare((out or Path(d)).absolute()))
