"""Revisit a nameless spot from one person's remembered picture."""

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
from host.day import play
from host.model import fingerprint
from host.social_cases import Script
from tests.perspective_replay import side


class Controller(Script):
    def __init__(self):
        super().__init__()
        self.old = None
        self.trace = []
        self.which = None

    def record(self, name, seat, serial, packet):
        action = words = None
        if seat == 0:
            assert not packet["personal"]["places"]
            self.trace.append((packet["tick"], fingerprint(packet)))
            if serial == 1:
                self.old = packet["images"][-1]["frame"]
                action = {
                    "action": "sequence",
                    "sequence": [
                        {"action": "walk", "left": -1.25, "forward": 0},
                        {"action": "walk", "left": -1.2, "forward": 0.15},
                    ],
                }
            elif serial == 2:
                if not packet["reads"]:
                    return 200, {"read": {"inspect_memory": [f"frame:{self.old}"]}}
                (recalled,) = [im for im in packet["images"] if im["frame"] == self.old]
                assert not any(t["frame"] == self.old for t in packet["targets"])
                self.which = side(recalled)
                if self.which != "right":
                    action = {"action": "walk", "retrace": self.old}
        elif serial == 1:
            words = "Blue thread."
        answer = finish(action=action, speech=words, delay=6)
        answer["finish"].update(belief=None, face=None, head=None)
        return 280, answer


async def visit(root, hidden, offset):
    path = Path("tests/fixtures")
    layout = json.loads((path / "workroom.json").read_text())
    layout["places"] = {}
    layout["stations"][1].update(yaw=math.pi)
    layout["room"]["items"][0]["location"]["at"]["x"] += offset
    if hidden:
        layout["room"]["panels"].append(
            {"x": 13, "y": 0, "z": -9.75, "width": 3, "height": 2, "depth": 0.08, "loss": 4}
        )
    residents = json.loads((path / "workers.json").read_text())
    residents[0]["knownPlaces"] = []
    (root / "room.json").write_text(json.dumps(layout))
    (root / "people.json").write_text(json.dumps(residents))
    args = SimpleNamespace(
        setting=root / "room.json",
        cast=root / "people.json",
        out=root / f"return-{hidden}-{offset}",
        live=False,
        replay=False,
        people=2,
        turns=2,
        seconds=8,
        limit=7,
        speed=1,
        interval=6,
    )
    control = Controller()
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    tape = args.out / "day.json"
    before = json.loads(tape.read_bytes())
    assert before["usage"]["retries"] == 0
    assert [t["speech"]["text"] for t in before["turns"] if t.get("speech")] == ["Blue thread."]
    p = before["frames"][-1]["people"][0]
    error = math.hypot(p["x"] - 13, p["z"] + 9.2)
    turns = [t for t in before["turns"] if not t["seat"]]
    print(
        hidden,
        offset,
        control.which,
        error,
        [(t["tick"], t["result"], t["action"]) for t in turns],
        flush=True,
    )
    assert len(control.trace) == 3 and len(turns) == 2
    assert control.which == (None if hidden else ("left" if offset < 0 else "right"))
    assert any(
        math.hypot(f["people"][0]["x"] - 13, f["people"][0]["z"] + 9.2) > 1.55
        for f in before["frames"]
    )
    if control.which == "right":
        assert error > 1.55
    else:
        assert error < 0.1
        assert any(
            e.get("picture", "").startswith("data:image/png") and e["tick"] == 0
            for e in turns[-1]["focus"]
        )
        assert abs(abs(p["yaw"]) - math.pi) < 0.04 and abs(p["gaze"]["pitch"] - 0.45) < 0.03
    args.replay = True
    await play(args)
    assert before == json.loads(tape.read_bytes())
    await asyncio.to_thread(subprocess.run, ["node", "tests/day-replay.mjs", args.out], check=True)
    return control.trace


async def main(root):
    for hidden in (False, True):
        left = await visit(root, hidden, -0.16)
        right = await visit(root, hidden, 0.16)
        assert [t for t, _ in left] == [t for t, _ in right]
        assert (left == right) == hidden


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    out = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if out:
            out.mkdir(exist_ok=False)
        asyncio.run(main(out or Path(tmp)))
