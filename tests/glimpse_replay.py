"""Brief motion between decisions, using unmodified private pictures and the ordinary host."""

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


class Encounter(Script):
    def __init__(self, axis):
        super().__init__()
        self.axis = axis
        self.reports = []

    def record(self, name, seat, serial, packet):
        if seat:
            self.reports.append(packet)
        onset = not seat and serial == 1
        reply = finish(speech="Good morning." if onset else None, delay=3)
        head = {"axis": self.axis, "degrees": 16, "cycles": 1} if onset and self.axis else None
        reply["finish"].update(head=head, face=None, belief=None)
        return 0, reply


async def run(root, axis, depth, covered=False, retain=True, motion=False):
    fixtures = Path("tests/fixtures")
    layout = json.loads((fixtures / "workroom.json").read_text())
    layout["room"].update(tables=[], items=[])
    layout["stations"][0].update(x=13, z=-8, yaw=math.pi, gaze={"yaw": 0, "pitch": 0.03})
    layout["stations"][1].update(x=13, z=-8 - depth, yaw=0, gaze={"yaw": 0, "pitch": 0.02})
    if covered:
        layout["room"]["panels"].append(
            {
                "x": 13,
                "z": -8 - depth / 2,
                "y": 0,
                "width": 6,
                "depth": 0.08,
                "height": 2.4,
                "loss": 3,
            }
        )
    path = root / "room.json"
    path.write_text(json.dumps(layout))
    args = SimpleNamespace(
        out=root / (("motion-" if motion else "") + f"{axis}-{depth}-{covered}-{retain}"),
        cast=fixtures / "workers.json",
        live=False,
        replay=False,
        setting=path,
        people=2,
        turns=2,
        seconds=4,
        speed=1,
        interval=3,
        limit=4,
    )
    controller = Encounter(axis)
    config = setup(args)
    if not retain:
        config["schedule"]["glimpses"] = False
    # Keep the brightness-only control isolated from directional comparison.
    config["schedule"]["briefMotion"] = motion
    with (
        patch("host.day.Rehearsal", return_value=controller),
        patch("host.day.setup", return_value=config),
    ):
        await play(args)
    first, later = controller.reports
    assert [first["tick"], later["tick"]] == [0, 180]
    assert [c.get("words") for c in later["sensations"] if c.get("words")] == ["Good morning."]
    images = later["images"]
    assert images[-1]["tick"] == 180
    assert later["targets"] == [{"frame": images[-1]["frame"], "coordinates": "uv from top left"}]
    cue = later["personal"].get("briefMotion")
    print(args.out.name, [i["tick"] for i in images], later["triggers"], cue, flush=True)
    assert len(images) == (2 if axis and retain and not covered else 1)
    tape = args.out / "day.json"
    before = json.loads(tape.read_bytes())
    last = [t for t in before["turns"] if t["seat"] == 1][-1]
    assert last["image"] == images[-1]
    assert last.get("briefMotion") == cue
    assert before["usage"]["attempts"] == 4
    if len(images) == 2:
        assert 0 < images[0]["tick"] < 55
        assert last["earlierImage"] == images[0]
        assert "change" in later["triggers"]
        assert f"frame:{images[0]['frame']}" in later["availableSources"]
    else:
        assert "earlierImage" not in last
    if retain and axis == "pitch" and depth == 1.3 and not covered:
        args.replay = True
        await play(args)
        assert before == json.loads(tape.read_bytes())
        await asyncio.to_thread(
            subprocess.run, ["node", "tests/day-replay.mjs", str(args.out)], check=True
        )
    return (
        fingerprint(controller.reports),
        fingerprint([first, later | {"images": images[-1:]}]),
        cue,
    )


async def main(root):
    for depth in [1.3, 2.4]:
        a, b = [await run(root, axis, depth) for axis in ("pitch", "yaw")]
        assert a[0] != b[0]
        if depth == 1.3:
            assert a[1] == b[1]
    for covered, retain in ((True, True), (False, False)):
        a, b = [await run(root, axis, 1.3, covered, retain) for axis in ("pitch", "yaw")]
        assert a == b
    await run(root, None, 1.3)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    target = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if target:
            target.mkdir(exist_ok=False)
        asyncio.run(main(target or Path(tmp)))
