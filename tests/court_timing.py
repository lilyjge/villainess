"""Repeat the 5C cue offsets and inspect the first unsent turn of a saved conversation."""

import argparse
import asyncio
import json
from contextlib import closing
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory

from host.character import Session
from host.court import BACKGROUND, Script, case, finish, play
from host.court_review import cues
from host.life import Life
from host.mind import Turn
from host.model import Model
from host.phases import sweep
from host.store import Store
from host.trials import Playback
from host.worker import worker


class Stationary(Script):
    def record(self, name, serial, p):
        return finish(delay=4), 5000


async def watches(send, *, legacy, turns=5, decision_ticks=None):
    """Replay the same stationary watches under an explicit reminder policy."""
    for control in sweep():
        if control.policy != "local" or control.choices != 5:
            continue
        scene = control.scene
        name, setup = case(
            scene["activity"], scene, turns, speed=control.speed, horizon=control.horizon
        )
        if legacy:
            # The published four- and five-turn comparison predates persistent
            # reminders. Use the same version switch as the archived controls.
            setup.pop("version")
        if decision_ticks is not None:
            setup["decisionTicks"] = decision_ticks
        with TemporaryDirectory() as tmp:
            store = Store(Path(tmp))
            with closing(store.db):
                script = Stationary()
                model = Model(store, turns, script)
                model.name = "recorded"
                trial = await play(Session(model, send, script=script), name, setup)
                tape = json.loads((store.directory / "archives" / f"{name}.json").read_text())
                assert tape["moments"][-1]["state"]["tick"] == 1440
                assert trial["counts"]["draws"] == 290
                calls = [
                    c | {"serial": s["serial"], "packet": store.decision(c["key"])["input"]}
                    for s in trial["steps"]
                    for c in s["calls"]
                ]
                life = Life(
                    store.directory / "private" / f"{name}.sqlite3", "seat:0", 1, BACKGROUND
                )
                with closing(life.db):
                    assert len(life.recent(1440, "sight", 200)) == 145
                    heard = {e["tick"] for e in life.recent(1440, "hearing", 200) if e.get("words")}
        yield name, scene["cueDelay"], trial["steps"], calls, tape, heard
        print(f"Checked {name} +{scene['cueDelay']} ticks", flush=True)


async def offsets(send):
    # The first four turns are identical whichever cutoff we score. Count
    # attachments separately. A retained image may be supplied several times.
    rows = []
    print("Original milestone 6 reminder policy", flush=True)
    async for name, offset, steps, calls, tape, heard in watches(send, legacy=True):
        assert len(calls) == 5
        for n in (4, 5):
            score = cues(tape, steps[:n], calls[:n])
            assert heard == {s["tick"] for s in score["signals"] if s["kind"] == "speech"}
            rows.append(
                {
                    "activity": name,
                    "offset": offset,
                    "turns": n,
                    "images": sum(len(c["packet"]["images"]) for c in calls[:n]),
                    **score,
                }
            )
    for n in (4, 5):
        group = [r for r in rows if r["turns"] == n]
        signals = [s for r in group for s in r["signals"]]
        missed = [s for s in signals if s["step"] is None]
        assert len(group) == 17 and len(signals) == 40
        assert not missed, f"Lost a recorded cue in {n} turns: {missed}"
        print(
            n,
            "turns per scene,",
            sum(r["images"] for r in group),
            "images,",
            len(missed),
            "of 40 missed,",
            sum(s["kind"] == "speech" for s in missed),
            "missed words,",
            sum(r["unmarked"] for r in group),
            "unmarked, median",
            median(s["responseTicks"] for s in signals if s["responseTicks"] is not None),
            "ticks",
        )
    return rows


async def extend(send, directory):
    # Replay validated replies with their original waits. Leave the final
    # decision slot open so we can inspect what would be sent next.
    if not (directory / "run.sqlite3").is_file():
        raise ValueError("Supply a completed recording")
    store = Store(directory)
    life = Life(":memory:", "seat:0", 1, BACKGROUND)
    with closing(store.db), closing(life.db):
        session = Session(Playback(store), send, playback=True)
        trial = store.trials()["conversation"]
        setup = trial["character"]
        state = send(
            "start",
            scene=setup["scene"],
            detail=False,
            schedule={
                "policy": "deliberate",
                "legacyCourt": "version" not in setup,
                "images": 3 * (setup["turns"] + 7),
                "horizon": setup["horizon"],
            },
        )
        for step in trial["steps"]:
            life.sample(state["samples"])

            def key(serial, i, packet, step=step):
                return tuple(step["calls"][i]["key"])

            state, actual = await session.think(
                life,
                state,
                setup["speed"],
                key,
                False,
                setup["images"],
                "conversation",
                legacy="version" not in setup,
            )
            assert actual == step

        def inspect(state):
            life.sample(state["samples"])
            p = Turn(life, state["dispatch"], state["activity"]).packet()
            words = [e["tick"] for e in p["dialogue"] if e.get("words")]
            print("Next unsent turn", p["tick"], "heard at", words)
            return p["tick"], words

        # Continue through the question with fixed five-second waits in
        # disposable ledgers. The speaker follows the original recording.
        tick, words = inspect(state)
        while tick < 391:
            assert 391 not in words
            with TemporaryDirectory() as tmp:
                scratch = Store(Path(tmp))
                with closing(scratch.db):
                    script = Stationary()
                    model = Model(scratch, 1, script)
                    model.name = "recorded"
                    control = Session(model, send, script=script)
                    state, _ = await control.think(
                        life,
                        state,
                        setup["speed"],
                        lambda n, i, p: ("extension", n, str(i)),
                        False,
                        setup["images"],
                    )
                    tick, words = inspect(state)
        assert (
            len(
                [
                    e
                    for e in life.recent(tick, "hearing", 200)
                    if e["tick"] == 391 and e.get("words")
                ]
            )
            == 1
        )
        if tick - 391 <= 12 * 60:
            assert words.count(391) == 1
        send("finishTurn", serial=state["dispatch"]["serial"], answer=None, last=True)
        send("finish")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--extend", type=Path, help="Check one recording instead of the sweep")
    parser.add_argument("--out", type=Path, default=Path("test-results/court/controls"))
    args = parser.parse_args()
    with worker() as send:
        if args.extend:
            asyncio.run(extend(send, args.extend))
        else:
            report = asyncio.run(offsets(send))
            args.out.mkdir(parents=True, exist_ok=True)
            (args.out / "timing.json").write_text(json.dumps(report, indent=2) + "\n")
