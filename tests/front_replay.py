"""Hold the words and acoustic path fixed. Vary the visible orientation."""

import argparse
import asyncio
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from host.day import play
from host.model import fingerprint
from tests.glimpse_replay import Encounter


async def measure(root, degrees, screen):
    fixtures = Path("tests/fixtures")
    layout = json.loads((fixtures / "workroom.json").read_text())
    layout["room"].update(tables=[], items=[])
    layout["stations"][0].update(
        x=13, z=-8, yaw=math.pi + math.radians(degrees), gaze={"yaw": 0, "pitch": 0.06}
    )
    layout["stations"][1].update(x=13, z=-10, yaw=0, gaze={"yaw": 0, "pitch": 0.05})
    if screen:
        layout["room"]["panels"].append(
            {"x": 13, "y": 0, "z": -9, "width": 5, "height": 2.5, "depth": 0.03, "loss": 1}
        )
    name = f"orientation-{degrees}-{screen}"
    setting = root / (name + ".json")
    setting.write_text(json.dumps(layout))
    args = SimpleNamespace(
        out=root / name,
        setting=setting,
        cast=fixtures / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=2,
        seconds=4,
        speed=1,
        interval=3,
        limit=4,
    )
    controller = Encounter(None)
    with patch("host.day.Rehearsal", return_value=controller):
        await play(args)
    first, last = controller.reports
    assert [first["tick"], last["tick"]] == [0, 180]
    assert not first["personal"].get("possibleFrontalView")
    cue = last["personal"].get("possibleFrontalView")
    assert [s["words"] for s in last["sensations"] if s.get("words")] == ["Good morning."]
    tape = args.out / "day.json"
    before = json.loads(tape.read_bytes())
    turn = [t for t in before["turns"] if t["seat"] == 1][-1]
    assert turn["image"] == last["images"][-1] and turn.get("possibleFrontalView") == cue
    if screen or degrees:
        assert cue is None
    else:
        assert cue and cue["where"] == "ahead" and 90 <= cue["tick"] <= 180
        args.replay = True
        await play(args)
        assert before == json.loads(tape.read_bytes())
    print(name, cue, last["targets"], flush=True)
    return fingerprint(controller.reports), fingerprint(
        [(p["tick"], p["targets"], p["sensations"]) for p in controller.reports]
    )


async def main(root):
    root.mkdir(exist_ok=True)
    for screen in (False, True):
        pairs = [await measure(root, yaw, screen) for yaw in (0, 90, 180)]
        assert len({p[0] for p in pairs}) == (1 if screen else 3)
        assert len({p[1] for p in pairs}) == 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path)
    with TemporaryDirectory() as tmp:
        asyncio.run(main(parser.parse_args().out or Path(tmp)))
