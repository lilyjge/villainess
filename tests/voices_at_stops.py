"""Remember where speech was heard. Same words, different robe or acoustics."""

import argparse
import asyncio
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from host.court import finish
from host.day import play
from host.model import fingerprint
from host.social_cases import Script


class Control(Script):
    def __init__(self):
        super().__init__()
        self.inputs = []
        self.moves = []
        self.marks = []

    def record(self, name, seat, serial, packet):
        action = speech = None
        if seat:
            if serial == 1:
                speech = "Morning."
        else:
            self.inputs.append((packet["tick"], fingerprint(packet)))
            personal = packet["personal"]
            assert "socialPreference" not in personal
            self.marks.extend(s for s in personal.get("recentStops", []) if "heardSpeech" in s)
            if serial == 1:
                action = {"action": "walk", "place": "Centre"}
            elif (
                not self.moves
                and packet["tick"] >= 660
                and "Centre" in personal["nearby"]
                and (route := personal.get("localRoute"))
            ):
                self.moves.append(route)
                action = {"action": "walk", "place": route["place"]}
        result = finish(action=action, speech=speech, delay=3)
        result["finish"].update(head=None, face=None, belief=None)
        return (1300 if seat else 3630 if serial == 1 else 160), result


async def trial(root, preference, wall, colour):
    base = Path("tests/fixtures")
    setting = json.loads((base / "low.json").read_text())
    room = setting["room"]
    room.update(tables=[], items=[])
    room["floor"]["right"] = 6
    a, b = setting["stations"]
    a["gaze"]["pitch"] = 0.08
    b.update(x=0, z=2.07, yaw=math.pi, fabric=colour)
    if wall:
        room["panels"].append(
            {"x": 0, "z": 1, "y": 0, "width": 7, "depth": 0.06, "height": 3.1, "loss": wall}
        )
    setting["places"] = {
        name: {"x": x, "z": 0, "yaw": 0}
        for name, x in (("First", 0), ("Centre", 2.3), ("Other", 4.6))
    }
    residents = json.loads((base / "workers.json").read_text())
    residents[0].update(
        knownPlaces=list(setting["places"]), familiar=[1], socialPreference=preference
    )
    layout = root / "layout.json"
    layout.write_text(json.dumps(setting))
    cast = root / "people.json"
    cast.write_text(json.dumps(residents))
    args = SimpleNamespace(
        out=root / f"{preference}-{wall}-{colour}",
        cast=cast,
        setting=layout,
        live=False,
        replay=False,
        people=2,
        turns=8,
        seconds=19,
        limit=18,
        speed=1,
        interval=3,
        compact=True,
    )
    control = Control()
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    tape = json.loads((args.out / "day.json").read_bytes())
    print(
        preference,
        wall,
        colour,
        [t for t, _ in control.inputs],
        control.marks[:1],
        control.moves,
        "end",
        tape["frames"][-1]["people"][0]["x"],
        flush=True,
    )
    assert [turn["speech"]["text"] for turn in tape["turns"] if turn.get("speech")] == ["Morning."]
    assert bool(control.marks) == (wall < 60)
    for s in control.marks:
        assert s["place"] == "First" and s["heardSpeech"]["speaker"] == "Worker"
        assert s["heardSpeech"]["tick"] <= s["tick"]
    assert len(control.moves) == 1
    returning = wall < 60 and preference == "company"
    assert control.moves[0]["place"] == ("First" if returning else "Other")
    assert abs(tape["frames"][-1]["people"][0]["x"] - (0 if returning else 4.6)) < 0.01
    if returning:
        assert control.moves[0]["reason"] == "company"
        assert any(turn.get("routeReason") == "company" for turn in tape["turns"])
    assert not any(
        turn.get("recentStops") and any("heardSpeech" in s for s in turn["recentStops"])
        for turn in tape["turns"]
        if turn["seat"] == 1
    )
    args.replay = True
    await play(args)
    check = await asyncio.create_subprocess_exec("node", "tests/day-replay.mjs", str(args.out))
    assert await check.wait() == 0
    assert json.loads((args.out / "day.json").read_bytes()) == tape
    return control.inputs, control.moves[0]


async def main(root):
    for wall in [0, 1, 62]:
        a, route = await trial(root, "company", wall, 0x30FB39)
        b, same = await trial(root, "company", wall, 0xA33FAC)
        assert (a == b) == bool(wall)
        assert route == same
    await trial(root, "quiet", 1, 0x30FB39)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    target = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if target:
            target.mkdir(exist_ok=False)
        asyncio.run(main(target or Path(tmp)))
