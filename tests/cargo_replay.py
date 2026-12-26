"""A receiver uses only the picture of an offered load. Change its hue, then cover it."""

import argparse
import asyncio
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from host.court import finish
from host.day import play
from host.model import fingerprint
from host.social_cases import Script
from tests.writing_replay import center, surface


class Handoff(Script):
    def __init__(self):
        super().__init__()
        self.inputs = []
        self.aim = None

    def record(self, name, seat, serial, packet):
        action = None
        line = None
        current = max(packet["images"], key=lambda image: image["tick"])
        if seat == 0:
            if serial == 1:
                # A recorded pick on the near edge of the board in this image.
                action = {
                    "action": "reach",
                    "hand": "right",
                    "frame": current["frame"],
                    "uv": [0.592, 0.607],
                }
            if serial == 2:
                action = {
                    "action": "offer",
                    "hand": "right",
                    "extend": [-0.123, 1.22, 0.5],
                    "holdSeconds": 6,
                }
                line = "Here."
        else:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            if serial == 3:
                *_, rows, _cols = surface(current)
                if len(rows) > 100:
                    self.aim = center(current)
                    action = {
                        "action": "accept",
                        "hand": "right",
                        "frame": current["frame"],
                        "uv": self.aim,
                    }
        response = finish(action=action, delay=1, speech=line)
        response["finish"].update(face=None, belief=None, head=None)
        return 100, response


async def bench(root, green, screen, script, turns=3, loss=33):
    fixtures = Path("tests/fixtures")
    setting = json.loads((fixtures / "carry.json").read_text())
    room = setting["room"]
    room["items"][1]["color"] = 0x26C130 if green else 0x8733CD
    if screen:
        room["panels"].append(
            {
                "x": 0,
                "z": -0.174,
                "y": 1.017,
                "width": 2.2,
                "depth": 0.032,
                "height": 1.8,
                "loss": loss,
                "finish": "lattice",
            }
        )
    path = root / "room.json"
    path.write_text(json.dumps(setting))
    args = SimpleNamespace(
        out=root / f"carry-{green}-{screen}",
        setting=path,
        cast=fixtures / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=turns,
        seconds=(turns * 5 + 3) // 2,
        limit=turns * 4,
        speed=1,
        interval=2.5,
        compact=True,
    )
    return await recorded(args, script)


async def recorded(args, script):
    with patch("host.day.Rehearsal", return_value=script):
        await play(args)
    before = (args.out / "day.json").read_bytes()
    data = json.loads(before)
    effects = json.loads((args.out / "archives/day.json").read_bytes())["effects"]
    args.replay = True
    await play(args)
    assert (args.out / "day.json").read_bytes() == before
    await asyncio.to_thread(subprocess.run, ["node", "tests/day-replay.mjs", args.out], check=True)
    return data, effects


async def run(root, green, screen):
    handoff = Handoff()
    data, effects = await bench(root, green, screen, handoff)
    changes = [(e["tick"], e["item"], e.get("via")) for e in effects if e["kind"] == "transfer"]
    failures = [e for e in effects if e["kind"] == "fail"]
    ends = [i["location"] for i in data["frames"][-1]["items"]]
    print(
        screen,
        green,
        handoff.aim,
        [t for t, _ in handoff.inputs],
        changes,
        ends,
        failures,
        flush=True,
    )
    accept = green and not screen
    assert len(handoff.inputs) == 3 and bool(handoff.aim) == accept and not failures
    assert len(changes) == 2 + int(accept)
    assert changes[0][0] == changes[1][0] and changes[1][2] == "board"
    assert ends[0] == {"owner": "a", "hand": "right"}
    assert ends[1]["owner"] == ("b" if accept else "a")
    assert ("loadOffset" in ends[1]) != accept
    return handoff.inputs


async def main(root):
    for covered in (False, True):
        a = await run(root, True, covered)
        b = await run(root, False, covered)
        assert (a == b) == covered


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    output = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if output:
            output.mkdir(exist_ok=False)
        asyncio.run(main(output or Path(tmp)))
