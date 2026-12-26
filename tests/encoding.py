"""Compare two local sessions, including every private exposure and decision input."""

import argparse
import asyncio
import base64
import io
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from PIL import Image

from host.day import play, setup
from host.usage import report


def open_db(path):
    return closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True))


def same_pixels(one, two):
    with Image.open(io.BytesIO(one)) as a, Image.open(io.BytesIO(two)) as b:
        assert a.size == b.size and a.convert("RGBA").tobytes() == b.convert("RGBA").tobytes()


def compare(a, b):
    first, second = (json.loads((d / "day.json").read_bytes()) for d in (a, b))
    assert first["frames"] == second["frames"]
    assert first["usage"]["model"] == second["usage"]["model"] == "recorded"
    frames = calls = saved = raw = 0
    for seat in range(len(first["cast"])):
        item = f"private/day-{seat}.sqlite3"
        with open_db(a / item) as x, open_db(b / item) as y:
            query = """SELECT ref,kind,tick,history.data,pictures.data FROM history
                 LEFT JOIN pictures USING(digest) ORDER BY history.rowid"""
            for old, new in zip(x.execute(query), y.execute(query), strict=True):
                assert old[:4] == new[:4]
                if old[1] == "sight":
                    same_pixels(old[4], new[4])
                    frames += 1
                    raw += len(old[4])
                    saved += len(new[4])
    with open_db(a / "run.sqlite3") as x, open_db(b / "run.sqlite3") as y:
        query = "SELECT step,job,answer,packet FROM decisions ORDER BY step,job"
        for old, new in zip(x.execute(query), y.execute(query), strict=True):
            assert old[:3] == new[:3]
            old_p, new_p = json.loads(old[3]), json.loads(new[3])
            for u, v in zip(old_p["images"], new_p["images"], strict=True):
                same_pixels(*(base64.b64decode(im.pop("png").split(",")[1]) for im in (u, v)))
            assert old_p == new_p
            calls += 1
    assert frames and calls and saved < raw
    print(f"{frames} matching exposures, {calls} matching requests and decisions")
    print(f"PNG bytes {raw:,} -> {saved:,} ({100 * (raw - saved) / raw:.1f}% smaller)")
    for label, d in zip(["Canvas", "RGB"], [a, b], strict=True):
        stats = report(d)
        print(label, stats["bytes"], "total", sum(stats["bytes"].values()))


async def paired(root):
    outputs = []
    for rgb in (False, True):
        args = SimpleNamespace(
            out=root / str(rgb),
            cast=Path("src/day/qing.json"),
            live=False,
            replay=False,
            people=5,
            turns=4,
            seconds=19,
            limit=25,
            speed=0.75,
            interval=4,
        )
        spec = setup(args)
        spec["schedule"]["rgbPNG"] = rgb
        with patch("host.day.setup", return_value=spec):
            await play(args)
        outputs.append(args.out)
    compare(*outputs)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--recordings", nargs=2, type=Path)
    args = parser.parse_args()
    if args.recordings:
        compare(*args.recordings)
    else:
        with TemporaryDirectory() as directory:
            asyncio.run(paired(Path(directory)))
