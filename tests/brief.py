"""Compare decision formats using local ledgers. No requests or raw evidence output."""

import argparse
import json
import math
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path
from statistics import quantiles
from types import SimpleNamespace

from host.brief import without_labels
from host.day import Day, setup
from host.model import request
from host.repertoire import configure
from host.store import compact
from tests.budget_receipts import events


def contract(config):
    session = SimpleNamespace(instructions=Day.instructions, context=Day.context, reply=Day.reply)
    configure(session, config)
    return session


def current():
    config = setup(
        SimpleNamespace(
            cast=Path("src/day/court.json"), people=1, speed=1, turns=10, interval=5, seconds=50
        )
    )
    shorter = contract(config)
    del config["guidance"]
    return contract(config), shorter


def audit(directory, measure):
    earlier, shorter = current()
    db = (directory / "run.sqlite3").resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(db, uri=True)) as conn:
        original = contract(
            json.loads(conn.execute("SELECT summary FROM trials WHERE trial='day'").fetchone()[0])[
                "shared"
            ]
        )
        stats = Counter()
        for tag, application in (("recorded", original), ("full", earlier), ("brief", shorter)):
            stats[tag + "_instructions"] = measure(application.instructions)
            stats[tag + "_schema"] = measure(compact(application.reply.model_json_schema()))
        for packet, reply, receipt in conn.execute(
            """SELECT d.packet,d.answer,a.usage FROM decisions d JOIN attempts a ON a.id=d.attempt
               WHERE d.trial='day' AND d.job LIKE 'seat-%' ORDER BY a.id"""
        ):
            packet = json.loads(packet)
            choices = json.loads(reply)
            # Earlier sessions had no voluntary belief/face/head fields.
            if finish := choices["choice"].get("finish"):
                for name in ("belief", "face", "head"):
                    finish.setdefault(name, None)
            previous = None
            for session in (earlier, shorter):
                checked = session.reply.model_validate(choices)
                checked.check(packet)
                assert checked.model_dump() == choices
                payload = request("unused", packet, session.instructions, session.reply)
                payload.pop("instructions")
                spec = payload["text"]["format"]
                spec.pop("name")
                spec["schema"] = without_labels(spec["schema"])
                if previous:
                    assert compact(previous) == compact(payload)
                previous = payload
            stats["decisions"] += 1
            content = previous["input"][0]["content"]
            stats["pictures"] += len(content) - 1
            stats["evidence"] += measure(content[0]["text"])
            usage = json.loads(receipt or "null")
            stats["reported"] += (usage or {}).get("total_tokens", 0)
        assert stats["decisions"]
        return dict(stats)


def calibration(samples):
    """Replay the sizing rule on comparable, fully reported sessions.

    Measure two text proxies for each historical call. The service may
    handle schema text differently from ordinary instructions. Neither
    proxy includes changes in image use or in the length of an answer.
    """
    checks, lower, upper = [], [], []
    for comparison, order in samples:
        change = comparison["brief_instructions"] - comparison["recorded_instructions"]
        schema = comparison["brief_schema"] - comparison["recorded_schema"]
        for _, key, cost in order:
            if cost is None:
                continue
            if key[0] == "image-check":
                checks.append(cost)
            else:
                lower.append(cost + change + min(0, schema))
                upper.append(cost + change + max(0, schema))
    if not checks or len(lower) < 10:
        raise ValueError("Expected image checks and at least ten decision receipts")
    p10 = quantiles(lower, n=10, method="inclusive")[0]
    p90 = quantiles(upper, n=10, method="inclusive")[-1]
    return {
        "imageCheck": {"low": min(checks), "high": math.ceil(max(checks) / 10) * 10},
        "decision": {
            "low": max(0, math.floor(p10 / 100) * 100),
            "high": math.ceil(p90 / 100) * 100,
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directories", type=Path, nargs="+")
    parser.add_argument("--tokens", action="store_true", help="Optional o200k_base text proxy")
    parser.add_argument(
        "--calibrate",
        action="store_true",
        help="Check the planning range with local token counts and measured receipts",
    )
    args = parser.parse_args()
    if args.calibrate:
        args.tokens = True
    if args.tokens:
        import tiktoken

        encoding = tiktoken.get_encoding("o200k_base")

        def measure(text):
            return len(encoding.encode_ordinary(text))
    else:

        def measure(text):
            return len(text.encode("utf8"))

    samples = []
    for directory in args.directories:
        stats = audit(directory, measure)
        print(directory.name, "o200k_base" if args.tokens else "bytes", json.dumps(stats))
        if args.calibrate:
            samples.append((stats, events(directory)))
    if args.calibrate:
        measured = calibration(samples)
        print("planning range", json.dumps(measured))
        if measured != json.loads(Path("src/day/estimates.json").read_bytes()):
            raise SystemExit("These sessions give a different planning range")
