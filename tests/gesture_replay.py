"""Following a visible gesture can expose a previously unseen sample."""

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
from tests.writing_replay import center, surface


class Control(Script):
    def __init__(self, toward):
        super().__init__()
        self.toward = toward
        self.inputs = []
        self.seen = []

    def record(self, name, seat, serial, packet):
        latest = max(packet["images"], key=lambda i: i["tick"])
        action = None
        speech = None
        if seat == 0 and serial == 1:
            speech = "Here."
            action = {
                "pointAt": [0.795 if self.toward else 0.205, 0.55],
                "frame": latest["frame"],
                "hand": "left",
                "action": "point",
            }
        if seat == 1:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            *_, rows, _cols = surface(latest)
            if len(rows) > 100:
                self.seen.append(packet["tick"])
                if len(self.seen) == 1:
                    aim = {"frame": latest["frame"], "uv": center(latest)}
                    action = {
                        "action": "sequence",
                        "sequence": [
                            {**aim, "action": "approach", "shortOf": 0.52},
                            {**aim, "action": "reach", "hand": "right"},
                        ],
                    }
        reply = finish(action=action, speech=speech, delay=1)
        reply["finish"].update(belief=None, head=None, face=None)
        return 100, reply


async def run(root, toward, mode):
    fixtures = Path("tests/fixtures")
    layout = json.loads((fixtures / "workroom.json").read_bytes())
    layout["places"]["Bench"]["z"] = -9
    sender, receiver = layout["stations"]
    sender.update(x=13, z=-9, gaze={"yaw": 0, "pitch": 0.06})
    receiver.update(x=13, z=-11.35, gaze={"yaw": 0, "pitch": 0.09})
    room = layout["room"]
    room["tables"][0].update(x=15.6, z=-10.3, width=0.54, depth=0.45, height=1.18)
    room["items"][0].update(width=0.18, depth=0.17, height=0.17, color=0x23CD39)
    at = {"x": 15.6, "z": -10.3, "y": 1.18}
    room["items"][0]["location"]["at"] = at
    room["panels"] = [
        {"x": 13, "z": -14.87, "y": 0, "width": 7.8, "depth": 0.08, "height": 3.2, "loss": 5}
    ]
    if mode == "hidden":
        room["panels"].append(
            {"x": 13, "z": -10.04, "y": 0, "width": 7.8, "depth": 0.08, "height": 3.1, "loss": 3}
        )
    path = root / "setting.json"
    path.write_text(json.dumps(layout))
    args = SimpleNamespace(
        cast=fixtures / "workers.json",
        setting=path,
        out=root / f"joint-{mode}-{toward}",
        live=False,
        replay=False,
        people=2,
        turns=3,
        seconds=6,
        speed=1,
        limit=10,
        interval=1.5,
        compact=True,
    )
    control = Control(toward)
    config = setup(args)
    config["schedule"]["horizon"] = 370
    if mode == "without":
        del config["schedule"]["gestureLooks"]
    with (
        patch("host.day.Rehearsal", return_value=control),
        patch("host.day.setup", return_value=config),
    ):
        await play(args)
    data = args.out / "day.json"
    tape = json.loads(data.read_bytes())
    archive = json.loads((args.out / "archives/day.json").read_bytes())
    by_tick = {m["state"]["tick"]: m["state"]["people"][1] for m in archive["moments"]}
    assert not any(e["kind"] in ("fail", "gap") for e in archive["effects"])
    body = tape["frames"][-1]["people"][1]
    gap = math.hypot(at["x"] - body["x"], at["z"] - body["z"])
    yaw = math.degrees(by_tick[90]["gaze"]["yaw"])
    print(
        mode,
        toward,
        "seen",
        control.seen,
        "yaw",
        round(yaw, 2),
        "distance",
        round(gap, 3),
        flush=True,
    )
    assert [t for t, _ in control.inputs] == [0, 90, 180]
    assert (abs(yaw) > 35) == (mode == "visible")
    contacts = [e["tick"] for e in archive["effects"] if e["kind"] == "transfer"]
    if mode == "visible" and toward:
        assert len(contacts) == 1 and 260 < contacts[0] < 400
        assert tape["frames"][-1]["items"][0]["location"] == {"owner": "b", "hand": "right"}
        assert control.seen[0] == 90
        assert 0.5 < gap < 0.77
    else:
        assert not contacts and not control.seen and gap > 2.7
    args.replay = True
    await play(args)
    assert json.loads(data.read_bytes()) == tape
    await asyncio.to_thread(
        subprocess.run, ["node", "tests/day-replay.mjs", str(args.out)], check=True
    )
    return control.inputs


async def main(root):
    for mode in ("visible", "hidden", "without"):
        a = await run(root, True, mode)
        b = await run(root, False, mode)
        assert a[0] == b[0]
        assert (a == b) == (mode == "hidden")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    output = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if output:
            output.mkdir(exist_ok=False)
        asyncio.run(main(output or Path(tmp)))
