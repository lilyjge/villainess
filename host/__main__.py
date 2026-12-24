"""Run the paused, single-actor experiment, or verify the provider packets offline."""

import argparse
import asyncio
from contextlib import ExitStack, closing
from pathlib import Path

from . import delivery
from .model import Model, configured_model
from .review import export
from .smoke import smoke
from .store import Store
from .trials import (
    continuity,
    gates,
    guide_trials,
    memory_controls,
    play,
    preflight,
    replay,
    tasks,
)
from .worker import worker


async def main(args):
    study = getattr(args, "memory", False)
    errands = getattr(args, "delivery", False)
    if not args.live and not args.replay:
        with worker() as send:
            checks = preflight(send, configured_model())
            if study:
                memory_controls(send, configured_model())
            if errands:
                delivery.controls(send, configured_model())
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
        if any(
            "continuous" in trial
            or ("context" in trial) != study
            or (trial["scene"]["task"] == "delivery") != errands
            for trial in store.trials().values()
        ):
            raise ValueError("Different experiment suite. Use a new run directory.")
        checks = preflight(send, configured_model())
        print(f"Checked {len(checks)} gate inputs before inference.", flush=True)
        if errands:
            delivery.controls(send, configured_model())
            trials = delivery.trials(args.repeats)
            used = 0
        elif study:
            memory_controls(send, configured_model())
            trials = continuity(args.repeats)
            used = 0
        elif args.field_guide:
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
                if errands:
                    await delivery.play(model, send, trial)
                else:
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
    suite = parser.add_mutually_exclusive_group()
    suite.add_argument("--memory", action="store_true", help="Compare private history policies")
    suite.add_argument("--delivery", action="store_true", help="Interrupt a spoken errand")
    suite.add_argument(
        "--field-guide",
        action="store_true",
        help="Compare command syntax against the live baseline",
    )
    parser.add_argument("--out", type=Path)
    parser.add_argument(
        "--limit",
        type=int,
        default=96,
        help="Total attempts for the study including retries and any field-guide comparison",
    )
    parser.add_argument("--repeats", type=int, choices=range(1, 11), default=2)
    try:
        args = parser.parse_args()
        if args.out is None:
            folder = "delivery" if args.delivery else "memory" if args.memory else "autonomy"
            args.out = Path("test-results") / folder
        if args.field_guide and not args.live:
            parser.error(
                "The comparison requires --live. To replay, set --out to the field-guide directory."
            )
        asyncio.run(main(args))
    except (RuntimeError, ValueError) as exc:
        raise SystemExit(str(exc)) from None
