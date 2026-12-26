"""Local recording index. Show role names and receipts without loading private frames."""

import sqlite3
from contextlib import closing
from pathlib import Path


def entry(root: Path, name: str):
    # Accept only a completed session directly under the configured day root.
    # An imported JSON, a link or a partial ledger is not a session.
    if not name or name.startswith(".") or Path(name).name != name or "\x00" in name:
        return None
    folder = root / name
    ledger, tape = folder / "run.sqlite3", folder / "day.json"
    try:
        if folder.is_symlink() or not folder.is_dir():
            return None
        for path in (ledger, tape):
            if path.is_symlink() or not path.is_file() or path.stat().st_nlink != 1:
                return None
        with closing(
            sqlite3.connect(ledger.absolute().as_uri() + "?mode=ro&immutable=1", uri=True)
        ) as db:
            db.execute("PRAGMA trusted_schema=OFF")
            row = db.execute("""
                SELECT json_extract(summary, '$.shared.scene.residents[0].role'),
                       json_array_length(summary, '$.shared.scene.residents'),
                       json_extract(summary, '$.shared.scene.setting.title'),
                       json_extract(summary, '$.shared.schedule.decisionTicks'),
                       (SELECT COUNT(*) FROM json_each(summary, '$.shared.scene.residents')
                         WHERE json_extract(value,'$.routine') = 1)
                FROM trials WHERE trial='day'
            """).fetchone()
            if not row:
                return None
            role, people, title, ticks, routines = row
            when, model, attempts, tokens = db.execute("""
                SELECT min(started), min(model), count(*),
                       sum(json_extract(usage, '$.total_tokens'))
                FROM attempts
            """).fetchone()
            if not attempts and routines == people and people:
                when = db.execute(
                    "SELECT datetime(?, 'unixepoch')", (ledger.stat().st_mtime,)
                ).fetchone()[0]
                model = "recorded"
    except (sqlite3.Error, OSError, ValueError):
        return None
    if not (
        isinstance(role, str)
        and isinstance(people, int)
        and 1 <= people <= 5
        and isinstance(ticks, int)
        and ticks > 0
        and isinstance(when, str)
        and isinstance(model, str)
    ):
        return None
    return {
        "id": name,
        "first": role[:50],
        "people": people,
        "title": title[:100] if isinstance(title, str) else None,
        "seconds": ticks // 60,
        "date": when,
        "agents": model != "recorded",
        "attempts": attempts if model != "recorded" else 0,
        "tokens": tokens if model != "recorded" else None,
    }


def recordings(root: Path):
    if not root.is_dir():
        return []
    rows = [r for p in root.iterdir() if (r := entry(root, p.name))]
    return sorted(rows, key=lambda r: (r["date"], r["id"]), reverse=True)
