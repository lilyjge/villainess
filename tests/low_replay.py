"""A change of hue chooses the hand. Cover both samples and compare whole inputs."""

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


class Control(Script):
    def __init__(self):
        super().__init__()
        self.inputs = []
        self.choice = None

    def record(self, name, seat, serial, packet):
        attempt = None
        if seat == 0:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            if serial == 2:
                current = max(packet["images"], key=lambda a: a["tick"])
                *_, rows, _cols = surface(current)
                if len(rows) > 100:
                    u, v = center(current)
                    self.choice = "right" if u > 0.5 else "left"
                    # Use two visible points from this person's own exposure.
                    # The uncoloured space between the samples is bare paving.
                    aim = {"hand": self.choice, "frame": current["frame"]}
                    attempt = {
                        "action": "sequence",
                        "sequence": [
                            aim | {"action": "reach", "uv": [u, v]},
                            aim | {"action": "place", "uv": [0.5, v]},
                        ],
                    }
        answer = finish(
            action=attempt, delay=1, speech="I can wait." if seat == 1 and serial == 1 else None
        )
        answer["finish"].update(face=None, belief=None, head=None)
        return 100, answer


async def run(root, mirror, screen):
    fixtures = Path("tests/fixtures")
    layout = json.loads((fixtures / "low.json").read_text())
    items = layout["room"]["items"]
    if mirror:
        items[0]["color"], items[1]["color"] = items[1]["color"], items[0]["color"]
    if screen:
        layout["room"]["panels"].append(
            {"x": 0, "z": 0.35, "y": 0, "width": 2, "height": 2.2, "depth": 0.02, "loss": 20}
        )
    path = root / "room.json"
    path.write_text(json.dumps(layout))
    args = SimpleNamespace(
        out=root / f"low-{mirror}-{screen}",
        setting=path,
        cast=fixtures / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=3,
        seconds=8,
        limit=10,
        speed=1,
        interval=1,
    )
    control = Control()
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    before = (args.out / "day.json").read_bytes()
    data = json.loads(before)
    effects = json.loads((args.out / "archives/day.json").read_bytes())["effects"]
    changes = [e["tick"] for e in effects if e["kind"] == "transfer"]
    ends = [i["location"] for i in data["frames"][-1]["items"]]
    print(screen, mirror, control.choice, [t for t, _ in control.inputs], changes, ends, flush=True)
    assert len(control.inputs) == 3
    if screen:
        assert control.choice is None and not changes
    else:
        assert control.choice == ("left" if mirror else "right")
        assert len(changes) == 2 and changes[1] - changes[0] == 135
        i = int(mirror)
        assert ends[1 - i] == items[1 - i]["location"]
        assert abs(ends[i]["at"]["x"]) < 0.025 and ends[i]["at"]["y"] == 0
        assert any(p.get("bend", 0) > 0.5 for f in data["frames"] for p in f["people"])
    args.replay = True
    await play(args)
    assert (args.out / "day.json").read_bytes() == before
    await asyncio.to_thread(subprocess.run, ["node", "tests/day-replay.mjs", args.out], check=True)
    return control.inputs


async def main(root):
    for covered in (False, True):
        a = await run(root, False, covered)
        b = await run(root, True, covered)
        assert (a == b) == covered


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    output = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if output:
            output.mkdir(exist_ok=False)
        asyncio.run(main(output or Path(tmp)))
