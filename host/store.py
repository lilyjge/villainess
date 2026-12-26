"""Durable, local receipts. Never persist credentials, raw traffic or prompts."""

import json
import sqlite3
from pathlib import Path


def compact(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


class Store:
    def __init__(self, directory: Path):
        directory.mkdir(parents=True, exist_ok=True)
        self.directory = directory
        self.db = sqlite3.connect(directory / "run.sqlite3", isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS attempts (
                id INTEGER PRIMARY KEY, trial TEXT, step INTEGER, job TEXT, retry INTEGER,
                model TEXT, digest TEXT, images INTEGER, started TEXT DEFAULT CURRENT_TIMESTAMP,
                status TEXT DEFAULT 'pending', ms INTEGER, served TEXT, usage TEXT
            );
            CREATE TABLE IF NOT EXISTS decisions (
                trial TEXT, step INTEGER, job TEXT, attempt INTEGER REFERENCES attempts(id),
                packet TEXT, answer TEXT, PRIMARY KEY (trial, step, job)
            );
            CREATE TABLE IF NOT EXISTS trials (trial TEXT PRIMARY KEY, summary TEXT);
        """)

    def previous(self, key, digest):
        row = self.db.execute(
            """
            SELECT answer, digest FROM decisions JOIN attempts ON attempts.id = decisions.attempt
            WHERE decisions.trial=? AND decisions.step=? AND decisions.job=?
        """,
            key,
        ).fetchone()
        if row and row["digest"] != digest:
            raise ValueError("Inputs or model changed. Use a new run directory.")
        return json.loads(row["answer"]) if row else None

    def missing_speech(self, key):
        return (
            self.db.execute(
                """SELECT 1 FROM attempts WHERE trial=? AND step=? AND job=?
               AND status='invalid reply (Missing speech)' LIMIT 1""",
                key,
            ).fetchone()
            is not None
        )

    def check_allowance(self, key):
        """Optional dispatch policy. Called inside the same transaction as the reservation."""

    def reserve(self, key, model, digest, images, limit):
        # Commit a receipt before dispatch. An interrupted attempt still uses budget.
        self.db.execute("BEGIN IMMEDIATE")
        try:
            if self.db.execute("SELECT count(*) FROM attempts").fetchone()[0] >= limit:
                raise RuntimeError("Run request limit reached")
            if self.db.execute(
                "SELECT 1 FROM attempts WHERE model != ? AND status='ok' LIMIT 1", (model,)
            ).fetchone():
                raise ValueError("Model changed. Use a new run directory.")
            previous = self.db.execute(
                "SELECT status FROM attempts WHERE trial=? AND step=? AND job=?", key
            ).fetchall()
            if any(r["status"] in ("pending", "ok") for r in previous):
                raise RuntimeError("Already dispatched. Check the receipt before continuing.")
            self.check_allowance(key)
            cursor = self.db.execute(
                """
                INSERT INTO attempts(trial, step, job, retry, model, digest, images)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
                (*key, len(previous), model, digest, images),
            )
            self.db.commit()
            return cursor.lastrowid
        except BaseException:
            self.db.rollback()
            raise

    def finish(self, attempt, ms, status, served, usage, packet, answer):
        self.db.execute("BEGIN IMMEDIATE")
        try:
            self.db.execute(
                """
                UPDATE attempts SET status=?, ms=?, served=?, usage=? WHERE id=?
            """,
                (status, ms, served, compact(usage), attempt),
            )
            if status == "ok":
                self.db.execute(
                    """
                    INSERT INTO decisions SELECT trial, step, job, id, ?, ?
                    FROM attempts WHERE id=?
                """,
                    (compact(packet), compact(answer), attempt),
                )
            self.db.commit()
        except BaseException:
            self.db.rollback()
            raise

    def receipts(self):
        return [
            dict(row) | {"usage": json.loads(row["usage"] or "null")}
            for row in self.db.execute("SELECT * FROM attempts ORDER BY id")
        ]

    def decision(self, key):
        row = self.db.execute(
            """
            SELECT packet, answer, attempt FROM decisions WHERE trial=? AND step=? AND job=?
        """,
            key,
        ).fetchone()
        if not row:
            raise ValueError("Missing recorded decision")
        return {
            "input": json.loads(row["packet"]),
            "answer": json.loads(row["answer"]),
            "receipt": row["attempt"],
        }

    def complete(self, name, summary, archive):
        # Archive filenames come from the local suite, never a generated reply.
        directory = self.directory / "archives"
        directory.mkdir(exist_ok=True)
        path = directory / f"{name}.json"
        saved = self.db.execute("SELECT summary FROM trials WHERE trial=?", (name,)).fetchone()
        if saved:
            if saved["summary"] != compact(summary) or path.read_text(encoding="utf-8") != compact(
                archive
            ):
                raise ValueError(f"Replay differs for {name}. Original record preserved.")
            return
        temp = path.with_suffix(".tmp")
        temp.write_text(compact(archive), encoding="utf-8")
        temp.replace(path)
        self.db.execute("INSERT INTO trials VALUES (?, ?)", (name, compact(summary)))

    def trials(self):
        return {
            r["trial"]: json.loads(r["summary"])
            for r in self.db.execute("SELECT * FROM trials ORDER BY rowid")
        }
