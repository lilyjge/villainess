"""A returning concern in a workroom. Vary the words or a visible cue, then occlude both."""

import argparse
import asyncio
import json
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from host.court import finish
from host.day import play
from host.exchanges import passage
from host.model import fingerprint
from host.social_cases import Script

QUESTION = "Have you seen the copper clasps?"


class Conversation(Script):
    def __init__(self, word):
        super().__init__()
        self.word = word
        self.checks = []
        self.last = None

    def record(self, name, seat, serial, packet):
        speak = thought = None
        if seat == 0:
            self.checks.append((packet["tick"], fingerprint(packet)))
            if serial == 1:
                speak = QUESTION
            if serial == 6:
                thought = "I was looking for those copper clasps."
            if serial == 7:
                self.last = packet
        elif serial == 2:
            speak = self.word
        reply = finish(speech=speak, thought=thought, delay=3)
        reply["finish"].update(belief=None, face=None, head=None)
        return 300, reply


async def trial(root, screen, word, tint):
    fixture = Path("tests/fixtures")
    layout = json.loads((fixture / "workroom.json").read_text())
    roles = json.loads((fixture / "workers.json").read_text())
    roles[0].update(goal="Find the copper clasps.", familiar=[1])
    layout["stations"][1].update(x=13, z=-11.4, yaw=0, fabric=tint)
    if screen:
        layout["room"]["panels"].append(
            {"x": 13, "y": 0, "z": -10.76, "width": 3.2, "depth": 0.08, "height": 3.2, "loss": 62}
        )
    path = root / "room.json"
    cast = root / "cast.json"
    path.write_text(json.dumps(layout))
    cast.write_text(json.dumps(roles))
    control = Conversation(word)
    args = SimpleNamespace(
        out=root / f"exchange-{screen}-{word[:4]}-{tint}",
        setting=path,
        cast=cast,
        live=False,
        replay=False,
        people=2,
        turns=7,
        seconds=22,
        limit=18,
        speed=1,
        interval=3,
    )
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    p = control.last
    assert p and not p["dialogue"]
    recalled = p["recalled"]
    assert len(recalled) + len(p["intentions"]) + len(p["beliefs"]) <= 4
    mine = [e for e in recalled if e["kind"] == "output"]
    assert len(mine) == 1 and mine[0]["words"] == QUESTION
    nearby = [e for e in recalled if e["reason"] == "adjacent"]
    assert [passage(e) for e in nearby] == ([] if screen else [word])
    for e in nearby:
        parts = [e, *e.get("continuation", ())]
        assert all(p["ref"] in control.last["availableSources"] for p in parts)
        if word.startswith("等等，"):
            assert len(parts) >= 2
            assert parts[0]["words"] == "等等，"
    tape = args.out / "day.json"
    prior = json.loads(tape.read_bytes())
    assert any(mine[0] in t.get("focus", []) for t in prior["turns"] if t["seat"] == 0)
    args.replay = True
    await play(args)
    assert json.loads(tape.read_bytes()) == prior
    print(
        "partition",
        screen,
        "word",
        word,
        "colour",
        tint,
        "recalled",
        [e["kind"] for e in recalled],
        flush=True,
    )
    return control.checks


async def compare(root):
    for hidden in (False, True):
        a, b, c, d, e = [
            await trial(root, hidden, word, tint)
            for word, tint in [
                ("Near the window.", 0x83B3FF),
                ("Past the doorway.", 0x83B3FF),
                ("Near the window.", 0xFFA472),
                ("等等，我已经收下了。", 0x83B3FF),
                ("等等，今天不用送了。", 0x83B3FF),
            ]
        ]
        assert [t for t, _ in a] == [t for t, _ in b] == [t for t, _ in c]
        assert a[0] == b[0]
        assert (a == b) == hidden
        assert (a == c) == hidden
        assert (a[-1] == b[-1]) == hidden
        assert [t for t, _ in d] == [t for t, _ in e]
        assert (d == e) == hidden
        assert (d[-1] == e[-1]) == hidden
        assert d[0] == e[0]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    out = parser.parse_args().output
    with tempfile.TemporaryDirectory() as tmp:
        if out:
            out.mkdir(exist_ok=False)
        asyncio.run(compare((out or Path(tmp)).absolute()))
