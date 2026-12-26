"""Drive a private turn on the same worker and simulation clock as the baselines."""

import hashlib
import json
import sqlite3
import time
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from .attention import pulse, running, ticks
from .life import Life
from .mind import INSTRUCTIONS, Choice, Turn
from .model import Unfinished, attempt_request, fingerprint
from .store import compact


class Elapsed:
    """Union of waits since dispatch, plus actual sensor sampling waits."""

    def __init__(self, dispatch, send, speed):
        self.dispatch = dispatch
        self.send = send
        self.speed = speed
        self.ms = self.sample_ticks = 0

    @property
    def elapsed(self):
        return self.sample_ticks + ticks(self.ms, self.speed)

    @property
    def now(self):
        return self.dispatch["packet"]["tick"] + self.elapsed

    def advance(self, through_ms):
        self.ms = max(self.ms, through_ms)
        pulse(self.send, self.dispatch, self.elapsed)

    def refresh(self):
        current = self.send("refresh", serial=self.dispatch["serial"])
        delta = current["packet"]["tick"] - self.now
        if not 1 <= delta <= 10:
            raise ValueError("Invalid observation wait")
        self.sample_ticks += delta
        return current


class Session:
    """Keep replay and transport separate from Life. No evaluator access from a read."""

    instructions = INSTRUCTIONS
    reply = Choice

    def __init__(self, model, send, *, playback=False, script=None):
        self.model = model
        self.send = send
        self.playback = playback
        self.script = script
        self.store = model.store
        if not playback:
            self.store.db.execute("""CREATE TABLE IF NOT EXISTS rounds(
                trial TEXT, step INTEGER, job TEXT, digest TEXT, ms INTEGER, tool_ms INTEGER,
                unfinished INTEGER, PRIMARY KEY (trial,step,job))""")

            self.store.db.execute("""CREATE TABLE IF NOT EXISTS rankings(
                recording TEXT, step INTEGER, job TEXT, query TEXT, refs TEXT,
                PRIMARY KEY (recording,step,job))""")

    def read(self, tool, turn, now, refresh, key, recording, *, ranked=None):
        if tool.get("search_memory", {}).get("mode") != "similar":
            turn.read(tool, now, refresh)
            return
        # Preserve only ordered local references for replay. Re-open every
        # source in the reconstructed life. No encoder needed on playback.
        db = self.store.db
        where = (recording, *key[1:])
        digest = fingerprint([now, tool])
        if self.playback:
            saved = db.execute(
                "SELECT * FROM rankings WHERE recording=? AND step=? AND job=?", where
            ).fetchone()
            if not saved or digest != saved["query"]:
                raise ValueError("Missing recorded similarity query")
            turn.read(tool, now, ranked=json.loads(saved["refs"]))
        else:
            turn.read(tool, now, ranked=ranked)
            refs = [e["ref"] for e in turn.reads[-1]["results"]]
            db.execute(
                "INSERT OR IGNORE INTO rankings VALUES (?,?,?,?,?)", (*where, digest, compact(refs))
            )

    def script_for(self, key):
        """A fixed controller supplies its own wait instead of a measured service delay."""
        return self.script

    def prior(self, key):
        db = self.store.db
        prior = db.execute(
            "SELECT * FROM rounds WHERE trial=? AND step=? AND job=?", key
        ).fetchone()
        if self.playback and not prior:
            raise ValueError("Missing elapsed time")
        if (
            not prior
            and db.execute(
                "SELECT 1 FROM decisions WHERE trial=? AND step=? AND job=?", key
            ).fetchone()
        ):
            raise ValueError("Interrupted while saving wait. Keep the receipt and use a fresh run.")
        return prior

    async def ask(self, key, packet):
        try:
            result = await self.model.ask(key, packet, self.instructions, self.reply)
            return result["choice"]
        except Unfinished:
            return None

    def audit(self, key, packet, choice, prior):
        db = self.store.db
        digest = fingerprint(
            attempt_request(self.store, key, self.model.name, packet, self.instructions, self.reply)
        )
        if prior and prior["digest"] != digest:
            raise ValueError("Changed private input")
        if not choice and not self.playback:
            # An unanswered dispatch has no accepted decision row. Keep the
            # private input for the reviewer alone, without a failed draft.
            db.execute("""CREATE TABLE IF NOT EXISTS unanswered(
                trial TEXT, step INTEGER, job TEXT, packet TEXT,
                PRIMARY KEY (trial,step,job))""")
            db.execute("INSERT OR IGNORE INTO unanswered VALUES (?,?,?,?)", (*key, compact(packet)))
        return digest

    async def decide(self, clock, turn, key, recording):
        packet = turn.packet()
        prior = self.prior(key)
        start = clock.now
        if prior:
            choice = None if prior["unfinished"] else await self.ask(key, packet)
            ms = prior["ms"]
        elif self.script:
            ms = self.script.prepare(key, packet)
            choice = await self.ask(key, packet)
        else:
            choice, timing = await running(
                self.send,
                clock.dispatch,
                clock.speed,
                lambda: self.ask(key, packet),
                offset=clock.elapsed,
            )
            ms = timing["ms"]
        digest = self.audit(key, packet, choice, prior)
        clock.advance(clock.ms + ms)
        turn.life.sample(self.send("drain"))
        answered = clock.now
        tool_ms = 0
        if choice and "read" in choice:
            tool = choice["read"]
            refresh = clock.refresh() if "observe" in tool else None
            if refresh:
                turn.life.sample(refresh["samples"])
            before = time.monotonic_ns()
            self.read(tool, turn, clock.now, refresh, key, recording)
            measured = (time.monotonic_ns() - before) // 1_000_000
            tool_ms = prior["tool_ms"] if prior else (0 if self.script else measured)
            clock.advance(clock.ms + tool_ms)
            turn.life.sample(self.send("drain"))
        if not prior:
            self.store.db.execute(
                "INSERT INTO rounds VALUES (?,?,?,?,?,?,?)",
                (*key, digest, ms, tool_ms, int(choice is None)),
            )
        return choice, {
            "key": list(key),
            "start": start,
            "answer": answered,
            "end": clock.now,
            "ms": ms,
            "toolMs": tool_ms,
            "digest": digest,
        }

    async def think(self, life, state, speed, key_for, last, images, recording="", *, legacy=False):
        dispatch = state["dispatch"]
        serial = dispatch["serial"]
        turn = Turn(life, dispatch, state["activity"], images=images, legacy=legacy)
        clock = Elapsed(dispatch, self.send, speed)
        calls = []
        while True:
            key = key_for(serial, len(calls), turn.packet())
            choice, call = await self.decide(clock, turn, key, recording)
            calls.append(call)
            if not choice or "finish" in choice:
                break
        final = choice and choice["finish"]
        following = self.send("finishTurn", serial=serial, answer=motion(final), last=last)
        if following["resolved"] != clock.now or following["start"] != turn.opening["tick"]:
            raise ValueError("World and character clocks diverged")
        if following["result"]["status"] == "finished":
            life.remember(serial, turn.opening["tick"], clock.now, final)
        return following, {
            "serial": serial,
            "opened": turn.opening["tick"],
            "resolved": clock.now,
            "calls": calls,
            "result": following["result"],
        }


