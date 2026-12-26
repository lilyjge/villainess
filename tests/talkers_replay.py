"""Hold words and stations fixed. Vary who spoke, then block only the view."""

import argparse
import asyncio
import json
import math
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from host.court import finish
from host.day import play, setup
from host.model import fingerprint
from host.social_cases import Script


class Greeting(Script):
    def __init__(self, side):
        super().__init__()
        self.side = side
        self.checks = []

    def record(self, name, seat, serial, packet):
        if not seat:
            self.checks.append(packet)
        speak = seat == self.side and serial == 1
        reply = finish(speech="你好呀。" if speak else None, delay=1)
        reply["finish"].update(head=None, face=None, belief=None)
        return 0, reply


async def perform(root, side, hidden):
    fixtures = Path("tests/fixtures")
    room = json.loads((fixtures / "workroom.json").read_bytes())
    cast = json.loads((fixtures / "workers.json").read_bytes())
    cast.append(cast[1] | {"role": "Other"})
    room["room"].update(tables=[], items=[], panels=[])
    audience = room["stations"][0]
    audience.update(x=13, z=-8.35, yaw=math.pi, gaze={"yaw": 0, "pitch": 0})
    room["stations"].append(room["stations"][1] | {"id": "c", "voice": "third"})
    for i, sign in [(1, 1), (2, -1)]:
        yaw = sign * math.radians(26)
        room["stations"][i].update(
            x=13 - 2.6 * math.sin(yaw),
            z=-8.35 - 2.6 * math.cos(yaw),
            yaw=yaw,
            fabric=0x93CCEE if i == 1 else 0xEEBE93,
        )
    if hidden:
        room["room"]["panels"].append(
            {"x": 13, "z": -9.1, "y": 0, "width": 7.9, "depth": 0.07, "height": 2.64, "loss": 1}
        )
    location = root / "room.json"
    roles = root / "cast.json"
    location.write_text(json.dumps(room))
    roles.write_text(json.dumps(cast))
    args = SimpleNamespace(
        cast=roles,
        setting=location,
        out=root / f"speaker-{side}-{hidden}",
        seconds=4,
        interval=1,
        turns=4,
        limit=12,
        people=3,
        replay=False,
        live=False,
        speed=1,
    )
    controller = Greeting(side)
    config = setup(args)
    config["schedule"]["horizon"] = 240
    with (
        patch("host.day.Rehearsal", return_value=controller),
        patch("host.day.setup", return_value=config),
    ):
        await play(args)
    assert [p["tick"] for p in controller.checks] == [0, 60, 120, 180]
    second = controller.checks[1]
    assert [e["words"] for e in second["sensations"] if e.get("words")] == ["你好呀。"]
    data = args.out / "day.json"
    tape = json.loads(data.read_bytes())
    observer = next(f for f in tape["frames"] if f["tick"] == 60)["people"][0]
    print(args.out.name, math.degrees(observer["gaze"]["yaw"]), flush=True)
    if hidden:
        assert observer["gaze"]["yaw"] == 0
    else:
        assert abs(math.degrees(observer["gaze"]["yaw"]) - (26 if side == 1 else -26)) < 3
    if not hidden and side == 1:
        args.replay = True
        await play(args)
        assert json.loads(data.read_bytes()) == tape
        await asyncio.to_thread(
            subprocess.run, ["node", "tests/day-replay.mjs", str(args.out)], check=True
        )
    return [fingerprint(p) for p in controller.checks]


async def compare(root):
    for hidden in (False, True):
        first, second = [await perform(root, i, hidden) for i in [1, 2]]
        assert first[0] == second[0]
        assert (first == second) == hidden


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    out = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if out:
            out.mkdir(exist_ok=False)
        asyncio.run(compare(out or Path(tmp)))
