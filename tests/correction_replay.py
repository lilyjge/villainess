"""The same private aim, two opposite shifts and a visually masked pair."""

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
from tests.writing_replay import center, surface


class Control(Script):
    def __init__(self, shift):
        super().__init__()
        self.shift = shift
        self.views = []
        self.choice = None
        self.heard = set()

    def record(self, name, seat, serial, packet):
        action = line = None
        image = max(packet["images"], key=lambda frame: frame["tick"])
        if not seat and serial == 1:
            line = "Here."
            action = {
                "action": "slide",
                "frame": image["frame"],
                "hand": "right",
                "uv": center(image),
                "shift": [self.shift, 0],
            }
        if seat:
            self.views.append((packet["tick"], fingerprint(packet), fingerprint(packet["images"])))
            self.heard.update(
                (p["tick"], p["words"]) for p in packet.get("dialogue", []) if p.get("words")
            )
            # Commit on the first picture, before either direction is visible.
            # Never supply a later aim, even if a fresh turn opens.
            if serial == 1 and len(surface(image)[3]) > 100:
                self.choice = action = {
                    "action": "reach",
                    "frame": image["frame"],
                    "hand": "right",
                    "uv": center(image),
                }
        reply = finish(action=action, speech=line, delay=2)
        reply["finish"].update(face=None, belief=None, head=None)
        return (1700 if seat else 100), reply


async def run(root, shift, screen):
    fixtures = Path("tests/fixtures")
    layout = json.loads((fixtures / "workroom.json").read_bytes())
    room = layout["room"]
    for station, side in zip(layout["stations"], (-1, 1), strict=True):
        station.update(
            x=13 + side * 0.123, z=-10.3 - side * 0.54, gaze={"yaw": -0.21, "pitch": 0.83}
        )
    room["items"][0].update(width=0.115, depth=0.083, height=0.016, color=0x26C130)
    room["items"][0]["location"]["at"]["z"] = -10.3
    if screen:
        room["panels"].append(
            {"x": 13, "z": -10.45, "y": 0, "width": 3, "depth": 0.02, "height": 2.28, "loss": 0}
        )
    path = root / "room.json"
    path.write_text(json.dumps(layout))
    script = Control(shift)
    args = SimpleNamespace(
        out=root / f"slide-{shift}-{screen}",
        setting=path,
        cast=fixtures / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=3,
        seconds=8,
        limit=12,
        speed=1,
        interval=2.5,
        compact=True,
    )
    day, effects = await recorded(args, script)
    shifts = [e for e in effects if e["kind"] == "shift"]
    transfers = [(e["tick"], e["to"]["owner"]) for e in effects if e["kind"] == "transfer"]
    poses = day["frames"]
    adjusted = [s["tick"] for s in poses if (s["people"][1].get("active") or {}).get("correction")]
    print(
        shift,
        screen,
        script.choice,
        script.heard,
        [t for t, *_ in script.views],
        len(shifts),
        transfers,
        adjusted,
        flush=True,
    )
    assert len(shifts) == 40
    assert len(script.views) == 3
    assert len(script.heard) == 1
    assert bool(script.choice) == (not screen)
    assert bool(adjusted) == (not screen)
    assert transfers == ([] if screen else [(175, "b")])
    return script


async def main(root):
    words = None
    for screen in (False, True):
        left = await run(root, -0.18, screen)
        right = await run(root, 0.18, screen)
        assert left.choice == right.choice
        words = words or left.heard
        assert words == left.heard == right.heard
        assert left.views[0] == right.views[0]
        assert [t for t, *_ in left.views] == [t for t, *_ in right.views]
        assert (left.views == right.views) == screen
        assert ([rgb for _, _, rgb in left.views] == [rgb for _, _, rgb in right.views]) == screen


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    output = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if output:
            output.mkdir(exist_ok=False)
        asyncio.run(main(output or Path(tmp)))
