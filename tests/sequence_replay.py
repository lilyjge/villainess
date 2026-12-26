"""Use one simulated reply to move a sample seen in a fresh private view."""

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
from tests.pursuit_replay import center


class Control(Script):
    def __init__(self, trial):
        super().__init__()
        self.trial = trial
        self.trace = []
        self.inputs = []
        self.signals = []

    def record(self, name, seat, serial, packet):
        action = None
        ms = 100
        if seat:
            self.inputs.append(fingerprint(packet))
            self.signals.append(
                (packet["tick"], packet.get("triggers"), packet["personal"].get("effort"))
            )
            self.trace.append((packet["tick"], packet["activity"], packet.get("self")))
            im = max(packet["images"], key=lambda p: p["tick"])
            if serial == 1:
                try:
                    u, v = center(im)
                except AssertionError:
                    pass
                else:
                    reach = {"action": "reach", "frame": im["frame"], "uv": [u, v], "hand": "right"}
                    place = reach | {"action": "place", "uv": [1 - u, v + 0.075]}
                    steps = [reach, place]
                    if self.trial == "gap":
                        steps.insert(1, {"action": "try", "capability": "weigh in the palm"})
                    action = {"action": "sequence", "sequence": steps}
            elif serial == 2 and self.trial == "stop":
                ms = 1650
                action = {"action": "stop", "activity": packet["activity"]}
        reply = finish(action=action, delay=30 if self.trial == "gap" else 1)
        reply["finish"].update(belief=None, face=None, head=None)
        return ms, reply


async def run(root, sign, trial):
    fixtures = Path("tests/fixtures")
    layout = json.loads((fixtures / "workroom.json").read_text())
    layout["stations"][1].update(
        x=13, z=-10.85, yaw=0, gaze={"yaw": 0, "pitch": 0.8}, fabric=0xFFBABA
    )
    layout["room"]["items"][0]["location"]["at"].update(z=-10.36, x=13 - sign * 0.16)
    if trial == "hidden":
        layout["stations"][1].update(z=-11.05)
        layout["room"]["panels"].append(
            {"x": 13, "y": 0, "z": -10.545, "height": 2.4, "width": 2.5, "depth": 0.04, "loss": 18}
        )
    where = root / "layout.json"
    where.write_text(json.dumps(layout))
    args = SimpleNamespace(
        out=root / f"{trial}-{sign}",
        setting=where,
        cast=fixtures / "workers.json",
        live=False,
        replay=False,
        people=2,
        turns=1 if trial in ("hidden", "move") else 4,
        seconds=6,
        limit=10,
        speed=1,
        interval=1,
    )
    control = Control(trial)
    with patch("host.day.Rehearsal", return_value=control):
        await play(args)
    tape = args.out / "day.json"
    before = json.loads(tape.read_bytes())
    end = before["frames"][-1]["items"][0]["location"]
    effects = json.loads((args.out / "archives/day.json").read_bytes())["effects"]
    print(
        trial,
        sign,
        end,
        control.signals,
        [
            (e["tick"], e["kind"], e.get("why"), e.get("command"))
            for e in effects
            if e["kind"] in ("start", "fail", "gap", "transfer", "cancel")
        ],
        flush=True,
    )
    if trial == "move":
        assert sign * (end["at"]["x"] - 13) > 0.06
        assert len(control.trace) == 1
        assert [e["tick"] for e in effects if e["kind"] == "transfer"] == [79, 214]
    elif trial == "hidden":
        assert not any(e["kind"] == "start" for e in effects)
    else:
        assert end == {"owner": "b", "hand": "right"}
        assert any(e["kind"] == ("cancel" if trial == "stop" else "gap") for e in effects)
        if trial == "stop":
            assert control.trace[1][2]["step"] == {"index": 1, "total": 2}
            assert [e["tick"] for e in effects if e["kind"] in ("start", "transfer", "cancel")] == [
                7,
                79,
                142,
                169,
            ]
        else:
            assert all(not effort for _, _, effort in control.signals)
            assert any(t == 150 and "progress" in triggers for t, triggers, _ in control.signals)
    args.replay = True
    await play(args)
    assert before == json.loads(tape.read_bytes())
    await asyncio.to_thread(subprocess.run, ["node", "tests/day-replay.mjs", args.out], check=True)
    return control.inputs


async def main(root):
    for trial in ("move", "hidden"):
        left = await run(root, -1, trial)
        right = await run(root, 1, trial)
        assert (left == right) == (trial == "hidden")
    for trial in ("stop", "gap"):
        await run(root, 1, trial)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path)
    out = p.parse_args().output
    with TemporaryDirectory() as tmp:
        if out:
            out.mkdir(exist_ok=False)
        asyncio.run(main(out or Path(tmp)))
