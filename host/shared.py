"""Run independent milestone 6 turns against one moving world and one request ledger."""

import asyncio
import math
import sqlite3
import time
from contextlib import ExitStack, closing
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path
from tempfile import TemporaryDirectory

from .character import motion, signature
from .life import Life
from .mind import Turn


def elapsed(start_ns):
    return math.ceil((time.monotonic_ns() - start_ns) / 1_000_000)


@dataclass
class Job:
    start: int
    started_ns: int
    measured: bool
    task: asyncio.Task


class Clock:
    """Absolute time in ms at the study speed, including fractional ticks across calls.

    Advance only as far as the earliest possible completion. A rendered exposure
    can stop a pulse early, starting a third call before either of two returns.
    When nobody is thinking, skip directly towards the next event.
    """

    def __init__(self, speed):
        if not 0 < speed <= 1:
            raise ValueError("Invalid clock speed")
        self.rate = Fraction(str(speed)) * 60 / 1000
        self.ms = 0
        self.jobs = {}

    @property
    def tick(self):
        return int(self.ms * self.rate)

    def launch(self, seat, measured, invoke):
        if seat in self.jobs:
            raise ValueError("Already thinking")
        now = time.monotonic_ns()
        self.jobs[seat] = Job(self.ms, now, measured, asyncio.create_task(invoke(now)))

    async def next_event(self, send):
        """Return either new samples and openings, or one completed job in causal order."""
        while True:
            # A fixed or previously measured wait may be zero. Know its duration
            # before pulsing, even if reconstructing its evidence takes real time.
            fixed = [j.task for j in self.jobs.values() if not j.measured]
            if fixed:
                await asyncio.gather(*fixed)
            now = time.monotonic_ns()
            times = []
            waiting = []
            for seat, job in self.jobs.items():
                if job.task.done():
                    delay, _ = job.task.result()
                    if type(delay) is not int or delay < 0:
                        raise ValueError("Invalid recorded delay")
                else:
                    waiting.append(job.task)
                    delay = (now - job.started_ns) // 1_000_000
                times.append((job.start + delay, seat))
            # Stable seat order breaks exact millisecond ties. Physical contacts
            # remain the world's responsibility on the following ticks.
            due, seat = min(times, default=(math.ceil((self.tick + 60) / self.rate), None))
            if due < self.ms:
                raise ValueError("Reply arrived in the simulated past")
            target = min(self.tick + 60, int(due * self.rate))
            if target > self.tick:
                state = await asyncio.to_thread(send, "advanceShared", until=target)
                if not self.tick < state["tick"] <= target:
                    raise ValueError("Worker clock diverged")
                self.ms = math.ceil(state["tick"] / self.rate)
                return state, None
            if seat is not None and self.jobs[seat].task.done():
                self.ms = due
                _, result = self.jobs.pop(seat).task.result()
                return None, (seat, result)
            await asyncio.wait(waiting, timeout=0.08, return_when=asyncio.FIRST_COMPLETED)

    async def close(self):
        # In particular, a quota stop on one seat must not strand another
        # seat's already reserved request or discard its measured wait.
        await asyncio.gather(*(j.task for j in self.jobs.values()), return_exceptions=True)


@dataclass
class Active:
    route: dict
    turn: Turn
    step: dict
    tool: dict | None = None
    exposure: int | None = None


