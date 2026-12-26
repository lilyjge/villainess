"""Silent two-gate control. A reader distinguishes two ink strokes from her own pixels."""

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
from host.model import fingerprint
from host.social_cases import Script


def surface(im):
    # Saturation separates the sample from a similarly hued sleeve.
    with Image.open(BytesIO(base64.b64decode(im["png"].split(",")[1]))) as picture:
        r, g, b = np.array(picture.convert("RGB"), dtype=int).transpose(2, 0, 1)
    rows, cols = np.nonzero(g > np.maximum(r, b) + 78)
    return r, g, b, rows, cols


def center(im):
    r, _, _, rows, cols = surface(im)
    assert len(rows) > 100
    return [
        (float(np.median(cols)) + 0.5) / r.shape[1],
        (float(np.median(rows)) + 0.5) / r.shape[0],
    ]


def read_stroke(im):
    # The only input is the current private picture. Measure blue pigment
    # in the interior of a green surface. This is a two-shape control.
    r, g, b, rows, cols = surface(im)
    if rows.size < 100:
        return None
    y, x = np.nonzero(b > np.maximum(r, g) + 38)
    inside = (abs(x - np.median(cols)) < np.ptp(cols) * 0.28) & (
        abs(y - np.median(rows)) < np.ptp(rows) * 0.33
    )
    if inside.sum() < 4:
        return None
    return "left" if np.ptp(x[inside]) > np.ptp(y[inside]) else "right"


class Control(Script):
    def __init__(self, mark):
        super().__init__()
        self.mark = mark
        self.inputs = []
        self.picked = None
        self.ticks = []

    def record(self, name, seat, serial, packet):
        im = max(packet["images"], key=lambda a: a["tick"])
        action = None
        if seat == 0 and serial == 1:
            action = {
                "text": self.mark,
                "size": 0.05,
                "hand": "right",
                "frame": im["frame"],
                "uv": center(im),
                "action": "write",
            }
        if seat == 1:
            self.inputs.append(fingerprint(packet))
            self.ticks.append(packet["tick"])
            if serial == 2:
                if not packet["reads"]:
                    return 100, {"read": {"observe": True}}
                self.picked = read_stroke(im)
                if self.picked:
                    action = {"hand": self.picked, "action": "point"}
        answer = finish(action=action, delay=4)
        answer["finish"].update(face=None, belief=None, head=None)
        return 100, answer


async def run(root, mark, screen):
    fixtures = Path("tests/fixtures")
    layout = json.loads((fixtures / "lettering.json").read_text())
    if screen:
        layout["room"]["panels"].append(
            {"x": 13, "y": 0, "z": -10.55, "height": 2.5, "depth": 0.016, "width": 2, "loss": 30}
        )
    setting = root / "room.json"
    setting.write_text(json.dumps(layout))
    args = SimpleNamespace(
        out=root / f"ink-{screen}-{ord(mark)}",
        setting=setting,
        cast=fixtures / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=2,
        seconds=7,
        limit=7,
        speed=1,
        interval=4,
    )
    control = Control(mark)
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    before = (args.out / "day.json").read_bytes()
    data = json.loads(before)
    marks = data["frames"][-1]["items"][0]["marks"]
    print(screen, mark, control.ticks, control.picked, marks, flush=True)
    assert [m["char"] for m in marks] == [mark]
    picked = [a["action"]["hand"] for a in data["turns"] if a["seat"] == 1 and a.get("action")]
    assert picked == ([] if screen else ["left" if mark == "一" else "right"])
    args.replay = True
    await play(args)
    assert (args.out / "day.json").read_bytes() == before
    await asyncio.to_thread(subprocess.run, ["node", "tests/day-replay.mjs", args.out], check=True)
    return control.inputs


async def main(root):
    for screen in (False, True):
        left = await run(root, "一", screen)
        right = await run(root, "丨", screen)
        assert left[0] == right[0] and (left == right) == screen


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    output = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if output:
            output.mkdir(exist_ok=False)
        asyncio.run(main(output or Path(tmp)))
