"""Compare admissions on an uninterrupted walk with the same recorded delays."""

import argparse
import asyncio
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from host.court import finish
from host.day import play, setup
from host.social_cases import Script


class Control(Script):
    def __init__(self, reminder):
        super().__init__()
        self.openings = []
        self.reminder = reminder

    def record(self, name, seat, serial, packet):
        self.openings.append(
            (packet["tick"], packet["triggers"], packet["self"]["activity"], len(packet["images"]))
        )
        action = {"action": "walk", "place": "North hall desk"} if serial == 1 else None
        answer = finish(action=action, delay=self.reminder if serial == 1 else None)
        answer["finish"].update(belief=None, face=None, head=None)
        return 3600, answer


async def run(root, predict, reminder=None):
    args = SimpleNamespace(
        cast=Path("src/day/court.json"),
        out=root / ("hall-" + str(predict) + "-" + str(reminder)),
        live=False,
        replay=False,
        people=1,
        turns=10,
        seconds=32,
        speed=0.75,
        limit=14,
        interval=4,
        compact=True,
    )
    config = setup(args)
    if not predict:
        del config["schedule"]["predictMotion"]
    control = Control(reminder)
    with (
        patch("host.day.Rehearsal", return_value=control),
        patch("host.day.setup", return_value=config),
    ):
        await play(args)
    archive = json.loads((args.out / "archives/day.json").read_bytes())
    print(predict, "reminder", reminder, control.openings, flush=True)
    fails = [e for e in archive["effects"] if e["kind"] in ("fail", "gap")]
    assert not fails, fails
    args.replay = True
    await play(args)
    check = await asyncio.create_subprocess_exec("node", "tests/day-replay.mjs", str(args.out))
    assert await check.wait() == 0
    return control.openings, archive["effects"]


async def main(root):
    original, a = await run(root, False)
    predicted, b = await run(root, True)
    reminded, c = await run(root, True, 5)
    assert a == b == c
    assert len(original) > len(predicted)
    assert [what for _, what, _, _ in predicted] == [["initial"], ["progress"]]
    assert sum(n for *_, n in predicted) == 2
    assert reminded[1] == (470, ["reminder"], "walk", 1)
    assert reminded[:1] + reminded[2:] == predicted


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    target = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if target:
            target.mkdir(exist_ok=False)
        asyncio.run(main(target or Path(tmp)))