class Encounter:
    def __init__(self, session, name, setup, lives, paths):
        self.session = session
        self.name = name
        self.setup = setup
        self.lives = lives
        self.paths = paths
        self.clock = Clock(setup["speed"])
        self.active = {}
        self.prepared = {}
        self.steps = []
        self.order = 0

    def stamp(self):
        self.order += 1
        return self.order

    def dispatch(self, seat):
        current = self.active[seat]
        session, clock = self.session, self.clock
        calls = current.step["calls"]
        packet = current.turn.packet()
        key = (self.name, current.turn.serial, f"seat-{seat}-call-{len(calls)}")
        prior = session.prior(key)
        script = session.script_for(key)
        call = {"key": list(key), "start": clock.tick, "startMs": clock.ms, "order": self.stamp()}
        calls.append(call)

        async def invoke(started):
            if prior:
                choice = None if prior["unfinished"] else await session.ask(key, packet)
                ms = prior["ms"]
            else:
                if script:
                    ms = script.prepare(key, packet)
                choice = await session.ask(key, packet)
                if not script:
                    ms = elapsed(started)
            digest = session.audit(key, packet, choice, prior)
            if not prior:
                # Persist on receipt, before waiting for any earlier events.
                session.store.db.execute(
                    "INSERT INTO rounds VALUES (?,?,?,?,?,?,?)",
                    (*key, digest, ms, None if choice and "read" in choice else 0, int(not choice)),
                )
            call.update(ms=ms, digest=digest, toolMs=0)
            return ms, choice

        clock.launch(seat, not (prior or script), invoke)

    def read(self, seat, refresh=None):
        current = self.active[seat]
        session = self.session
        tick = self.clock.tick
        call = current.step["calls"][-1]
        key = tuple(call["key"])
        script = session.script_for(key)
        saved = session.prior(key)["tool_ms"]
        if saved is None and session.playback:
            raise ValueError("Missing private read timing")
        tool = current.tool
        query = tool.get("search_memory", {})

        def search():
            # While this job is outstanding, new observations are buffered for
            # this seat. The index sees precisely the history at the read tick.
            life = Life(self.paths[seat], f"seat:{seat}", 1, self.setup["backgrounds"][seat])
            with closing(life.db):
                end = tick if query["toTick"] is None else min(tick, query["toTick"])
                return [
                    row["ref"]
                    for row in life.search(
                        query["query"],
                        query["mode"],
                        query["kind"],
                        query["fromTick"] or 0,
                        end,
                        query["offset"],
                    )
                ]

        async def invoke(started):
            ranked = None
            if not session.playback and query.get("mode") == "similar":
                ranked = await asyncio.to_thread(search)
            session.read(tool, current.turn, tick, refresh, key, self.name, ranked=ranked)
            delay = saved
            if delay is None:
                delay = script.read_ms(key) if script else elapsed(started)
                session.store.db.execute(
                    "UPDATE rounds SET tool_ms=? WHERE trial=? AND step=? AND job=?", (delay, *key)
                )
            call["toolMs"] = delay
            return delay, None

        self.clock.launch(seat, saved is None and not script, invoke)

    def receive(self, seat, choice):
        now = self.clock.tick
        current = self.active[seat]
        call = current.step["calls"][-1]
        if current.tool:
            # The read is complete. It has no effect on the actor's body.
            current.tool = None
            call.update(end=now, endOrder=self.stamp())
            self.dispatch(seat)
            return
        call.update(answer=now, answerOrder=self.stamp())
        if choice and "read" in choice:
            current.tool = choice["read"]
            if "observe" in current.tool:
                current.exposure = self.session.send("observeShared", route=current.route)
                if current.exposure <= now:
                    raise ValueError("Expected a later exposure")
            else:
                self.read(seat)
            return
        final = choice and choice["finish"]
        outcome = self.session.send(
            "finishSharedTurn", route=current.route, answer=motion(final, current.turn.views)
        )
        if outcome["tick"] != now:
            raise ValueError("Wrong arrival tick")
        result = outcome["result"]
        if result.get("prepared"):
            # New decisions for this seat stay closed while the prepared
            # line waits. It cannot count as spoken until its physical onset.
            if seat in self.prepared or result["spoken"] or not final.get("speech"):
                raise ValueError("Invalid speech preparation")
            self.prepared[seat] = (current.step, final)
        elif result["status"] == "finished":
            self.lives[seat].remember(
                current.turn.serial,
                current.step["opened"],
                now,
                final,
                spoken=result.get("spoken", True),
            )
        call.update(end=now, endOrder=call["answerOrder"])
        current.step.update(resolved=now, result=result)
        del self.active[seat]

    def arrive(self, state):
        if len(state["samples"]) != len(self.lives):
            raise ValueError("Missing private channel")
        for seat in state.get("onsets", ()):
            if seat not in self.prepared:
                raise ValueError("Vocal onset without a prepared reply")
            step, final = self.prepared.pop(seat)
            tick = self.clock.tick
            if tick <= step["resolved"] or state["tick"] != tick:
                raise ValueError("Wrong vocal onset tick")
            self.lives[seat].remember(
                step["serial"], step["opened"], step["resolved"], final | {"spokeAt": tick}
            )
            step["result"] = step["result"] | {"spoken": True, "spokeAt": tick}
        for arrival in state["arrivals"]:
            route = {k: arrival[k] for k in ("seat", "serial", "decision")}
            seat = route["seat"]
            tick = self.clock.tick
            if not 0 <= seat < len(self.lives) or arrival["packet"]["tick"] != tick:
                raise ValueError("Stale private view")
            if seat in self.prepared:
                raise ValueError("Unexpected decision while waiting for a gap")
            if arrival["kind"] == "open" and seat not in self.active:
                turn_type = getattr(self.session, "turn_type", Turn)
                turn = turn_type(self.lives[seat], arrival, arrival["activity"])
                step = route | {"opened": tick, "calls": []}
                self.steps.append(step)
                self.active[seat] = Active(route, turn, step)
                self.dispatch(seat)
            elif seat in self.active:
                current = self.active[seat]
                if arrival["kind"] != "view" or route != current.route or current.exposure != tick:
                    raise ValueError("Unexpected observation")
                current.exposure = None
                self.read(seat, arrival)
            else:
                raise ValueError("Unexpected observation")

    async def play(self):
        send = self.session.send
        state = send("startShared", scene=self.setup["scene"], schedule=self.setup["schedule"])
        buffers = [[] for _ in self.lives]
        try:
            while True:
                if state:
                    for seat, (life, batch) in enumerate(
                        zip(self.lives, state["samples"], strict=True)
                    ):
                        current = self.active.get(seat)
                        if current and current.tool and "search_memory" in current.tool:
                            buffers[seat].extend(batch)
                        else:
                            life.sample(batch)
                    self.arrive(state)
                    if state["done"]:
                        if self.active or self.prepared:
                            raise ValueError("World stopped with pending decisions")
                        return send("endShared")
                state, event = await self.clock.next_event(send)
                if event:
                    seat, choice = event
                    self.lives[seat].sample(buffers[seat])
                    buffers[seat].clear()
                    self.receive(seat, choice)
        finally:
            await self.clock.close()


