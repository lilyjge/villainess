"""Different people facing one observer in turn. Only one robe changes."""

import argparse
import asyncio
import json
import math
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from host.court import finish
from host.day import play
from host.model import fingerprint
from host.social_cases import Script


class Visitor(Script):
    def __init__(self):
        super().__init__()
        self.checks = []
        self.inspected = []
        self.memories = []

    def record(self, name, seat, serial, packet):
        act = words = thought = None
        refs = []
        if seat == 1 and serial == 1:
            words = "Blue thread."
        if not seat:
            self.checks.append(packet)
            if serial in [2, 5]:
                act = {"action": "turn", "degrees": 90}
            assert "appearanceCues" not in str(packet.keys()) + str(packet["personal"])
            for entry in packet["recalled"]:
                if not entry.get("cue"):
                    continue
                assert set(entry) == {"tick", "ref", "kind", "reason", "cue"}
                if not packet["reads"]:
                    self.memories.append((packet["tick"], packet["recalled"]))
                    return 0, {"read": {"inspect_memory": [entry["ref"]]}}
                (earlier,) = [im for im in packet["images"] if im["tick"] == entry["tick"]]
                current = max(packet["images"], key=lambda im: im["tick"])
                assert [t["frame"] for t in packet["targets"]] == [current["frame"]]
                assert earlier["tick"] < 3 * 60 < current["tick"]
                assert earlier["png"] != current["png"]
                self.inspected.append(earlier["frame"])
                refs = [entry["ref"], f"frame:{current['frame']}"]
                thought = "The colour looks familiar. I wonder if I have seen her before."
        reply = finish(action=act, speech=words, thought=thought, sources=refs, delay=3)
        reply["finish"].update(head=None, face=None, belief=None)
        return 0, reply


async def perform(root, match, hidden):
    fixtures = Path("tests/fixtures")
    room = json.loads((fixtures / "workroom.json").read_bytes())
    cast = json.loads((fixtures / "workers.json").read_bytes())
    cast.append(cast[1] | {"role": "Other"})
    room["room"].update(tables=[], items=[])
    room["stations"][0].update(x=13, z=-11, yaw=0, gaze={"yaw": 0, "pitch": 0})
    room["stations"].append(room["stations"][1] | {"id": "c", "voice": "third"})
    room["stations"][1].update(x=13, z=-8.5, yaw=math.pi, fabric=0x93CCEE if match else 0xFF9884)
    room["stations"][2].update(x=13, z=-13.5, yaw=0, fabric=0x93CCEE)
    if hidden:
        room["room"]["panels"].append(
            {"x": 13, "z": -9.35, "y": 0, "width": 3.8, "depth": 0.07, "height": 2.65, "loss": 1}
        )
    location = root / "room.json"
    roles = root / "cast.json"
    location.write_text(json.dumps(room))
    roles.write_text(json.dumps(cast))
    args = SimpleNamespace(
        cast=roles,
        setting=location,
        out=root / f"outline-{match}-{hidden}",
        seconds=19,
        interval=3,
        turns=7,
        limit=24,
        people=3,
        replay=False,
        live=False,
        speed=1,
    )
    control = Visitor()
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    checks = [p for p in control.checks if not p["reads"]]
    print(
        args.out.name, [p["tick"] for p in checks], control.inspected, control.memories, flush=True
    )
    assert [p["tick"] for p in checks] == list(range(0, 1081, 180))
    assert [s["words"] for s in checks[1]["sensations"] if s.get("words")] == ["Blue thread."]
    assert checks[1]["dialogue"] and not checks[-1]["dialogue"]
    if match and not hidden:
        ((tick, (cue, heard)),) = control.memories
        assert tick == 900 and cue["reason"] == "view"
        assert heard["words"] == "Blue thread." and "speaker" not in heard
        assert len(control.inspected) == 1
        tape = args.out / "day.json"
        before = json.loads(tape.read_bytes())
        assert any(e.get("picture") for t in before["turns"] for e in t.get("focus", []))
        args.replay = True
        await play(args)
        assert json.loads(tape.read_bytes()) == before
        await asyncio.to_thread(
            subprocess.run, ["node", "tests/day-replay.mjs", str(args.out)], check=True
        )
    else:
        assert not control.inspected and not control.memories
    return checks


async def compare(root):
    for hidden in [False, True]:
        a, b = [await perform(root, match, hidden) for match in [True, False]]
        # At the later encounter the observer faces identical pixels in each trial.
        # Only the earlier cloth is different, and in one pair it is fully behind a panel.
        assert a[5]["images"] == b[5]["images"]
        assert [p["targets"] for p in a] == [p["targets"] for p in b]
        assert (fingerprint(a) == fingerprint(b)) == hidden
        assert bool([e for e in a[5]["recalled"] if e.get("cue")]) == (not hidden)
        assert not any(e.get("cue") for e in b[5]["recalled"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    out = parser.parse_args().output
    with TemporaryDirectory() as tmp:
        if out:
            out.mkdir()
        asyncio.run(compare(out or Path(tmp)))
