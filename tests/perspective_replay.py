"""Recorded, image-dependent controls exercise privacy through a full day host."""

import asyncio
import base64
import io
import json
import math
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from PIL import Image

from host.court import finish
from host.day import play
from host.model import fingerprint
from host.social_cases import Script
from tests.test_perspective import guess


def side(image):
    # Test instrument only. Find the green patch in the middle of this
    # camera's field. No physical label, scene data or depth is available.
    data = base64.b64decode(image["png"].split(",")[1])
    with Image.open(io.BytesIO(data)) as im:
        span = im.width // 2
        box = im.crop((span // 2, im.height // 2, span + span // 2, int(im.height * 0.69))).convert(
            "RGB"
        )
        pixels = []
        for y in range(box.height):
            for x in range(box.width):
                r, g, b = box.getpixel((x, y))
                if g > max(r, b) + 28:
                    pixels.append(x)
        if len(pixels) < 30:
            return None
        return "left" if sum(pixels) / len(pixels) < span / 2 else "right"


class Control(Script):
    def __init__(self):
        super().__init__()
        self.packets = [[], []]

    def record(self, name, seat, serial, packet):
        self.packets[seat].append((packet["tick"], fingerprint(packet)))
        statement = None
        belief = None
        if seat:
            assert not packet["beliefs"] and not packet["mayRevise"]
            statement = {1: "I saw it.", 2: "I guessed."}.get(serial)
        elif serial == 1:
            if not packet["reads"]:
                return 150, {"read": {"observe": True}}
            view = packet["images"][-1]
            assert (view["width"], view["height"]) == (896, 560)
            assert [t["frame"] for t in packet["targets"]] == [view["frame"]]
            direction = side(view)
            if direction:
                belief = guess(
                    "Someone might have seen the sample on my " + direction + ".",
                    f"frame:{view['frame']}",
                )
        else:
            # Reconsider the initial report only after hearing the correction.
            correction = next((v for v in packet["dialogue"] if "guessed" in v["words"]), None)
            if "belief:1" in packet["mayRevise"] and correction:
                belief = guess(
                    "My inference about the sample was hasty.",
                    correction["ref"],
                    "withdrawn",
                    "belief:1",
                )
        reply = finish(speech=statement, delay=2)
        reply["finish"]["belief"] = belief
        reply["finish"].update(face=None, head=None)
        return 600, reply


async def trial(root, hidden, offset):
    layout = json.loads(Path("tests/fixtures/workroom.json").read_text())
    layout["stations"][1]["yaw"] = math.pi
    layout["places"]["Bench"]["z"] = -9.25
    layout["room"]["items"][0]["location"]["at"]["x"] += offset
    if hidden:
        layout["room"]["panels"].append(
            {"x": 13, "y": 0, "z": -9.75, "width": 2.5, "height": 2, "depth": 0.08, "loss": 4}
        )
    path = root / "setting.json"
    path.write_text(json.dumps(layout))
    control = Control()
    args = SimpleNamespace(
        out=root / f"{hidden}-{offset}",
        setting=path,
        cast=Path("tests/fixtures/workers.json"),
        live=False,
        replay=False,
        people=2,
        turns=6,
        seconds=11,
        limit=13,
        speed=1,
        interval=2,
    )
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    tape = args.out / "day.json"
    before = json.loads(tape.read_bytes())
    assert before["usage"]["model"] == "recorded"
    answers = [t for t in before["turns"] if t["seat"] == 0]
    assert all(t["result"]["status"] == "finished" for t in before["turns"])
    assert {w.get("words") for t in answers for w in t["dialogue"]} >= {"I saw it.", "I guessed."}
    assert answers[0]["image"]["width"] == 896
    assert all(t["image"]["width"] == 448 for t in before["turns"] if t != answers[0])
    beliefs = [t["belief"] for t in answers if t.get("belief")]
    if hidden:
        assert not beliefs
    else:
        a, b = beliefs
        assert a["origin"]["kind"] == "sight" and ("left" if offset < 0 else "right") in a["claim"]
        assert b["origin"]["kind"] == "hearing"
        assert b["confidence"] == "withdrawn" and b["revises"] == a["ref"]
        assert any(e["kind"] == "belief" for t in answers for e in t["focus"])
        assert all(e["kind"] != "belief" for e in answers[-1]["focus"])
    args.replay = True
    await play(args)
    assert json.loads(tape.read_bytes()) == before
    return control.packets


async def main(root):
    for hidden in (False, True):
        a, b = [await trial(root, hidden, dx) for dx in (-0.23, 0.23)]
        assert a[1] == b[1]
        assert [t for t, _ in a[0]] == [t for t, _ in b[0]]
        assert (a[0] == b[0]) == hidden
        print("Hidden", hidden, "complete requests compared", [len(entries) for entries in a])


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        asyncio.run(main(Path(directory)))
