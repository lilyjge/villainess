"""Run the paused, single-actor experiment, or verify the provider packets offline."""

import argparse
import asyncio
from contextlib import ExitStack, closing
from pathlib import Path

from .model import Model, configured_model
from .review import export
from .smoke import smoke
from .store import Store
from .trials import gates, guide_trials, play, preflight, replay, tasks
from .worker import worker


async def main(args):
    if not args.live and not args.replay:
        with worker() as send:
            checks = preflight(send, configured_model())
            print(f"Verified {len(checks)} gate inputs offline.")
        return
    if (args.replay or args.field_guide) and not (args.out / "run.sqlite3").is_file():
        raise ValueError("Expected a previous run")
    directory = args.out / "field-guide" if args.field_guide else args.out
    store = Store(directory)
    with closing(store.db), worker() as send, ExitStack() as resources:
        if args.replay:
            count = await replay(store, send)
            print(f"Matched {count} private trials and archives offline.")
            return
        checks = preflight(send, configured_model())
        print(f"Checked {len(checks)} gate inputs before inference.", flush=True)
        if args.field_guide:
            baseline = Store(args.out)
            resources.callback(baseline.db.close)
            trials = guide_trials(baseline, args.repeats)
            used = len(baseline.receipts())
        else:
            trials = [*gates(args.repeats), *tasks()]
            used = 0
            comparison = args.out / "field-guide"
            if (comparison / "run.sqlite3").is_file():
                other = Store(comparison)
                with closing(other.db):
                    used = len(other.receipts())
        model = Model(store, args.limit - used)
        try:
            if not args.field_guide:
                await smoke(model)
            for trial in trials:
                await play(model, send, trial, checks)
        finally:
            export(store)
            if args.field_guide:
                export(baseline)
            print(f"Saved {len(store.trials())} completed trials in {directory}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true", help="Use subscription quota after preflight")
    mode.add_argument("--replay", action="store_true", help="Verify stored trials offline")
    parser.add_argument(
        "--field-guide",
        action="store_true",
        help="Compare command syntax against the live baseline",
    )
    parser.add_argument("--out", type=Path, default=Path("test-results/autonomy"))
    parser.add_argument(
        "--limit",
        type=int,
        default=96,
        help="Total attempts across the baseline and its field-guide comparison",
    )
    parser.add_argument("--repeats", type=int, choices=range(1, 11), default=2)
    try:
        args = parser.parse_args()
        if args.field_guide and not args.live:
            parser.error(
                "The comparison requires --live. To replay, set --out to the field-guide directory."
            )
        asyncio.run(main(args))
    except (RuntimeError, ValueError) as exc:
        raise SystemExit(str(exc)) from None
