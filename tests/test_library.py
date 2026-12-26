import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from host.library import entry, recordings


class LibraryTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "recordings"
        self.day = self.root / "new court"
        self.day.mkdir(parents=True)
        summary = {
            "shared": {
                "scene": {
                    "residents": [{"role": "常在", "goal": "Private business"}],
                },
                "schedule": {"decisionTicks": 5400},
            }
        }
        self.tape = self.day / "day.json"
        self.tape.write_text("private test file")
        self.path = self.day / "run.sqlite3"
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("CREATE TABLE trials (trial TEXT, summary TEXT)")
            db.execute("INSERT INTO trials VALUES ('day', ?)", (json.dumps(summary),))
            db.execute("CREATE TABLE attempts (started TEXT, model TEXT, usage TEXT)")
            db.executemany(
                "INSERT INTO attempts VALUES ('2026-12-01 01:00:00','client',?)",
                [(json.dumps({"total_tokens": 859}),), (None,)],
            )

    def test_project_only_labels_and_usage(self):
        (self.root / "partial").mkdir()
        (self.root / "partial/day.json").touch()
        (self.root / "partial/run.sqlite3").write_text("incomplete")
        self.assertEqual(
            recordings(self.root),
            [
                {
                    "id": "new court",
                    "date": "2026-12-01 01:00:00",
                    "agents": True,
                    "tokens": 859,
                    "attempts": 2,
                    "first": "常在",
                    "title": None,
                    "people": 1,
                    "seconds": 90,
                }
            ],
        )
        self.assertEqual(recordings(self.root / "absent"), [])

    def test_skip_links_and_unfinished_sessions(self):
        (self.root / "linked").symlink_to(self.day)
        self.assertIsNone(entry(self.root, "linked"))
        for name in ("", ".", "..", "/tmp", "../new court", "new court/day.json", "\0"):
            self.assertIsNone(entry(self.root, name))
        outside = self.tape.rename(self.root.parent / "elsewhere")
        self.assertEqual(recordings(self.root), [])
        self.tape.symlink_to(outside)
        self.assertEqual(recordings(self.root), [])
        self.tape.unlink()
        self.tape.hardlink_to(outside)
        self.assertEqual(recordings(self.root), [])
        self.tape.unlink()
        self.tape.write_text("ok")
        private = self.path.rename(self.root.parent / "other.sqlite3")
        self.path.symlink_to(private)
        self.assertEqual(recordings(self.root), [])
