"""Private scheduling choices and the host's monotonic clock."""

import asyncio
import math
import time
from copy import deepcopy
from typing import Literal

from . import plans
from .decision import Aim, Attempt, Bow, Gaze, Manipulate, Point, Turn, Walk
from .model import Reply


class Control(Reply):
    action: Literal["wait", "speak", "resume", "discard", "continue"]


class Response(plans.Choice):
    action: Manipulate | Aim | Walk | Turn | Gaze | Point | Bow | Control | Attempt
    focus: Literal["ordinary", "watching", "busy"]
    reconsider: Literal[2, 4, 8]


INSTRUCTIONS = (
    plans.instructions(Response)
    + """

Time passes as you decide. Continue leaves any ongoing activity alone and otherwise
keeps you still. A different movement replaces the current one. If you hear speech
your movement may pause. Check your present activity, hands and any paused work.
Choose your attention until your next decision. Ordinary is balanced, watching
notices smaller visual changes, busy ignores more distractions. Choose when to
reconsider on your own (2, 4 or 8 seconds). New sensations, changes of activity
or a regular check may also bring you back. Older pictures show only their own time."""
)


class Mind(plans.Notebook):
    """Keep the actor's own notes. Only the sensor scheduler allocates images."""

    def input(self, packet):
        data = super().input(packet)
        data["images"] = deepcopy(packet["images"])
        data["targets"] = deepcopy(packet["targets"])
        data["actions"].append("continue")
        return data

    def remember(self, packet, answer):
        super().remember(packet, answer)
        self.previous.update(focus=answer["focus"], reconsider=answer["reconsider"])


def ticks(ms, speed):
    return math.floor(ms * 60 * speed / 1000)


def pulse(send, dispatch, elapsed):
    now = send("advance", serial=dispatch["serial"], ticks=elapsed)
    if now != dispatch["packet"]["tick"] + elapsed:
        raise ValueError("Clock diverged from the requested elapsed time")


async def running(send, dispatch, speed, ask, interval=0.1, *, offset=0):
    """Advance at most one worker operation at a time. Time the reply in
    its own task, so catching up on rendering never extends model latency."""
    start = time.monotonic_ns()

    async def measure():
        answer = await ask()
        return answer, math.ceil((time.monotonic_ns() - start) / 1_000_000)

    task = asyncio.create_task(measure())
    elapsed = count = 0
    try:
        while not task.done():
            await asyncio.wait([task], timeout=interval)
            if task.done():
                break
            target = ticks((time.monotonic_ns() - start) // 1_000_000, speed)
            if target > elapsed:
                await asyncio.to_thread(pulse, send, dispatch, offset + target)
                elapsed = target
                count += 1
        answer, ms = await task
    finally:
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
    return answer, {"ms": ms, "pulses": count, "during": elapsed, "speed": speed}


class Clock:
    """A shared or replayed receipt buys exactly the same measured delay."""

    def __init__(self, model, send):
        self.model = model
        self.send = send
        self.db = model.store.db
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS latency (
                receipt INTEGER PRIMARY KEY REFERENCES attempts(id), ms INTEGER,
                pulses INTEGER, during INTEGER, speed REAL
            );
            CREATE TABLE IF NOT EXISTS rendering (
                trial TEXT PRIMARY KEY, ms REAL
            );
        """)

    async def choose(self, key, dispatch, packet, speed):
        async def ask():
            return await self.model.ask(key, packet, INSTRUCTIONS, Response)

        saved = self.db.execute(
            """SELECT attempt, latency.ms FROM decisions
            LEFT JOIN latency ON latency.receipt=decisions.attempt
            WHERE trial=? AND step=? AND job=?""",
            key,
        ).fetchone()
        if saved:
            if saved["ms"] is None:
                raise ValueError("Missing latency for a recorded decision")
            answer, ms = await ask(), saved["ms"]
        else:
            answer, timing = await running(self.send, dispatch, speed, ask)
            receipt = self.model.store.decision(key)["receipt"]
            ms = timing["ms"]
            self.db.execute(
                "INSERT INTO latency VALUES (?,?,?,?,?)",
                (receipt, ms, timing["pulses"], timing["during"], speed),
            )
        elapsed = ticks(ms, speed)
        pulse(self.send, dispatch, elapsed)
        return answer, ms

    def record(self, name, summary, result):
        self.model.store.complete(name, summary, result["archive"])
        self.db.execute("INSERT OR IGNORE INTO rendering VALUES (?,?)", (name, result["renderMs"]))
