"""Simultaneous character study. Only --live dispatches subscription requests."""

import argparse
import asyncio
import re
from contextlib import closing
from pathlib import Path

from .character import Session
from .model import Model
from .shared import run
from .smoke import smoke
from .social_cases import Script, suite
from .social_checks import require, verify_controls
from .social_review import export
from .store import Store
from .trials import Playback
from .worker import worker


def at_limit(store, name, setup, limit):
    """Close only between complete turns. Preserve every charged call and the original plan."""
    receipts = store.receipts()
    require(len(receipts) == limit, "Attempt count does not match the study limit")
    require(all(r["status"] != "pending" for r in receipts), "An attempt is still pending")
    planned = setup["schedule"]["turns"]
    turns = [0] * len(planned)
    reads = [0] * len(planned)
    jobs = {}
    for r in receipts:
        if r["trial"] == name:
            jobs[(name, r["step"], r["job"])] = r["status"]
    for key, status in jobs.items():
        match = re.fullmatch(r"seat-(\d+)-call-(\d+)", key[2])
        require(match and status == "ok", "Cannot close an unanswered dispatch")
        seat, index = map(int, match.groups())
        require(
            seat < len(planned) and key[1] == turns[seat] + 1 and index == reads[seat],
            "Incomplete sequence of private calls",
        )
        if "finish" in store.decision(key)["answer"]["choice"]:
            turns[seat] += 1
            reads[seat] = 0
        else:
            reads[seat] += 1
    require(
        not any(reads) and all(0 < n <= cap for n, cap in zip(turns, planned, strict=True)),
        "Need a complete turn for each person and no outstanding reads",
    )
    return setup | {
        "schedule": setup["schedule"] | {"turns": turns},
        "stop": {"attemptLimit": limit, "plannedTurns": planned},
    }


async def study(send, directory, *, live=False, replay=False, seal=False, limit=144):
    if live and (replay or seal or not 1 <= limit <= 144):
        raise ValueError("Live studies allow 1–144 attempts and cannot run during replay")
    if seal and replay:
        raise ValueError("Close or replay a study in separate runs")
    if (replay or seal) and not (directory / "run.sqlite3").is_file():
        raise ValueError("Missing shared recording")
    store = Store(directory)
    with closing(store.db):
        records = store.trials()
        if any("shared" not in s for s in records.values()) or (replay and not records):
            raise ValueError("Expected a shared study in a separate output directory")
        if not (replay or seal) and any(
            (r["model"] == "recorded") == live for r in store.receipts()
        ):
            raise ValueError("Keep live and recorded studies separate")
        script = None
        if replay or seal:
            model = Playback(store)
        elif live:
            model = Model(store, limit)
        else:
            script = Script()
            model = Model(store, 1000, script)
            model.name = "recorded"
        cases = dict(suite(model.name == "recorded"))
        for name, record in records.items():
            if stop := record["shared"].get("stop"):
                require(replay and name in cases, "A closed study can only be replayed")
                cases[name] = at_limit(store, name, cases[name], stop["attemptLimit"])
        if any(cases.get(n) != s["shared"] for n, s in records.items()):
            raise ValueError(
                "Study settings changed. Preserve the original and use a fresh directory."
            )
        names = records if replay else cases
        if seal:
            unfinished = {r["trial"] for r in store.receipts()} - records.keys() - {"image-check"}
            require(
                model.name != "recorded" and len(unfinished) == 1 and unfinished <= cases.keys(),
                "Expected exactly one unfinished live encounter",
            )
            name = unfinished.pop()
            cases[name] = at_limit(store, name, cases[name], limit)
            names = [name]
        session = Session(model, send, playback=replay or seal, script=script)
        if live:
            await smoke(model)
        try:
            for name in names:
                await run(session, name, cases[name])
                label = "Matched" if replay else "Saved"
                suffix = " (partial)" if "stop" in cases[name] else ""
                print(f"{label} {name}{suffix}", flush=True)
        except RuntimeError:
            if live and store.trials():
                export(directory)
            raise
        if model.name == "recorded":
            verify_controls(store)
        attempts = store.receipts()
        print(
            f"{len(store.trials())} encounters, {len(attempts)} attempts, "
            f"{sum(a['images'] for a in attempts)} images, {sum(a['retry'] > 0 for a in attempts)} retries."
        )


async def main(args):
    with worker() as send:
        if args.live:
            # Recheck the same rooms, cameras and complete provider packets before
            # either known-image probe. Controls have a separate offline ledger.
            await study(send, args.out / "controls")
        await study(
            send,
            args.out,
            live=args.live,
            replay=args.replay,
            seal=args.seal_at_limit,
            limit=args.limit,
        )
    export(args.out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true")
    mode.add_argument("--replay", action="store_true")
    mode.add_argument(
        "--seal-at-limit",
        action="store_true",
        help="Offline only. Close a capped encounter after each person's last complete turn.",
    )
    parser.add_argument("--out", type=Path)
    parser.add_argument(
        "--limit", type=int, default=144, help="Total live attempts including probes and retries"
    )
    args = parser.parse_args()
    if not 1 <= args.limit <= 144:
        parser.error("Expected 1 to 144 attempts")
    args.out = args.out or Path("test-results/social") / (
        "live" if args.live or args.seal_at_limit else "controls"
    )
    try:
        asyncio.run(main(args))
    except (ValueError, RuntimeError) as error:
        raise SystemExit(str(error)) from None
