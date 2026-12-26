"""Watch a small moving patch using only pictures and reply through the normal host."""

import argparse
import asyncio
import base64
import json
import subprocess
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from PIL import Image

from host.court import finish
from host.day import play
from host.social_cases import Script


def center(im):
    with Image.open(BytesIO(base64.b64decode(im["png"].split(",")[1]))) as image:
        r, g, b = np.array(image.convert("RGB"), dtype=int).transpose(2, 0, 1)
        y, x = np.nonzero(g > np.maximum(r, b) + 28)
        assert x.size > 20
        return [
            (float(np.median(x)) + 0.5) / image.width,
            (float(np.median(y)) + 0.5) / image.height,
        ]


class Control(Script):
    def __init__(self, direction):
        super().__init__()
        self.direction = direction
        self.trace = []

    def record(self, name, seat, serial, packet):
        action = None
        im = max(packet["images"], key=lambda p: p["tick"])
        if serial == 1:
            action = {"action": "watch", "frame": im["frame"], "uv": center(im)}
            if seat:
                action.update(action="slide", hand="right", shift=[self.direction * 0.32, 0])
        if not seat:
            self.trace.append(
                (
                    packet["tick"],
                    packet["personal"].get("tracking"),
                    packet["personal"].get("gazeDegrees"),
                    center(im),
                )
            )
        reply = finish(action=action, delay=2)
        reply["finish"].update(belief=None, face=None, head=None)
        return (1100 if seat else 350), reply


async def run(root, sign):
    path = Path("tests/fixtures")
    layout = json.loads((path / "workroom.json").read_text())
    layout["stations"][1].update(
        x=13, z=-10.85, yaw=0, gaze={"yaw": 0, "pitch": 0.8}, fabric=0xFFBABA
    )
    layout["room"]["items"][0]["location"]["at"].update(z=-10.36, x=13 - sign * 0.16)
    where = root / "layout.json"
    where.write_text(json.dumps(layout))
    args = SimpleNamespace(
        out=root / f"track-{sign}",
        setting=where,
        cast=path / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=5,
        seconds=9,
        limit=10,
        speed=1,
        interval=2,
    )
    control = Control(sign)
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    tape = args.out / "day.json"
    before = json.loads(tape.read_bytes())
    print(
        sign,
        control.trace,
        [(t["action"], t["result"]) for t in before["turns"][:2]],
        len(before["frames"]),
        flush=True,
    )
    assert abs(before["frames"][-1]["items"][0]["location"]["at"]["x"] - (13 + sign * 0.16)) < 1e-5
    args.replay = True
    await play(args)
    assert before == json.loads(tape.read_bytes())
    await asyncio.to_thread(subprocess.run, ["node", "tests/day-replay.mjs", args.out], check=True)
    return control.trace


async def main(root):
    for sign in [-1, 1]:
        rows = await run(root, sign)
        assert [t for t, *_ in rows] == [0, 120, 240, 360, 480]
        assert [r[1] for r in rows] == [None, "following", "following", "following", "finished"]
        assert sign * rows[1][2]["yaw"] > 5 and sign * rows[2][2]["yaw"] < -5
        assert all(abs(uv[0] - 0.5) < 0.02 for *_, uv in rows[1:])


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path)
    out = p.parse_args().output
    with TemporaryDirectory() as tmp:
        if out:
            out.mkdir(exist_ok=False)
        asyncio.run(main(out or Path(tmp)))
