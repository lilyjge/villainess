"""A single character and life. Input is private samples and accepted final outputs only."""

import base64
import hashlib
import json
import sqlite3

from .store import compact


def words(value):
    if isinstance(value, dict):
        return " ".join(
            words(v) for k, v in value.items() if k not in ("ref", "sources", "png")
        ).strip()
    if isinstance(value, list):
        return " ".join(map(words, value))
    return value if isinstance(value, str) else ""


# Mirror the actor-facing sensor contract. Never index a diagnostic
# field just because a worker starts supplying it alongside a sample.
FIELDS = {
    "sight": {"frame", "width", "height", "png"},
    "body": {
        "activity",
        "hands",
        "last",
        "paused",
        "speaking",
        "offering",
        "posture",
        "exertion",
        "step",
        "head",
    },
    "hearing": {
        "sound",
        "bearing",
        "strength",
        "words",
        "speaker",
        "similarVoiceAt",
        "continuesAt",
        "masked",
    },
    "touch": {"site", "direction", "strength"},
    "cold": {"strength"},
}


class Life:
    def __init__(self, path, owner, life, background):
        self.indexes = {}  # reconstructible private lookup caches, never shared across lives
        self.db = db = sqlite3.connect(path)
        db.row_factory = sqlite3.Row
        db.executescript("""
            CREATE TABLE IF NOT EXISTS identity (key INTEGER PRIMARY KEY, profile TEXT);
            CREATE TABLE IF NOT EXISTS pictures (digest TEXT PRIMARY KEY, data BLOB);
            CREATE TABLE IF NOT EXISTS history (
                ref TEXT PRIMARY KEY, kind TEXT, tick INTEGER, data TEXT,
                searchable TEXT, digest TEXT, vector BLOB
            );
            CREATE INDEX IF NOT EXISTS moments ON history(tick);
            CREATE INDEX IF NOT EXISTS senses ON history(kind, tick);
            CREATE TABLE IF NOT EXISTS plans (
                id TEXT PRIMARY KEY, source TEXT, updated INTEGER, state TEXT, revision TEXT
            );
            CREATE INDEX IF NOT EXISTS pending ON plans(state, updated);
        """)
        sections = [
            {k: v for k, v in s.items() if k in ("title", "date", "text")}
            for s in background["sections"]
        ]
        profile = compact([owner, life, {"identity": background["identity"], "sections": sections}])
        stored = db.execute("SELECT profile FROM identity").fetchone()
        if stored and stored[0] != profile:
            db.close()
            raise ValueError("Wrong person, life or background")
        with db:
            if not stored:
                db.execute("INSERT INTO identity VALUES (1, ?)", (profile,))
                for i, section in enumerate(sections, 1):
                    ref = f"prior:{i}"
                    text = section["text"]
                    for start in range(0, max(1, len(text)), 1800):
                        entry = dict(section)
                        entry.update(text=text[start : start + 1800], known="before simulation")
                        if start + 1800 < len(text):
                            entry["next"] = f"prior:{i}.{start // 1800 + 2}"
                        self._add(ref, "background", None, entry)
                        ref = entry.get("next")
        self.personal = {
            "identity": background["identity"],
            "sections": [
                {"ref": f"prior:{i}", "title": s["title"]}
                for i, s in enumerate(background["sections"], 1)
            ],
        }

    def _add(self, ref, kind, tick, data, digest=None):
        self.db.execute(
            "INSERT INTO history VALUES (?,?,?,?,?,?,NULL)",
            (ref, kind, tick, compact(data), words(data).casefold(), digest),
        )

    def sample(self, observations):
        if not observations:
            return
        with self.db:
            row = self.db.execute("SELECT coalesce(max(rowid),0) FROM history").fetchone()[0]
            for offset, observation in enumerate(observations, 1):
                kind, tick = observation["sense"], observation["tick"]
                data = {k: v for k, v in observation.items() if k in FIELDS[kind]}
                digest = None
                ref = f"sense:{row + offset}"
                if kind == "sight":
                    ref = f"frame:{data['frame']}"
                    png = base64.b64decode(
                        data.pop("png").removeprefix("data:image/png;base64,"), validate=True
                    )
                    digest = hashlib.sha256(png).hexdigest()
                    self.db.execute("INSERT OR IGNORE INTO pictures VALUES (?,?)", (digest, png))
                self._add(ref, kind, tick, data, digest)

    def cite_hearing(self, cues):
        """Resolve selected sounds against the actual private samples, including same-tick voices."""
        used = set()
        result = []
        for cue in cues:
            if cue["sense"] == "hearing":
                rows = self.db.execute(
                    "SELECT ref,data FROM history WHERE kind='hearing' AND tick=? ORDER BY rowid",
                    (cue["tick"],),
                )
                for ref, data in rows:
                    if ref not in used and cue == {
                        "sense": "hearing",
                        "tick": cue["tick"],
                        **json.loads(data),
                    }:
                        used.add(ref)
                        cue = cue | {"ref": ref}
                        break
            result.append(cue)
        return result

    def remember(self, serial, opened, tick, final, *, spoken=True):
        """Transactional, once per turn. Revisions keep both origin and subsequent sources."""
        ref = f"turn:{serial}"
        with self.db:
            if self.inspect(ref):
                raise ValueError("Turn already written")
            if final.get("speech") and not spoken:
                final = final | {"unspoken": final["speech"], "speech": None}
            if belief := final.get("belief"):
                revision = f"belief:{serial}"
                old = belief["revises"]
                if old:
                    prior = self.inspect(old)
                    if (
                        not prior
                        or prior["kind"] != "belief"
                        or prior["tick"] > opened
                        or self.superseded(old, tick)
                    ):
                        raise ValueError("Stale belief")
                if belief["basis"] != "self":
                    basis = self.inspect(belief["basis"])
                    if (
                        not basis
                        or (basis["tick"] or 0) > tick
                        or basis["kind"] in ("belief", "note")
                    ):
                        raise ValueError("Unknown basis")
                self._add(revision, "belief", tick, belief | {"turn": ref})
                final = final | {"belief": revision}
            self._add(ref, "output", tick, {"opened": opened, **final})
            for index, note in enumerate(final["notes"]):
                origin = note["ref"]
                if origin.startswith("plan:"):
                    row = self.db.execute(
                        "SELECT source FROM plans WHERE id=?", (origin,)
                    ).fetchone()
                    if row is None:
                        raise ValueError("Unknown note")
                    plan, source = origin, json.loads(row[0])
                else:
                    plan = f"plan:{serial}.{index}"
                    source = {"ref": origin, "turn": ref, "opened": opened}
                revision = f"revision:{serial}.{index}"
                self._add(
                    revision,
                    "note",
                    tick,
                    {
                        "id": plan,
                        "turn": ref,
                        "source": source,
                        "sources": final["sources"],
                        "state": note["state"],
                        "aim": note["aim"],
                        "text": note["text"],
                    },
                )
                self.db.execute(
                    "INSERT OR REPLACE INTO plans VALUES (?,?,?,?,?)",
                    (plan, compact(source), tick, note["state"], revision),
                )

    def superseded(self, ref, now):
        return (
            self.db.execute(
                """SELECT 1 FROM history WHERE kind='belief' AND tick <= ?
            AND json_extract(data, '$.revises') = ? LIMIT 1""",
                (now, ref),
            ).fetchone()
            is not None
        )

    def inspect(self, ref):
        row = self.db.execute("SELECT kind,tick,data FROM history WHERE ref=?", (ref,)).fetchone()
        if not row:
            return None
        return {"ref": ref, "kind": row["kind"], "tick": row["tick"], **json.loads(row["data"])}

    def image(self, ref):
        row = self.db.execute(
            """SELECT data FROM pictures WHERE digest=(
            SELECT digest FROM history WHERE ref=?)""",
            (ref,),
        ).fetchone()
        if not row:
            raise ValueError("Missing private image")
        entry = self.inspect(ref)
        return {k: entry[k] for k in ("frame", "tick", "width", "height")} | {
            "mime": "image/png",
            "png": "data:image/png;base64," + base64.b64encode(row[0]).decode(),
        }

    def recent(self, now, kind, count, since=0):
        refs = self.db.execute(
            """SELECT ref FROM history WHERE kind=? AND tick BETWEEN ? AND ?
            ORDER BY tick DESC,rowid DESC LIMIT ?""",
            (kind, since, now, count),
        )
        return [self.inspect(r[0]) for r in refs][::-1]

    def spoken(self, now, count, since=0):
        """Filter intelligible words before limiting, however busy the room."""
        refs = self.db.execute(
            """SELECT ref FROM history WHERE kind='hearing' AND tick BETWEEN ? AND ?
            AND length(json_extract(data,'$.words')) > 0
            ORDER BY tick DESC,rowid DESC LIMIT ?""",
            (since, now, count),
        )
        return [self.inspect(r[0]) for r in refs][::-1]

    def intentions(self, query="", ref=None, *, pending=False, offset=0):
        if ref:
            rows = self.db.execute(
                """SELECT ref FROM history WHERE kind='note'
                AND json_extract(data,'$.id')=? ORDER BY tick DESC,rowid DESC LIMIT 5 OFFSET ?""",
                (ref, offset),
            )
        else:
            rows = self.db.execute(
                """SELECT revision FROM plans JOIN history ON ref=revision
                WHERE instr(searchable,?) AND (?=0 OR state IN ('active','paused','standing'))
                ORDER BY updated DESC, id LIMIT 8 OFFSET ?""",
                (query.casefold(), pending, offset),
            )
        return [self.inspect(r[0]) for r in rows]

    def search(self, query, mode, kind, start, end, offset=0):
        if mode == "similar":
            from .similarity import rank

            if query.startswith("frame:"):
                row = self.db.execute(
                    """SELECT pictures.data FROM pictures JOIN history USING(digest)
                    WHERE ref=?""",
                    (query,),
                ).fetchone()
                if not row:
                    return []
                query = row[0]
            refs = rank(self.db, query, kind, start, end, 8 + offset)[offset:]
        else:
            refs = [
                r[0]
                for r in self.db.execute(
                    """
                SELECT ref FROM history WHERE (? IS NULL OR kind=?)
                AND (tick BETWEEN ? AND ? OR (tick IS NULL AND ?=0)) AND instr(searchable,?)
                ORDER BY tick DESC, rowid DESC LIMIT 8 OFFSET ?
            """,
                    (kind, kind, start, end, start, query.casefold(), offset),
                )
            ]
        return [self.inspect(ref) for ref in refs]

    def around(self, tick):
        # Limit each modality independently so a burst of frames cannot hide a voice.
        refs = self.db.execute(
            """SELECT ref FROM (
            SELECT ref,tick,row_number() OVER (PARTITION BY kind ORDER BY abs(tick-?),rowid) AS n
            FROM history WHERE tick BETWEEN ? AND ?)
            WHERE n <= 3 ORDER BY tick,ref""",
            (tick, tick - 180, tick + 180),
        )
        return [self.inspect(r[0]) for r in refs]
