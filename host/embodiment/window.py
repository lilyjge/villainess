"""Compare the same number of complete errand turns, including a budget-limited run."""

import argparse
import asyncio
import json
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace

from ..character import run
from ..court import BACKGROUND
from ..store import Store
from ..trials import Playback
from .cases import hosted
from .review import export
from .session import Experiment, worker


def completed(store, name, mode):
    # Worker serials count commands. One C turn may span several serials.
    # A final read or a C act alone is not a completed thought.
    rows = store.db.execute(
        """
        SELECT rounds.step,rounds.unfinished,decisions.answer FROM rounds
        LEFT JOIN decisions USING(trial,step,job)
        WHERE rounds.trial=? ORDER BY rounds.step,rounds.job
    """,
        (name,),
    )
    count = 0
    for _, unfinished, answer in rows:
        if unfinished:
            count += 1
            continue
        choice = json.loads(answer)["choice"]
        if "finish" in choice or ("act" in choice and mode == "B"):
            count += 1
    return count


class EndOfRecording(Exception):
    """Stop before asking for an unrecorded reply."""


async def check_tail(source, out, model, send, name, setup):
    # A cap can land between a read or immediate attempt and the final
    # response. Replay those calls too without inventing a final decision.
    keys = [
        (name, step, job)
        for step, job in source.db.execute(
            "SELECT step,job FROM rounds WHERE trial=? ORDER BY step,job", (name,)
        )
    ]
    session = Experiment(model, send, setup, playback=True)
    playback = SimpleNamespace(store=out, send=session.send, think=session.think)

    def key(serial, index, packet):
        if not keys:
            raise EndOfRecording
        expected = keys.pop(0)
        if expected != (name, serial, f"part-{index}"):
            raise ValueError("Changed order in partial turn")
        return expected

    try:
        await run(playback, name, setup, BACKGROUND, key, lambda p: False)
    except EndOfRecording:
        print("Verified the partial recording through the last available call in", name)
        return
    raise ValueError("Unexpected end of partial trial")


async def compare(path, limit):
    if not (path / "run.sqlite3").is_file():
        raise ValueError("No hosted ledger")
    source = Store(path)
    with closing(source.db):
        source.db.execute("PRAGMA query_only=ON")
        model = Playback(source)
        if model.name == "recorded":
            raise ValueError("Expected hosted recordings")
        cases = [(n, s) for n, s in hosted() if s["scene"]["task"] == "delivery"]
        counts = {n: completed(source, n, s["mode"]) for n, s in cases}
        print("Completed turns", counts)
        turns = min(limit, *counts.values())
        if turns < 1:
            raise ValueError("No shared complete turn across the six errands")
        out = Store(path / f"matched-{turns}")
        with closing(out.db), worker() as send:
            for name, settings in cases:
                setup = settings | {"turns": turns}
                session = Experiment(model, send, setup, playback=True)
                # Decisions and their measured waits remain in the source.
                # The shorter trial has its own history, final settling and tape.
                playback = SimpleNamespace(store=out, send=session.send, think=session.think)

                def key(serial, index, packet, name=name):
                    return name, serial, f"part-{index}"

                await run(playback, name, setup, BACKGROUND, key, lambda p: False)
            for name, settings in cases:
                if name not in source.trials():
                    await check_tail(source, out, model, send, name, settings)
        export(out.directory, source)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("test-results/embodiment/live"))
    parser.add_argument("--turns", type=int, default=12)
    args = parser.parse_args()
    asyncio.run(compare(args.out, args.turns))