def motion(final, views=None):
    movement = final and {
        k: final[k]
        for k in ("action", "speech", "reconsiderAfterSeconds", "face", "head")
        if k in final
    }
    # A private read can bring back a picture the motion controller did
    # not send on this turn. Verify this exact attachment locally. No
    # memories, goals or other seats' frames cross this boundary.
    a = movement and movement.get("action")
    if a and views and "retrace" in a and a["retrace"] in views:
        movement["recalledFrame"] = a["retrace"]
    return movement


def signature(db):
    """Compare all dated originals and notebook rows, excluding the disposable vector index."""
    digest = hashlib.sha256()
    for sql in (
        "SELECT profile FROM identity",
        "SELECT ref,kind,tick,data,searchable,digest FROM history ORDER BY rowid",
        "SELECT * FROM plans ORDER BY id",
    ):
        for row in db.execute(sql):
            digest.update(compact(list(row)).encode())
    for key, data in db.execute("SELECT digest,data FROM pictures ORDER BY digest"):
        if hashlib.sha256(data).hexdigest() != key:
            raise ValueError("Damaged image")
        digest.update(key.encode())
    return digest.hexdigest()


async def run(session, name, setup, background, key_for, done):
    """Rebuild from recorded decisions on restart. Never mutate an original during replay."""
    store = session.store
    state = session.send(
        "start",
        scene=setup["scene"],
        detail=setup["detail"],
        schedule={
            "policy": "deliberate",
            "legacyCourt": "version" not in setup,
            "decisionTicks": setup.get("decisionTicks"),
            "images": 3 * setup["turns"],
            "horizon": setup["horizon"],
        },
    )
    steps = []
    directory = store.directory / "private"
    directory.mkdir(exist_ok=True)
    original = (directory / f"{name}.sqlite3").resolve()
    with TemporaryDirectory(dir=directory) as tmp:
        path = Path(tmp) / "life.sqlite3"
        while state["dispatch"]:
            # No live Python object, provider conversation or implicit prior context
            # crosses this boundary. The database belongs to this observer and life.
            life = Life(path, "seat:0", 1, background)
            with closing(life.db):
                life.sample(state["samples"])
                last = len(steps) + 1 >= setup["turns"] or done(state["dispatch"]["packet"])
                state, step = await session.think(
                    life,
                    state,
                    setup["speed"],
                    key_for,
                    last,
                    setup["images"],
                    name,
                    legacy="version" not in setup,
                )
                steps.append(step)
                if not state["dispatch"]:
                    life.sample(state["samples"])
                    private = signature(life.db)
        finished = session.send("finish")
        summary = {
            "character": setup,
            "steps": steps,
            "private": private,
            "counts": finished["counts"],
        }
        if original.exists():
            with closing(sqlite3.connect(original.as_uri() + "?mode=ro", uri=True)) as db:
                if signature(db) != private:
                    raise ValueError("Private history changed")
        # Replay verifies the reconstructed signature against the saved trial
        # and checks the archive before restoring any pruned private database.
        store.complete(name, summary, finished["archive"])
        if not original.exists():
            if original.parent != directory.resolve() or directory.is_symlink():
                raise ValueError("Invalid private directory")
            path.replace(original)
    return summary
