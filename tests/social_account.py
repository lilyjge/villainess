"""Replay a clerk's actual calls against a false account without contacting a model.

The two people at the desk are fixtures here. Hold their physical commands, read
requests and speech timing fixed, but reverse the original return time. Never
substitute a saved model answer for changed evidence in the clerk's turn.
"""

import asyncio
import re
import sys
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from host.character import Session
from host.shared import run
from host.social_checks import history, require
from host.store import Store, compact
from host.trials import Playback
from host.worker import worker

CASE = "promise-account-green"


class Desk:
    def __init__(self, original, scratch, trial):
        self.playback = Playback(original)
        self.name = self.playback.name
        self.store = scratch
        self.calls = {tuple(c["key"]): c for s in trial["steps"] for c in s["calls"]}

    def prepare(self, key, packet):
        return self.calls[key]["ms"]

    def read_ms(self, key):
        return self.calls[key]["toolMs"]

    async def ask(self, key, packet, instructions, reply):
        if key[2].startswith("seat-2-"):
            return await self.playback.ask(key, packet, instructions, reply)
        # The desk has fixed lines and actions, no simulated private beliefs.
        answer = self.playback.store.decision(key)["answer"]
        if final := answer["choice"].get("finish"):
            final.update(thought=None, sources=[], notes=[])
            if key[2].startswith("seat-0-") and (speech := final["speech"]):
                speech["text"] = re.sub(
                    "before noon",
                    lambda m: "After dark" if m.start() == 0 else "after dark",
                    speech["text"],
                    flags=re.IGNORECASE,
                )
        reply.model_validate(answer).check(packet)
        return answer


def heard(store, seat):
    return [
        {k: row[k] for k in ("tick", "speaker", "words")}
        for row in history(store, CASE, seat)
        if row.get("words")
    ]


async def compare(send, original, scratch):
    trial = original.trials().get(CASE)
    if not trial:
        return
    # The free study may have ended without this particular pledge or relay.
    statements = heard(original, 1)
    reports = heard(original, 2)
    if not all(
        any(v["speaker"] == who and "before noon" in v["words"].lower() for v in lines)
        for who, lines in [("the courier", statements), ("the steward", reports)]
    ):
        print("No paired before-noon statements to reverse.")
        return
    desk = Desk(original, scratch, trial)
    changed = await run(Session(desk, send, script=desk), CASE, trial["shared"])
    alternate = heard(scratch, 1)
    require(alternate != statements, "The steward must hear the changed promise")
    require(any("after dark" in v["words"] for v in alternate), "Missing alternate pledge")
    require(heard(scratch, 2) == reports, "The clerk heard a different account")
    require(changed["private"][2] == trial["private"][2], "The clerk's own life changed")

    def witness(t):
        return [s for s in t["steps"] if s["seat"] == 2]

    require(witness(changed) == witness(trial), "Clerk's inputs, timing or responses changed")
    result = {
        "name": CASE,
        "private": trial["private"],
        "digests": [c["digest"] for step in witness(trial) for c in step["calls"]],
        "original": statements,
        "alternate": alternate,
        "reports": reports,
    }
    (original.directory / "account.json").write_text(compact(result))
    print(
        original.directory, len(result["digests"]), "clerk calls matched despite a false account."
    )


async def main(directories):
    with worker() as send:
        for root in directories:
            require((root / "run.sqlite3").exists(), "Missing study")
            with TemporaryDirectory() as tmp:
                original, scratch = Store(root), Store(Path(tmp))
                with closing(original.db), closing(scratch.db):
                    await compare(send, original, scratch)


if __name__ == "__main__":
    asyncio.run(main(map(Path, sys.argv[1:])))
