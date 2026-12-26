"""Apply a token target to recorded reservation and reply order. Read only cost metadata."""

import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from host.day import DayStore
from host.usage import TOKEN_STOP, breakdown, budget_used


def events(directory):
    """Restrict the comparison to complete, single-attempt receipts with measured usage."""
    with closing(
        sqlite3.connect((directory / "run.sqlite3").resolve().as_uri() + "?mode=ro", uri=True)
    ) as db:
        timing = {
            tuple(json.loads(key)): (opened, answered)
            for key, opened, answered in db.execute("""
              SELECT json_extract(call.value, '$.key'), json_extract(call.value, '$.order'),
                     json_extract(call.value, '$.answerOrder')
              FROM trials, json_each(summary, '$.steps') AS step,
                   json_each(step.value, '$.calls') AS call
              WHERE trial = 'day'""")
        }
        order = []
        for trial, step, job, retry, status, usage in db.execute(
            "SELECT trial,step,job,retry,status,json_extract(usage,'$.total_tokens') FROM attempts ORDER BY id"
        ):
            if retry or status != "ok" or not isinstance(usage, int) or usage <= 0:
                raise ValueError("Expected complete, unretried model receipts")
            key = (trial, step, job)
            if trial == "image-check":
                begin = -4 + 2 * step
                end = begin + 1
            else:
                begin, end = timing.pop(key)
            order.extend([(begin, key, None), (end, key, usage)])
        assert not timing and order
        return sorted(order)


def compare(order, target):
    with TemporaryDirectory() as root:
        store = DayStore(Path(root))
        store.target = target
        with closing(store.db):
            pending = {}
            closed = False
            concurrent = 0
            at_stop = None
            for _, key, tokens in order:
                if tokens is None:
                    if closed:
                        continue
                    try:
                        pending[key] = store.reserve(key, "receipt", "fixture", 1, 1000)
                        concurrent = max(concurrent, len(pending))
                        if target is not None:
                            assert budget_used(store.db) <= target
                    except RuntimeError as e:
                        if str(e) != TOKEN_STOP:
                            raise
                        closed = True
                        at_stop = len(pending)
                elif key in pending:
                    store.finish(pending.pop(key), 0, "ok", None, {"total_tokens": tokens}, {}, {})
            assert not pending
            stats = breakdown(store.receipts(), target)
            assert stats["tokens"] == budget_used(store.db)
            if target is None:
                assert stats["attempts"] == len(order) // 2
                assert stats["tokens"] == sum(n or 0 for _, _, n in order)
            return stats["attempts"], stats["tokens"], concurrent, at_stop


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runs", nargs="+", type=Path)
    args = parser.parse_args()
    for path in args.runs:
        order = events(path)
        for target in (None, 40000, 100000, 200000, 350000):
            attempts, tokens, peak, at_stop = compare(order, target)
            print(path.name, target, attempts, tokens, "peak", peak, "pending at stop", at_stop)
