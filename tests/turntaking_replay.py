"""Test the same reply over live local channels, with and without a partition."""

import argparse
import asyncio
import json
import subprocess
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from host.court import finish
from host.day import play
from host.model import fingerprint
from host.social_cases import Script

REPLY = "I see."


class Speakers(Script):
    def __init__(self, other):
        super().__init__()
        self.other = other
        self.packets = []

    def record(self, name, seat, serial, packet):
        speech = action = None
        if seat == 0:
            self.packets.append(packet)
        if serial == 1:
            speech = self.other if seat else REPLY
            if not seat:
                action = {"degrees": 18, "action": "turn"}
        answer = finish(action=action, speech=speech, delay=1)
        answer["finish"].update(face=None, belief=None, head=None)
        return (150 if seat else 650), answer


async def trial(root, hidden, index, phrase, tint):
    fixture = Path("tests/fixtures")
    room = json.loads((fixture / "workroom.json").read_text())
    room["stations"][1].update(x=13, z=-11.4, yaw=0, fabric=tint)
    if hidden:
        room["room"]["panels"].append(
            {"x": 13, "z": -10.76, "y": 0, "width": 3.2, "depth": 0.08, "height": 3.2, "loss": 62}
        )
    layout = root / "layout.json"
    layout.write_text(json.dumps(room))
    args = SimpleNamespace(
        out=root / f"wait-{hidden}-{index}",
        setting=layout,
        cast=fixture / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=4,
        seconds=9,
        limit=10,
        speed=1,
        interval=1,
    )
    active = Speakers(phrase)
    events = []

    def stream(frame, turn):
        events.append({"frame": frame, "turn": turn})

    with patch("host.day.Rehearsal", return_value=active):
        await play(args, stream)
    source = args.out / "day.json"
    tape = json.loads(source.read_bytes())
    first = next(t for t in tape["turns"] if t["seat"] == 0)
    assert first["tick"] == 39 and first["result"]["spoken"]
    when = first["result"].get("spokeAt", 39)
    assert (when > 39) != hidden
    assert len(active.packets) == 4
    assert active.packets[1]["tick"] >= when
    own = active.packets[1]["recent"][-1]
    assert own["tick"] == 39 and own["speech"]["text"] == REPLY and own.get("spokeAt", 39) == when
    live = args.out / "stream.json"
    live.write_text(json.dumps(events))
    await asyncio.to_thread(
        subprocess.run, ["node", "tests/day-turns.mjs", source, live], check=True
    )
    args.replay = True
    await play(args)
    assert tape == json.loads(source.read_bytes())
    print(
        "Hidden",
        hidden,
        "onset",
        when,
        "decisions",
        [p["tick"] for p in active.packets],
        flush=True,
    )
    return [fingerprint(p) for p in active.packets], when


async def run(out):
    word = "That piece is from the shelf."
    for hidden in [False, True]:
        a, b, c = [
            await trial(out, hidden, i, text, tint)
            for i, (text, tint) in enumerate(
                [(word, 0x83B3FF), ("That piece is missing.", 0x83B3FF), (word, 0xFFA472)]
            )
        ]
        assert (a[0] == b[0]) == hidden
        assert (a[0] == c[0]) == hidden
        assert (a[1] == b[1]) == hidden
        assert a[1] == c[1]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    out = parser.parse_args().output
    with tempfile.TemporaryDirectory() as tmp:
        if out:
            out.mkdir(exist_ok=False)
        asyncio.run(run((out or Path(tmp)).absolute()))
