"""Receipts only. A local cost report must never echo speech or session content."""

import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from host.store import Store
from host.usage import breakdown, lines, report


class Usage(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.path = Path(d.name)
        store = Store(self.path)
        with closing(store.db):
            for trial, job, status, total in [
                ("image-check", "probe", "ok", 200),
                ("day", "seat-0-call-0", "invalid", 800),
                ("day", "seat-0-call-0", "ok", 1600),
                ("day", "seat-0-call-1", "ok", 2600),
                ("day", "seat-1-call-0", None, None),
            ]:
                id_ = store.reserve((trial, 1, job), "test-model", "secret", 2, 6)
                if status:
                    store.finish(
                        id_,
                        3200,
                        status,
                        None,
                        {"total_tokens": total},
                        {"intent": "secret"},
                        {"speech": "secret"},
                    )
            store.db.execute(
                "INSERT INTO trials VALUES (?,?)",
                (
                    "day",
                    json.dumps(
                        {
                            "shared": {"schedule": {"decisionTicks": 1800}},
                            "counts": {"draws": 100},
                            "steps": [{}, {}],
                        }
                    ),
                ),
            )

    def test_sum_includes_pending_retries_and_probes(self):
        path = self.path / "run.sqlite3"
        before = path.read_bytes()
        data = report(self.path)
        self.assertEqual(path.read_bytes(), before)
        self.assertEqual(
            (data["attempts"], data["checks"]["attempts"], data["retries"], data["unreported"]),
            (5, 1, 1, 1),
        )
        self.assertEqual(data["perWindowMinute"], {"attempts": 10, "tokens": 10400, "images": 20})
        self.assertEqual(data["residents"][0]["tokens"], 5000)
        self.assertEqual(data["residents"][0]["openings"], 1)
        self.assertEqual(data["residents"][0]["followups"], 1)
        self.assertIsNone(data["residents"][1]["medianMs"])
        for key in ("attempts", "images", "tokens", "unreported"):
            self.assertEqual(
                data[key], sum(r[key] for r in data["residents"]) + data["checks"][key]
            )
        self.assertNotIn("secret", json.dumps(data))
        self.assertNotIn("secret", " ".join(lines(data)))

    def test_stopped_rehearsal_is_never_normalized_as_subscription_usage(self):
        with closing(sqlite3.connect(self.path / "run.sqlite3", isolation_level=None)) as db:
            db.execute("UPDATE attempts SET model='recorded'")
            self.assertIsNone(report(self.path)["perWindowMinute"])
            db.execute("UPDATE attempts SET model='test-model'")
            db.execute("CREATE TABLE halt(decision INTEGER,reason TEXT)")
            db.execute("INSERT INTO halt VALUES(1,'stop')")
            self.assertIsNone(report(self.path)["perWindowMinute"])
        self.assertFalse(breakdown([])["attempts"])
        with self.assertRaises(sqlite3.OperationalError):
            report(self.path / "missing")
        self.assertFalse((self.path / "missing").exists())
