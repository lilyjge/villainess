"""A tossed object meets a loaded support or an intervening screen."""

import argparse
import asyncio
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from host.court import finish
from host.model import fingerprint
from host.social_cases import Script
from tests.cargo_replay import recorded
from tests.writing_replay import surface


class Toss(Script):
    def __init__(self):
        super().__init__()
        self.inputs = []
        self.colour = []
        self.sounds = []
        self.pressure = []

    def record(self, name, seat, serial, packet):
        action = line = None
        view = max(packet["images"], key=lambda p: p["tick"])
        if seat:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            self.colour.append(len(surface(view)[3]))
            if serial == 2:
                action = {"action": "release", "side": "right", "power": 1}
                line = "Here."
        else:
            if serial == 1:
                action = {
                    "action": "reach",
                    "hand": "right",
                    "frame": view["frame"],
                    "uv": [0.592, 0.607],
                }
            for cue in packet.get("sensations", []):
                if cue.get("sound") == "knock":
                    self.sounds.append(cue)
                if cue.get("sense") == "touch":
                    self.pressure.append(cue)
        response = finish(action=action, delay=1, speech=line)
        response["finish"].update(head=None, belief=None, face=None)
        return 100, response


async def trial(root, screen, green):
    fixtures = Path("tests/fixtures")
    scene = json.loads((fixtures / "carry.json").read_text())
    scene["stations"][1]["x"] = 0.255
    room = scene["room"]
    room["items"][1].update(
        color=0x26C130 if green else 0x8733CD, width=0.075, depth=0.075, height=0.1, friction=0.42
    )
    room["items"].append(
        {
            "id": "incoming",
            "label": "sample",
            "width": 0.047,
            "depth": 0.047,
            "height": 0.047,
            "grip": 0.032,
            "color": 0x9F7944,
            "kg": 0.115,
            "location": {"owner": "b", "hand": "right"},
        }
    )
    if screen:
        room["panels"].append(
            {"x": 0, "z": -0.10, "y": 1.017, "width": 2.2, "depth": 0.032, "height": 1.8, "loss": 1}
        )
    path = root / "layout.json"
    path.write_text(json.dumps(scene))
    args = SimpleNamespace(
        out=root / f"screen-{screen}-{green}",
        setting=path,
        cast=fixtures / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=3,
        seconds=8,
        interval=3,
        speed=1,
        limit=12,
        compact=True,
    )
    control = Toss()
    tape, events = await recorded(args, control)
    transfers = [
        (e["tick"], e["item"], e.get("release")) for e in events if e["kind"] == "transfer"
    ]
    fails = [e["why"] for e in events if e["kind"] == "fail"]
    print(
        screen,
        green,
        control.colour,
        transfers,
        fails,
        len(control.sounds),
        control.pressure[-3:],
        flush=True,
    )
    assert not fails
    assert [(e[1], e[2]) for e in transfers[:3]] == [
        ("board", None),
        ("sample", None),
        ("incoming", "toss"),
    ]
    assert any(e[2] == "slip" for e in transfers) == (not screen)
    assert (max(control.colour) > 50) == (green and not screen)
    assert any("pressure on my right hand" in e["text"] for e in control.pressure) == (not screen)
    assert control.sounds
    assert all("item" not in e and "actor" not in e for e in control.sounds)
    if not screen:
        assert transfers[-1][1:] == ("incoming", None)
        assert "loadOffset" in tape["frames"][-1]["items"][2]["location"]
    assert [turn["speech"]["text"] for turn in tape["turns"] if turn.get("speech")] == ["Here."]
    return control


async def main(root):
    for screen in (False, True):
        a = await trial(root, screen, True)
        b = await trial(root, screen, False)
        assert (a.inputs == b.inputs) == screen
        assert len(a.inputs) == len(b.inputs) == 3
        assert a.sounds == b.sounds and a.pressure == b.pressure


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    target = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if target:
            target.mkdir(exist_ok=False)
        asyncio.run(main(target or Path(tmp)))
