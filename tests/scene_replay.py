"""Checks from rendered private pictures, including inspected older views."""

import argparse
import asyncio
import base64
import io
import json
import math
import sqlite3
import tempfile
import time
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from PIL import Image

from host.court import finish
from host.day import play
from host.model import fingerprint
from host.scenes import Views
from host.social_cases import Script
from tests.perspective_replay import side


def first_patch(image):
    # A fixture controller locates the coloured patch in its own input.
    data = base64.b64decode(image["png"].split(",")[1])
    with Image.open(io.BytesIO(data)) as im:
        rgb = im.convert("RGB")
        points = []
        for y in range(int(im.height * 0.2), int(im.height * 0.78)):
            for x in range(int(im.width * 0.2), int(im.width * 0.8)):
                r, g, b = rgb.getpixel((x, y))
                if g > max(r, b) + 28:
                    points.append((x, y))
        assert len(points) > 20
        x, y = points[len(points) // 2]
        return [(x + 0.5) / im.width, (y + 0.5) / im.height]


class Control(Script):
    def __init__(self, move):
        super().__init__()
        self.packets = [[], []]
        self.recalled = []
        self.reads = []
        self.move = move
        self.current = []

    def record(self, name, seat, serial, packet):
        self.packets[seat].append((packet["tick"], fingerprint(packet)))
        action = words = thought = None
        sources = []
        if seat:
            if serial == 1:
                words = "Blue thread."
            if self.move and serial == 3:
                im = max(packet["images"], key=lambda x: x["tick"])
                action = {
                    "shift": [-0.32, 0],
                    "frame": im["frame"],
                    "uv": first_patch(im),
                    "hand": "right",
                    "action": "slide",
                }
        else:
            if serial in [2, 4]:
                action = {"degrees": 180, "action": "turn"}
            if serial == 5:
                action = {"yaw": 0, "pitch": math.degrees(0.45), "action": "look"}
            recalled = [c for c in packet["recalled"] if c["kind"] == "sight"]
            if recalled:
                (cue,) = recalled
                assert cue["tick"] < packet["tick"]
                if not packet["reads"]:
                    self.recalled.append((packet["tick"], packet["recalled"]))
                    return 150, {"read": {"inspect_memory": [cue["ref"]]}}
                (old,) = [im for im in packet["images"] if im["tick"] == cue["tick"]]
                assert [t["frame"] for t in packet["targets"]] == [
                    max(i["frame"] for i in packet["images"])
                ]
                self.reads.append(side(old))
                sources.append(cue["ref"])
                current = max(packet["images"], key=lambda x: x["tick"])
                self.current.append(side(current))
                if self.reads[-1]:
                    thought = "I remember green on the " + self.reads[-1] + "."
                    if self.current[-1] != self.reads[-1] and self.current[-1]:
                        thought += " I see it on the " + self.current[-1] + " now."
                        sources.append(f"frame:{current['frame']}")
        reply = finish(action=action, thought=thought, sources=sources, speech=words, delay=3)
        reply["finish"].update(belief=None, face=None, head=None)
        return (970 if seat else 420), reply


async def run(root, hidden, offset, move=False):
    path = Path("tests/fixtures")
    layout = json.loads((path / "workroom.json").read_text())
    layout["stations"][1]["yaw"] = math.pi
    layout["places"]["Bench"]["z"] = -9.25
    layout["room"]["items"][0]["location"]["at"]["x"] += offset
    if move:
        layout["stations"][1].update(
            x=13, z=-10.85, yaw=0, gaze={"yaw": 0, "pitch": 0.8}, fabric=0xFFBABA
        )
        layout["room"]["items"][0]["location"]["at"]["z"] = -10.36
    if hidden:
        layout["room"]["panels"].append(
            {"x": 13, "y": 0, "z": -9.75, "width": 2.5, "height": 2, "depth": 0.08, "loss": 4}
        )
    where = root / "layout.json"
    where.write_text(json.dumps(layout))
    args = SimpleNamespace(
        out=root / f"visit-{hidden}-{offset}",
        setting=where,
        cast=path / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=6,
        seconds=17,
        limit=15,
        speed=1,
        interval=3,
    )
    control = Control(move)
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    print(hidden, offset, control.reads, control.current, control.recalled, flush=True)
    tape = args.out / "day.json"
    before = json.loads(tape.read_bytes())
    assert all(t["result"]["status"] == "finished" for t in before["turns"])
    if move:
        assert abs(before["frames"][-1]["items"][0]["location"]["at"]["x"] - 12.84) < 0.00001
        assert control.current == ["left"]
    if not hidden:
        assert control.reads == ["left" if offset < 0 else "right"]
        assert any(
            e.get("words") == "Blue thread." and e["reason"] == "view"
            for _, mem in control.recalled
            for e in mem
        )
        assert any(e.get("picture") for t in before["turns"] for e in t.get("focus", []))
    else:
        assert not any(control.reads)
    args.replay = True
    await play(args)
    assert json.loads(tape.read_bytes()) == before
    return control.packets


async def trials(root):
    root.mkdir(parents=True, exist_ok=True)
    await run(root, False, 0.16, move=True)
    for hidden in [False, True]:
        a, b = [await run(root, hidden, x) for x in [-0.23, 0.23]]
        assert a[1] == b[1]
        assert [t for t, _ in a[0]] == [t for t, _ in b[0]]
        assert (a[0] == b[0]) == hidden
        print("Covered", hidden, "complete packets compared", [len(p) for p in a])


def measure(root):
    """No world state enters the matching operation. Read personal frames only."""
    cues = []
    times = []
    for path in sorted((root / "private").glob("day-*.sqlite3")):
        seat = int(path.stem.split("-")[-1])
        with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
            life = SimpleNamespace(db=db)
            index = Views()
            openings = db.execute(
                "SELECT json_extract(data,'$.opened') FROM history WHERE kind='output' ORDER BY tick,rowid"
            )
            for (now,) in openings:
                t = time.perf_counter()
                cue = index.recall(life, now)
                times.append(1000 * (time.perf_counter() - t))
                if cue:
                    cues.append({"seat": seat, "then": cue["tick"], "now": now})
    if not times:
        raise ValueError("Missing private history")
    return {
        "openings": len(times),
        "cues": cues,
        "meanMs": round(sum(times) / len(times), 1),
        "maxMs": round(max(times), 1),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--measure", type=Path)
    args = parser.parse_args()
    if args.measure:
        print(json.dumps(measure(args.measure)))
    else:
        with tempfile.TemporaryDirectory() as tmp:
            asyncio.run(trials(args.output or Path(tmp)))
