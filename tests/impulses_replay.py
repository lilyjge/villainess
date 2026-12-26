"""Drive loose objects through a leased first-person picture, then repeat out of sight."""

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


class Control(Script):
    def __init__(self):
        super().__init__()
        self.inputs = []
        self.images = []
        self.visible = False
        self.heard = set()
        self.impacts = []
        self.aim = None
        self.predictions = []

    def record(self, name, seat, serial, packet):
        action = line = None
        current = max(packet["images"], key=lambda image: image["tick"])
        if not seat:
            self.predictions.append(packet.get("handPrediction"))
            if serial == 1:
                # Record the pixel once from the moving resident's image
                # and reuse it unchanged in all four conditions.
                self.aim = [0.50335, 0.57321]
                action = {
                    "action": "sequence",
                    "sequence": [
                        {
                            "limb": "foot",
                            "side": "right",
                            "power": 0.11,
                            "frame": current["frame"],
                            "uv": self.aim,
                            "action": "strike",
                        },
                        {"side": "left", "power": 0, "action": "release"},
                    ],
                }
                line = "Here."
        else:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            self.images.append(fingerprint(packet["images"]))
            self.heard.update(
                (c["tick"], c["words"]) for c in packet.get("dialogue", []) if c.get("words")
            )
            self.impacts.extend(
                x for x in packet.get("sensations", []) if x.get("sound") == "knock"
            )
            # The test response depends only on visible colour. This branch
            # cannot change any earlier image, cue or opening time.
            self.visible |= len(surface(current)[3]) > 25
            if serial == 3 and self.visible:
                action = {"action": "point", "hand": "right"}
        response = finish(action=action, delay=1, speech=line)
        response["finish"].update(face=None, belief=None, head=None)
        return 100, response


async def run(root, visible, screen):
    fixtures = Path("tests/fixtures")
    setting = json.loads((fixtures / "carry.json").read_text())
    room = setting["room"]
    room["tables"] = []
    board, sample = room["items"]
    board["location"] = {"owner": "a", "hand": "left"}
    sample["location"] = {"at": {"x": 0.12, "y": 0, "z": 0}}
    sample["color"] = 0x26C130 if visible else 0x8733CD
    a, b = setting["stations"]
    setting["places"]["Far side"].update(x=0.1, z=-1.4)
    a.update(x=0, z=0.43, gaze={"pitch": 1.29, "yaw": -0.3})
    b.update(x=0.10, z=-1.4, gaze={"pitch": 0.8, "yaw": 0.01})
    if screen:
        room["panels"].append(
            {
                "x": 0,
                "z": -0.72,
                "y": 0,
                "width": 3,
                "depth": 0.04,
                "height": 2.5,
                "loss": 0,
                "finish": "lattice",
            }
        )
    path = root / "room.json"
    path.write_text(json.dumps(setting))
    args = SimpleNamespace(
        out=root / f"trial-{visible}-{screen}",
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
    script = Control()
    data, effects = await recorded(args, script)
    impacts = [e for e in effects if e["kind"] == "impact"]
    items = data["frames"][-1]["items"]
    print(
        "screen",
        screen,
        "green",
        visible,
        "aim",
        script.aim,
        "saw",
        script.visible,
        "strikes",
        [(e["tick"], e["item"]) for e in impacts],
        "motion",
        [i["location"] for i in items],
        "heard",
        script.heard,
        "noises",
        len(script.impacts),
        "feedback",
        [p and p["comparison"] for p in script.predictions],
        flush=True,
    )
    assert len(script.inputs) == 3 and len(script.predictions) == 3
    assert script.visible == (visible and not screen)
    assert [(e["actor"], e["item"]) for e in impacts if e["actor"]] == [("a", "sample")]
    assert any(e["item"] == "board" and not e["actor"] for e in impacts)
    assert len([e for e in effects if e["kind"] == "transfer" and e.get("release") == "drop"]) == 1
    assert items[0]["location"]["at"]["y"] == 0
    assert items[1]["location"]["at"]["z"] < -0.02
    assert any(
        p and p["expected"] == "empty" and p["comparison"] == "consistent"
        for p in script.predictions
    )
    return script


async def main(root):
    for screen in (False, True):
        a = await run(root, True, screen)
        b = await run(root, False, screen)
        assert [t for t, _ in a.inputs] == [t for t, _ in b.inputs]
        assert a.heard == b.heard and {w for _, w in a.heard} == {"Here."}
        assert a.impacts and a.impacts == b.impacts
        assert all("item" not in e and "actor" not in e and "at" not in e for e in a.impacts)
        assert (a.images == b.images) == screen
        assert (a.inputs == b.inputs) == screen


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    output = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if output:
            output.mkdir(exist_ok=False)
        asyncio.run(main(output or Path(tmp)))
