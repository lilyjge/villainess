"""Demonstrate smaller recordings and a full, checksum-verified reconstruction."""

import argparse
import asyncio
import hashlib
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from host.character import signature
from host.day import play
from host.usage import report


def hashes(root, names):
    result = []
    for name in names:
        with (root / name).open("rb") as source:
            result.append(hashlib.file_digest(source, "sha256").hexdigest())
    return result


async def check(root, seconds):
    args = SimpleNamespace(
        out=root,
        cast=Path("src/day/qing.json"),
        live=False,
        replay=False,
        compact=True,
        people=5,
        turns=25,
        seconds=seconds,
        speed=0.75,
        interval=5,
        limit=130,
    )
    await play(args)
    names = ["run.sqlite3", "archives/day.json", "day.json"]
    before = hashes(root, names)
    short = report(root)
    assert short["bytes"]["history"] == 0
    print(
        "Compact",
        short["bytes"],
        short["exposures"],
        "images",
        short["attempts"],
        "recorded replies",
        flush=True,
    )
    # Replay from the compact files alone. A compact verification must not install new files.
    args.replay = True
    await play(args)
    assert report(root) == short and before == hashes(root, names)
    args.compact = False
    await play(args)
    full = report(root)
    assert full["bytes"]["history"] > 0 and before == hashes(root, names)
    with closing(
        sqlite3.connect((root / "run.sqlite3").resolve().as_uri() + "?mode=ro", uri=True)
    ) as db:
        expected = json.loads(
            db.execute("SELECT summary FROM trials WHERE trial='day'").fetchone()[0]
        )["private"]
    assert len(expected) == args.people
    installed = []
    for i, key in enumerate(expected):
        path = root / "private" / f"day-{i}.sqlite3"
        with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
            assert signature(db) == key
        installed.append(path)
    print("Full", full["bytes"], "with", len(expected), "matching histories", flush=True)
    print(
        "Retained MB",
        sum(short["bytes"].values()) / 1e6,
        "of",
        sum(full["bytes"].values()) / 1e6,
        flush=True,
    )
    # A request to keep an archive small must not touch any installed originals.
    latter = hashes(root, installed)
    args.compact = True
    await play(args)
    assert (
        report(root) == full and before == hashes(root, names) and latter == hashes(root, installed)
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--seconds", type=int, default=11)
    a = parser.parse_args()
    with TemporaryDirectory() as tmp:
        if a.output:
            a.output.mkdir(exist_ok=False)
        asyncio.run(check((a.output or Path(tmp)).resolve(), a.seconds))
