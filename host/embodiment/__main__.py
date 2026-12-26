"""Recorded embodiment comparison, bounded subscription study, or exact offline replay."""

import argparse
import asyncio
from contextlib import closing
from pathlib import Path

from ..character import run
from ..court import BACKGROUND
from ..model import Model
from ..smoke import smoke
from ..store import Store
from ..trials import Playback
from .cases import Control, controls, hosted
from .review import export
from .session import Experiment, worker


async def study(directory, *, live=False, replay=False, limit=144):
    if live and replay:
        raise ValueError("Replay never uses inference")
    if live and not 1 <= limit <= 144:
        raise ValueError("Expected 1 to 144 attempts")
    if replay and not (directory / "run.sqlite3").is_file():
        raise ValueError("Missing study")
    store = Store(directory)
    with closing(store.db), worker() as send:
        saved = store.trials()
        if replay and not saved:
            raise ValueError("No completed recordings")
        if any("mode" not in t.get("character", {}) for t in saved.values()):
            raise ValueError("Use an independent study directory")
        if not replay and any((r["model"] == "recorded") == live for r in store.receipts()):
            raise ValueError("Separate recorded and live directories")
        if replay:
            model = Playback(store)
            catalog = dict(controls() if model.name == "recorded" else hosted())
            if any(catalog.get(name) != s["character"] for name, s in saved.items()):
                raise ValueError("Recording does not match the study")
            cases = [(name, s["character"]) for name, s in saved.items()]
        else:
            cases = list(hosted() if live else controls())
            if any(
                name in saved and saved[name]["character"] != options for name, options in cases
            ):
                raise ValueError("Settings changed")
            if live:
                model = Model(store, limit)
                await smoke(model)
        for name, options in cases:
            script = None
            if not live and not replay:
                script = Control(options)
                model = Model(store, 2000, script)
                model.name = "recorded"
            session = Experiment(model, send, options, playback=replay, script=script)

            def key(serial, index, packet, name=name):
                return name, serial, f"part-{index}"

            def done(packet, options=options):
                if options["scene"]["task"] != "delivery":
                    return False
                return packet["tick"] >= 1800

            try:
                await run(session, name, options, BACKGROUND, key, done)
            except RuntimeError:
                if live and store.trials():
                    export(directory)
                raise
            print("Matched" if replay else "Saved", name, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true")
    mode.add_argument("--replay", action="store_true")
    parser.add_argument("--out", type=Path)
    parser.add_argument("--limit", type=int, default=144)
    args = parser.parse_args()
    if not 1 <= args.limit <= 144:
        parser.error("Expected 1 to 144 attempts")
    directory = args.out or Path("test-results/embodiment") / ("live" if args.live else "controls")
    try:
        if args.live:
            controls_dir = directory.parent / "controls"
            if controls_dir.resolve() == directory.resolve():
                parser.error("Use a separate live directory")
            if not (controls_dir / "run.sqlite3").exists():
                asyncio.run(study(controls_dir))
            export(controls_dir)
        asyncio.run(study(directory, live=args.live, replay=args.replay, limit=args.limit))
        export(directory)
    except (ValueError, RuntimeError) as exc:
        raise SystemExit(str(exc)) from None


if __name__ == "__main__":
    main()
