"""A missed motion, a compound request and an independent observer at the bench."""

import argparse
import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory

from host.court import finish
from host.model import fingerprint
from host.social_cases import Script
from tests.cargo_replay import bench
from tests.writing_replay import surface


class Control(Script):
    def __init__(self):
        super().__init__()
        self.inputs = []
        self.images = []
        self.saw_green = False
        self.heard = set()
        self.predictions = []

    def record(self, name, seat, serial, packet):
        action = line = None
        current = max(packet["images"], key=lambda image: image["tick"])
        if seat == 0:
            self.predictions.append(
                (packet["tick"], packet["self"]["hands"], packet.get("handPrediction"))
            )
            # Voluntarily try with an empty hand at the start. Then take the
            # same exposed edge, switch, and change back in a new movement.
            if serial in (1, 4):
                action = {"action": "switch", "fromHand": "left"}
            if serial == 2:
                reach = {
                    "action": "reach",
                    "frame": current["frame"],
                    "uv": [0.592, 0.607],
                    "hand": "right",
                }
                change = {"action": "switch", "fromHand": "right"}
                action = {"action": "sequence", "sequence": [reach, change]}
                line = "Here."
        else:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            self.images.append(fingerprint(packet["images"]))
            assert "handPrediction" not in packet
            assert set(packet["self"]["hands"].values()) == {"empty"}
            self.heard.update(
                (part["tick"], part["words"])
                for part in packet.get("dialogue", [])
                if part.get("words")
            )
            # A control choice only from this side's pixels. Wait until the
            # last turn to keep all non-visual stimuli the same.
            self.saw_green |= len(surface(current)[3]) > 100
            if serial == 5 and self.saw_green:
                action = {"action": "point", "hand": "right"}

        response = finish(action=action, delay=1, speech=line)
        response["finish"].update(face=None, belief=None, head=None)
        return 100, response


async def run(root, green, screen):
    control = Control()
    # An optically opaque screen with zero acoustic loss isolates visibility.
    data, effects = await bench(root, green, screen, control, turns=5, loss=0)
    changes = [(e["tick"], e["item"], e["to"]["hand"]) for e in effects if e["kind"] == "transfer"]
    failures = [e["why"] for e in effects if e["kind"] == "fail"]
    print(
        "covered",
        screen,
        "green",
        green,
        "grips",
        changes[::2],
        "saw green",
        control.saw_green,
        "heard",
        control.heard,
        flush=True,
    )
    assert len(control.inputs) == len(control.predictions) == 5
    assert failures == ["empty hand"]
    assert len(changes) == 6
    for i, hand in zip((0, 2, 4), ("right", "left", "right"), strict=True):
        t = changes[i][0]
        assert changes[i : i + 2] == [(t, "board", hand), (t, "sample", hand)]
    assert all(i["location"]["hand"] == "right" for i in data["frames"][-1]["items"])
    assert len(control.heard) == 1 and next(iter(control.heard))[1] == "Here."
    assert control.saw_green == (green and not screen)
    assert [p and p["comparison"] for _, _, p in control.predictions] == [
        None,
        "unexpected",
        "pending",
        "consistent",
        "consistent",
    ]
    return control


async def main(root):
    words = None
    for screen in (False, True):
        first = await run(root, True, screen)
        second = await run(root, False, screen)
        assert [t for t, _ in first.inputs] == [t for t, _ in second.inputs]
        words = words or first.heard
        assert first.heard == second.heard == words
        assert first.predictions == second.predictions
        assert (first.images == second.images) == screen
        assert (first.inputs == second.inputs) == screen


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    output = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if output:
            output.mkdir(exist_ok=False)
        asyncio.run(main(output or Path(tmp)))
