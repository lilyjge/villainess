"""Exercise a running simulation with recorded commands, measured decisions or offline replay."""

import argparse
import asyncio
import json
from contextlib import closing
from pathlib import Path

from .attention import Clock
from .model import Model, configured_model
from .rehearsal import Rehearsal
from .review import export
from .smoke import smoke
from .store import Store
from .stream import Case, cases, play
from .trials import Playback
from .worker import worker


async def replay(store, send):
    records = store.trials()
    if not records or not all("continuous" in r for r in records.values()):
        raise ValueError("Expected completed continuous trials")
    clock = Clock(Playback(store), send)
    for name, record in records.items():
        case = Case(**record["continuous"])
        if case.name != name:
            raise ValueError("Wrong recording name")
        await play(case, send, clock)
    return len(records)


async def main(args):
    if args.replay and not (args.out / "run.sqlite3").is_file():
        raise ValueError("Expected a local continuous study")
    with worker() as send:
        if not args.replay:
            check = Rehearsal(send, configured_model())
            openings = await check.run()
            args.out.mkdir(parents=True, exist_ok=True)
            (args.out / "rehearsal.json").write_text(
                json.dumps(check.series, indent=2) + "\n", encoding="utf-8"
            )
            if not args.live:
                return
        store = Store(args.out)
        with closing(store.db):
            if args.replay:
                count = await replay(store, send)
                export(store)
                print(f"Matched {count} continuous trials and archives offline.")
                return
            if any("continuous" not in r for r in store.trials().values()):
                raise ValueError("Different experiment suite. Use a new run directory.")
            model = Model(store, args.limit)
            clock = Clock(model, send)
            try:
                await smoke(model)
                for case in cases():
                    await play(case, send, clock, openings)
                    print(f"Saved {case.name}.", flush=True)
            finally:
                export(store)
            print(f"Completed {len(store.trials())} trials in {args.out}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true", help="Use subscription quota after rehearsal")
    mode.add_argument("--replay", action="store_true", help="Verify stored trials offline")
    parser.add_argument("--out", type=Path, default=Path("test-results/continuous"))
    parser.add_argument(
        "--limit", type=int, default=160, help="Attempts including probes and retries"
    )
    try:
        asyncio.run(main(parser.parse_args()))
    except (RuntimeError, ValueError) as error:
        raise SystemExit(str(error)) from None
