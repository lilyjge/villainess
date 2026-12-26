"""View the same screen with lower or higher eyes. Change only the hidden person."""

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


class Observe(Script):
    def __init__(self, speaking):
        super().__init__()
        self.speaking = speaking
        self.inputs = []
        self.green = []
        self.words = set()
        self.body = []

    def record(self, name, seat, serial, packet):
        line = "Here." if self.speaking and seat and serial == 1 else None
        motion = None
        if not seat:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            view = max(packet["images"], key=lambda i: i["tick"])
            self.green.append(len(surface(view)[3]))
            self.body.append(packet["self"].get("dimensions"))
            self.words.update(
                (c["tick"], c["words"]) for c in packet.get("dialogue", []) if c.get("words")
            )
            if serial == 2 and self.green[-1] > 16:
                motion = {"action": "bow", "lowerEyes": True}
        response = finish(action=motion, speech=line, delay=1)
        response["finish"].update(head=None, face=None, belief=None)
        return 180, response


async def run(root, eye, green, speaking=True):
    fixtures = Path("tests/fixtures")
    layout = json.loads((fixtures / "low.json").read_text())
    a, b = layout["stations"]
    a["gaze"]["pitch"] = 0.13
    b.update(x=0, z=2.35, yaw=math.pi, fabric=0x20F837 if green else 0xAC2BC4)
    panel = {
        "x": 0,
        "z": 0.76,
        "y": 0,
        "width": 4,
        "depth": 0.06,
        "height": 1.6 if speaking else 2.6,
        "loss": 1,
    }
    layout["room"].update(tables=[], items=[], panels=[panel])
    path = root / "scene.json"
    path.write_text(json.dumps(layout))
    people = json.loads((fixtures / "workers.json").read_text())
    people[0]["bodyScale"] = eye
    if not speaking:
        people[1]["bodyScale"] = 0.91 if green else 1.09
    cast = root / "cast.json"
    cast.write_text(json.dumps(people))
    args = SimpleNamespace(
        out=root / f"trial-{eye}-{green}-{speaking}",
        setting=path,
        cast=cast,
        live=False,
        replay=False,
        people=2,
        turns=3,
        seconds=8,
        limit=12,
        speed=1,
        interval=3,
        compact=True,
    )
    script = Observe(speaking)
    tape, effects = await recorded(args, script)
    seen = eye > 1 and green and speaking
    print(
        eye,
        green,
        [t for t, _ in script.inputs],
        script.green,
        script.words,
        script.body[0],
        flush=True,
    )
    assert not any(e["kind"] == "fail" for e in effects)
    assert len(script.inputs) == 3 and (script.green[0] > 16) == seen
    assert all(b["standingEyeCm"] == round(159.6 * eye) for b in script.body)
    assert (
        any(
            f["people"][0].get("active", {}).get("command", {}).get("action") == "bow"
            for f in tape["frames"]
            if f["people"][0].get("active")
        )
        == seen
    )
    return script


async def main(root):
    for eye, speaking in [(1.1, True), (0.9, True), (1, False)]:
        a = await run(root, eye, True, speaking)
        b = await run(root, eye, False, speaking)
        assert bool(a.words) == speaking and a.words == b.words
        assert (a.inputs == b.inputs) == (eye <= 1)


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        asyncio.run(main(Path(tmp)))
