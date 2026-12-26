"""A change in vantage point can reveal a previously hidden speaker."""

import argparse
import asyncio
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from host.court import finish
from host.model import fingerprint
from host.social_cases import Script
from tests.cargo_replay import recorded
from tests.writing_replay import surface


class LookAround(Script):
    def __init__(self):
        super().__init__()
        self.inputs = []
        self.green = []
        self.words = set()

    def record(self, name, seat, serial, packet):
        motion = line = None
        if seat:
            if serial == 1:
                line = "Here."
        else:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            view = max(packet["images"], key=lambda i: i["tick"])
            self.green.append(len(surface(view)[3]))
            self.words.update(
                (c["tick"], c["words"]) for c in packet.get("dialogue", []) if c.get("words")
            )
            if serial == 1:
                motion = {
                    "action": "sequence",
                    "sequence": [
                        {"action": "step", "left": 0.94, "forward": 0},
                        {"action": "step", "left": 0, "forward": -0.18},
                    ],
                }
            elif serial == 3 and self.green[-1] > 20:
                motion = {"action": "step", "left": -0.25, "forward": 0.12}
        response = finish(action=motion, speech=line, delay=1)
        response["finish"].update(head=None, face=None, belief=None)
        return 180, response


async def run(root, narrow, green):
    fixtures = Path("tests/fixtures")
    layout = json.loads((fixtures / "low.json").read_text())
    a, b = layout["stations"]
    a["gaze"]["pitch"] = 0.17
    b.update(x=0, z=2.35, yaw=math.pi, fabric=0x20F837 if green else 0xAC2BC4)
    panel = {
        "x": 0,
        "z": 0.86,
        "y": 0,
        "width": 0.66 if narrow else 4,
        "depth": 0.06,
        "height": 2.6,
        "loss": 1,
    }
    layout["room"].update(tables=[], items=[], panels=[panel])
    path = root / "scene.json"
    path.write_text(json.dumps(layout))
    args = SimpleNamespace(
        out=root / f"trial-{narrow}-{green}",
        setting=path,
        cast=fixtures / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=4,
        seconds=11,
        limit=14,
        speed=1,
        interval=3,
        compact=True,
    )
    script = LookAround()
    tape, effects = await recorded(args, script)
    track = [f["people"][0] for f in tape["frames"]]
    last = track[-1]
    seen = narrow and green
    print(
        narrow,
        green,
        [t for t, _ in script.inputs],
        script.green,
        script.words,
        last["x"],
        last["z"],
        flush=True,
    )
    assert not any(e["kind"] == "fail" for e in effects)
    assert all(abs(p["yaw"]) < 1e-7 for p in track)
    assert len(script.inputs) == 4 and script.green[0] == 0
    assert (script.green[2] > 20) == seen
    assert any(math.isclose(p["x"], 0.94) and math.isclose(p["z"], -0.18) for p in track)
    assert math.isclose(last["x"], 0.69 if seen else 0.94)
    assert math.isclose(last["z"], -0.06 if seen else -0.18)
    return script


async def main(root):
    for narrow in [True, False]:
        first = await run(root, narrow, True)
        other = await run(root, narrow, False)
        assert first.words and first.words == other.words
        assert first.inputs[0] == other.inputs[0]
        assert (first.inputs == other.inputs) == (not narrow)
        assert (first.inputs[2] != other.inputs[2]) == narrow


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    target = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if target:
            target.mkdir(exist_ok=False)
        asyncio.run(main(target or Path(tmp)))
