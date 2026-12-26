"""One pending physical decision at a time, optionally several per conscious turn."""

import json
import subprocess
import time
from contextlib import contextmanager

from ..attention import running
from ..character import Elapsed, Session
from ..model import Unfinished, attempt_request, fingerprint
from ..store import compact
from .mind import StudyTurn, contract


@contextmanager
def worker():
    with subprocess.Popen(
        ["node", "scripts/embodiment.mjs"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    ) as process:

        def send(op, **args):
            process.stdin.write(compact(dict(op=op, **args)) + "\n")
            process.stdin.flush()
            line = process.stdout.readline()
            if not line:
                raise RuntimeError("Embodiment worker stopped")
            return json.loads(line)

        try:
            yield send
        finally:
            process.stdin.close()
            if process.wait(timeout=20):
                raise RuntimeError("Visual study failed")


class Experiment(Session):
    def __init__(self, model, exchange, options, **kwargs):
        self.options = options
        self.frames = {}

        def send(op, **args):
            if op == "start":
                args = {
                    "options": {
                        k: options[k] for k in ("scene", "level", "history") if k in options
                    }
                }
            result = exchange(op, **args)
            if op == "finish":
                result["counts"]["feedbackDigest"] = fingerprint(self.frames)
            if op == "drain" or isinstance(result, dict) and "samples" in result:
                samples = result if op == "drain" else result["samples"]
                for sample in samples:
                    if "sense" not in sample:
                        frame = sample["frame"]
                        if frame in self.frames:
                            raise ValueError("Repeated exposure")
                        self.frames[frame] = sample
                samples[:] = [s for s in samples if "sense" in s]
            return result

        super().__init__(model, send, **kwargs)

    async def rapid(self, clock, turn, key, recording):
        # As in Session.decide, reserve before dispatch and replay the measured
        # wait including retries. Each request binds the actual alternate schema.
        packet = turn.packet()
        instructions, reply = contract(turn.mode)
        db = self.store.db
        prior = db.execute(
            "SELECT * FROM rounds WHERE trial=? AND step=? AND job=?", key
        ).fetchone()
        if self.playback and not prior:
            raise ValueError("Missing clock receipt")
        digest = fingerprint(
            attempt_request(self.store, key, self.model.name, packet, instructions, reply)
        )
        if prior and prior["digest"] != digest:
            raise ValueError("Changed early-command input")

        async def ask():
            try:
                return (await self.model.ask(key, packet, instructions, reply))["choice"]
            except Unfinished:
                return None

        start = clock.now
        if prior:
            choice = None if prior["unfinished"] else await ask()
            ms = prior["ms"]
        elif self.script:
            ms = self.script.prepare(key, packet)
            choice = await ask()
        else:
            if self.store.previous(key, digest) is not None:
                raise ValueError("Interrupted before recording wait")
            choice, timing = await running(
                self.send, clock.dispatch, clock.speed, ask, offset=clock.elapsed
            )
            ms = timing["ms"]
        if not choice and not self.playback:
            db.execute("""CREATE TABLE IF NOT EXISTS unanswered(
                trial TEXT, step INTEGER, job TEXT, packet TEXT,
                PRIMARY KEY (trial,step,job))""")
            db.execute("INSERT OR IGNORE INTO unanswered VALUES (?,?,?,?)", (*key, compact(packet)))
        clock.advance(clock.ms + ms)
        turn.life.sample(self.send("drain"))
        answer = clock.now
        tool_ms = 0
        if choice and "read" in choice:
            tool = choice["read"]
            refresh = clock.refresh() if "observe" in tool else None
            if refresh:
                turn.life.sample(refresh["samples"])
            before = time.monotonic_ns()
            self.read(tool, turn, clock.now, refresh, key, recording)
            tool_ms = (
                prior["tool_ms"]
                if prior
                else (0 if self.script else (time.monotonic_ns() - before) // 1_000_000)
            )
            clock.advance(clock.ms + tool_ms)
            turn.life.sample(self.send("drain"))
        if not prior:
            db.execute(
                "INSERT INTO rounds VALUES (?,?,?,?,?,?,?)",
                (*key, digest, ms, tool_ms, int(choice is None)),
            )
        return choice, {
            "key": list(key),
            "start": start,
            "answer": answer,
            "end": clock.now,
            "ms": ms,
            "toolMs": tool_ms,
            "digest": digest,
        }

    async def think(self, life, state, speed, key_for, last, images, recording="", *, legacy=False):
        turn = StudyTurn(life, state, images, self.options, self.frames)
        calls = []
        orders = []
        dispatch = state["dispatch"]
        clock = Elapsed(dispatch, self.send, speed)
        while True:
            serial = dispatch["serial"]
            key = key_for(turn.serial, len(calls), turn.packet())
            decide = self.decide if turn.mode == "A" else self.rapid
            choice, call = await decide(clock, turn, key, recording)
            calls.append(call)
            if choice and "read" in choice:
                continue
            early = choice and "act" in choice
            continuing = early and turn.mode == "C"
            final = choice and choice.get("finish")
            if early:
                final = {
                    "action": choice["act"],
                    "speech": None,
                    "thought": None,
                    "notes": [],
                    "sources": [],
                    "reconsiderAfterSeconds": None,
                }
            motion = final and {k: final[k] for k in ("action", "speech", "reconsiderAfterSeconds")}
            if early:
                # Renew the physical lease on the next ordinary exposure.
                motion["reconsiderAfterSeconds"] = 1 / 60
            if (
                self.model.name == "recorded"
                and final
                and any(n["state"] == "complete" for n in final["notes"])
            ):
                last = True
            state = self.send(
                "finishTurn", serial=serial, answer=motion, last=bool(last and not continuing)
            )
            if state["start"] != dispatch["packet"]["tick"] or state["resolved"] != clock.now:
                raise ValueError("Clock drift")
            result = state["result"]
            orders.append(
                {
                    "actor": 0,
                    "decision": serial,
                    "tick": clock.now,
                    "call": len(calls) - 1,
                    "result": result,
                }
            )
            if result["status"] == "finished":
                life.remember(serial, turn.opening["tick"], clock.now, final)
            if not continuing or result["status"] != "finished":
                break
            life.sample(state["samples"])
            turn.continue_after(choice["act"], clock.now, state)
            dispatch = state["dispatch"]
            clock = Elapsed(dispatch, self.send, speed)
        return state, {
            "serial": turn.serial,
            "opened": turn.opening["tick"],
            "resolved": clock.now,
            "calls": calls,
            "orders": orders,
            "result": result,
        }