async def run(session, name, setup, *, retain_histories=True):
    """Reconstruct all lives in isolation. Verify before restoring any missing originals."""
    store = session.store
    root = store.directory / "private"
    if root.is_symlink() or Path(name).name != name:
        raise ValueError("Invalid private path")
    root.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=root) as tmp:
        with ExitStack() as stack:
            paths, lives = [], []
            for seat, background in enumerate(setup["backgrounds"]):
                path = Path(tmp) / f"{name}-{seat}.sqlite3"
                paths.append(path)
                life = Life(path, f"seat:{seat}", 1, background)
                lives.append(life)
                stack.callback(life.db.close)
            trial = Encounter(session, name, setup, lives, paths)
            result = await trial.play()
            private = [signature(life.db) for life in lives]
        if session.playback:
            played = {tuple(c["key"]) for step in trial.steps for c in step["calls"]}
            recorded = store.db.execute("SELECT trial,step,job FROM rounds WHERE trial=?", (name,))
            if played != set(map(tuple, recorded)):
                raise ValueError("Replay did not cover every saved call")
        for path, digest in zip(paths, private, strict=True):
            original = root / path.name
            if original.is_symlink():
                raise ValueError("Unexpected link to a private history")
            if original.exists():
                uri = original.resolve().as_uri() + "?mode=ro"
                with closing(sqlite3.connect(uri, uri=True)) as db:
                    if signature(db) != digest:
                        raise ValueError("Private history changed")
        summary = {
            "shared": setup,
            "steps": trial.steps,
            "private": private,
            "counts": result["counts"],
        }
        store.complete(name, summary, result["archive"])
        if not session.playback:
            store.db.execute(
                "CREATE TABLE IF NOT EXISTS rendering(trial TEXT PRIMARY KEY, ms REAL)"
            )
            store.db.execute(
                "INSERT OR IGNORE INTO rendering VALUES (?,?)", (name, result["renderMs"])
            )
        # While the session is running, every resident always has their
        # complete database. A compact recording retains the verified
        # signatures, decisions and physical archive. Never remove an
        # installed history, including during a compact replay.
        if retain_histories:
            for path in paths:
                if not (root / path.name).exists():
                    path.replace(root / path.name)
        return summary
