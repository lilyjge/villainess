"""A walk selected by a colour, with a delayed reply and a screen control."""

import argparse
import asyncio
import base64
import json
import math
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


def patch_center(image):
    with Image.open(BytesIO(base64.b64decode(image["png"].split(",")[1]))) as pic:
        r, g, b = np.array(pic.convert("RGB"), dtype=int).transpose(2, 0, 1)
        y, x = np.nonzero(g > np.maximum(r, b) + 17)
        if x.size > 20:
            return [
                (float(np.median(x)) + 0.5) / pic.width,
                (float(np.percentile(y, 34)) + 0.5) / pic.height,
            ]


class Control(Script):
    def __init__(self, sign, load, beside=False):
        super().__init__()
        self.sign = sign
        self.load = load
        self.beside = beside
        self.inputs = []
        self.status = []

    def record(self, name, seat, serial, packet):
        action = speech = None
        picture = max(packet["images"], key=lambda i: i["tick"])
        if not seat:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            self.status.append(packet["personal"].get("tracking"))
        if serial == 1:
            if seat:
                speech = "This way."
                if self.load:
                    action = {
                        "action": "slide",
                        "hand": "right",
                        "shift": [0.32 * self.sign, 0],
                        "frame": picture["frame"],
                        "uv": patch_center(picture),
                    }
                else:
                    if self.beside:
                        action = {"action": "walk", "left": 0, "forward": 8.5}
                    else:
                        action = {"action": "walk", "left": self.sign * 2.35, "forward": 4.65}
            elif uv := patch_center(picture):
                action = {
                    "action": "follow",
                    "gap": "beside" if self.beside else (0.96 if self.load else 1.35),
                    "frame": picture["frame"],
                    "uv": uv,
                }
        reply = finish(action=action, speech=speech, delay=3)
        reply["finish"].update(belief=None, face=None, head=None)
        return (100 if seat else 400 if self.load or self.beside else 3000), reply


async def run(root, sign, mode):
    path = Path("tests/fixtures")
    layout = json.loads((path / "workroom.json").read_text())
    room = layout["room"]
    room["floor"]["far"] = -21
    room["panels"] = []
    listener, walker = layout["stations"]
    listener.update(z=-8.27, gaze={"yaw": 0, "pitch": 0.13})
    if mode == "object":
        listener["gaze"]["pitch"] = 0.25
        room["items"][0]["location"]["at"].update(z=-10.36, x=13 - sign * 0.16)
        walker.update(x=13, z=-10.85, yaw=0, gaze={"yaw": 0, "pitch": 0.8}, fabric=0xFFBABA)
    else:
        room.update(tables=[], items=[])
        walker.update(x=13, z=-10.8, yaw=math.pi, fabric=0x30FB39)
        layout["places"]["Bench"]["z"] = -9.03
        if mode == "beside":
            listener.update(x=13 + sign * 0.38, z=-9.31)
        if mode == "hidden":
            room["panels"].append(
                {
                    "x": 13,
                    "z": -9.62,
                    "width": 7.8,
                    "depth": 0.08,
                    "y": 0,
                    "height": 3.4,
                    "loss": 65,
                }
            )
    where = root / "layout.json"
    where.write_text(json.dumps(layout))
    args = SimpleNamespace(
        out=root / f"follow-{mode}-{sign}",
        cast=path / "workers.json",
        setting=where,
        live=False,
        replay=False,
        people=2,
        turns=6,
        seconds=17,
        limit=18,
        speed=1,
        interval=3,
    )
    control = Control(sign, mode == "object", mode == "beside")
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    tape = args.out / "day.json"
    before = json.loads(tape.read_bytes())
    frames = before["frames"]
    a, b = frames[-1]["people"]
    print(
        mode,
        sign,
        [t for t, _ in control.inputs],
        control.status,
        (a["x"], a["z"]),
        (b["x"], b["z"]),
        flush=True,
    )
    assert not any(
        e["kind"] in ("fail", "gap")
        for e in json.loads((args.out / "archives/day.json").read_bytes())["effects"]
    )
    assert [turn["speech"]["text"] for turn in before["turns"] if turn.get("speech")] == [
        "This way."
    ]
    if mode == "hidden":
        assert a["x"] == listener["x"] and a["z"] == listener["z"]
        assert not any(control.status)
    else:
        assert "following" in control.status
        assert all(
            math.hypot(p["x"] - q["x"], p["z"] - q["z"]) >= 0.65
            for p, q in (f["people"] for f in frames)
        )
        if mode == "object":
            assert abs(frames[-1]["items"][0]["location"]["at"]["x"] - (13 + sign * 0.16)) < 1e-5
            assert a["z"] < listener["z"] - 0.65
        elif mode == "beside":
            assert any(
                p["active"] and p["active"].get("alignment")
                for p in (f["people"][0] for f in frames)
            )
            assert (a["x"] - b["x"]) * sign > 0.68 and abs(a["z"] - b["z"]) < 0.78
        else:
            assert (13 - a["x"]) * sign > 0.9
            assert 1.2 < math.hypot(a["x"] - b["x"], a["z"] - b["z"]) < 1.72
    args.replay = True
    await play(args)
    assert before == json.loads(tape.read_bytes())
    await asyncio.to_thread(
        subprocess.run, ["node", "tests/day-replay.mjs", str(args.out)], check=True
    )
    return control.inputs


async def check(root):
    root.mkdir(parents=True, exist_ok=True)
    for mode in ["beside", "walking", "object", "hidden"]:
        a = await run(root, 1, mode)
        b = await run(root, -1, mode)
        assert (a == b) == (mode == "hidden")
    print("Observers received identical inputs behind the opaque sound barrier.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    with TemporaryDirectory() as tmp:
        asyncio.run(check(args.out or Path(tmp)))
