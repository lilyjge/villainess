"""Simulated speech behind the listener. Exercise the full local host and offscreen eyes."""

import argparse
import asyncio
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from host.court import finish
from host.day import play
from host.model import fingerprint
from host.social_cases import Script


class Control(Script):
    def __init__(self, title):
        super().__init__()
        self.title = title
        self.inputs = []
        self.cues = []
        self.heard = []

    def record(self, name, seat, serial, packet):
        if not seat:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            if cue := packet["personal"].get("possibleAddress"):
                self.cues.append((packet["tick"], cue))
            self.heard += [w["words"] for w in packet["dialogue"] if w.get("words")]
            assert "callWords" not in packet["personal"]
        reply = finish(speech=self.title if seat == 1 and serial == 1 else None, delay=1)
        reply["finish"].update(belief=None, face=None, head=None)
        return 100, reply


async def trial(root, hidden, title, listen=True):
    fixtures = Path("tests/fixtures")
    layout = json.loads((fixtures / "workroom.json").read_bytes())
    roles = json.loads((fixtures / "workers.json").read_bytes())
    if listen:
        roles[0]["callWords"] = ["Senior clerk"]
    layout["stations"][0]["gaze"]["pitch"] = 0.08
    layout["stations"][1].update(x=13, z=-7.53, yaw=3.14159)
    if hidden:
        layout["room"]["panels"].append(
            {"x": 13, "y": 0, "z": -8.3, "width": 6, "depth": 0.08, "height": 3.1, "loss": 65}
        )
    path = root / "setting.json"
    cast = root / "cast.json"
    path.write_text(json.dumps(layout))
    cast.write_text(json.dumps(roles))
    args = SimpleNamespace(
        cast=cast,
        setting=path,
        out=root / f"call-{hidden}-{len(title)}-{listen}",
        live=False,
        replay=False,
        people=2,
        turns=5,
        seconds=6,
        speed=1,
        limit=16,
        interval=1,
    )
    control = Control(title)
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    print(
        hidden,
        title,
        listen,
        control.cues,
        [t for t, _ in control.inputs],
        control.heard,
        flush=True,
    )
    tape = json.loads((args.out / "day.json").read_bytes())
    assert [
        (turn["opened"], turn["possibleAddress"])
        for turn in tape["turns"]
        if "possibleAddress" in turn
    ] == control.cues
    if not hidden and listen and "clerk" in title:
        args.replay = True
        await play(args)
        await asyncio.to_thread(
            subprocess.run, ["node", "tests/day-replay.mjs", str(args.out)], check=True
        )
    return control


async def check(root):
    root.mkdir(parents=True, exist_ok=True)
    call, other = "Senior clerk!", "Senior worker!"
    heard = await trial(root, False, call)
    assert len(heard.cues) == 1 and all(
        0 < c["heardAt"] <= t and c["bearing"] == "behind" for t, c in heard.cues
    )
    for control in [await trial(root, False, other), await trial(root, False, call, False)]:
        assert control.inputs[0] == heard.inputs[0] and control.inputs != heard.inputs
        assert not control.cues
    a = await trial(root, True, call)
    b = await trial(root, True, other)
    c = await trial(root, True, call, False)
    assert not a.cues and not a.heard
    assert len(a.inputs) >= 3 and a.inputs == b.inputs == c.inputs
    print(
        "Complete listener inputs agree behind the screen, including words, images, timing and targets."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path)
    options = parser.parse_args()
    with TemporaryDirectory() as tmp:
        asyncio.run(check(options.out or Path(tmp)))
