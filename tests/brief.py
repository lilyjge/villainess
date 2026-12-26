"""Compare decision formats using local ledgers. No requests or raw evidence output."""

import argparse
import json
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace

from host.brief import without_labels
from host.day import Day, setup
from host.model import request
from host.repertoire import configure
from host.store import compact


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


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directories", type=Path, nargs="+")
    parser.add_argument("--tokens", action="store_true", help="Optional o200k_base text proxy")
    args = parser.parse_args()
    if args.tokens:
        import tiktoken

        encoding = tiktoken.get_encoding("o200k_base")

        def measure(text):
            return len(encoding.encode_ordinary(text))
    else:

        def measure(text):
            return len(text.encode("utf8"))

    for directory in args.directories:
        print(
            directory.name,
            "o200k_base" if args.tokens else "bytes",
            json.dumps(audit(directory, measure)),
        )
