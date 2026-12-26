"""A finite shared court session. The only subscription switch is --live."""

import argparse
import asyncio
import json
import time
from contextlib import closing
from pathlib import Path
from typing import Literal

from .character import Session
from .court import finish
from .mind import BodyCommand, Choice, Final, Finish, Read
from .model import InvalidReply, Model, Reply
from .shared import run
from .smoke import smoke
from .social_cases import Script
from .store import Store, compact
from .trials import Playback
from .worker import worker


class Destination(Reply):
    place: str
    action: Literal["walk"]


class CourtFinal(Final):
    action: BodyCommand | Destination | None


class CourtFinish(Finish):
    finish: CourtFinal


class CourtChoice(Choice):
    choice: Read | CourtFinish

    def check(self, packet):
        super().check(packet)
        if isinstance(self.choice, CourtFinish):
            action = self.choice.finish.action
            if isinstance(action, Destination) and action.place not in packet["personal"]["places"]:
                raise InvalidReply("Unfamiliar destination")


class Day(Session):
    reply = CourtChoice
    instructions = Session.instructions + """
You can walk to a familiar place by its exact name from personal.places. Nearby names
are landmarks you recognize at the opening of this turn. They tell you nothing about
who or what is there. On arrival you face the familiar landmark. A hand stays loaded
until a release succeeds. Your body follows a route while you think. A new action interrupts
the previous one. Use null to let it finish. Live at an ordinary human pace. You need
not speak every time you think, or explain your actions to an audience. Keep speech
short enough to utter in a breath. Let others reply. Use "read" only when needed.
"""


class Rehearsal(Script):
    def record(self, name, seat, serial, packet):
        place = packet["personal"]["places"][seat]
        return 800, finish(
            action={"action": "walk", "place": place} if serial == 1 else None,
            speech="Good morning." if seat == 0 and serial == 1 else None,
            delay=3,
        )


def setup(args):
    cast = json.loads(args.cast.read_text())[: args.people]
    if not 1 <= len(cast) <= 5:
        raise ValueError("Choose one to five residents")
    for person in cast:
        for key in ("role", "identity", "goal"):
            if not isinstance(person.get(key), str) or not 0 < len(person[key].strip()) <= 900:
                raise ValueError(f"Expected a short {key}")
    return {
        "scene": {"task": "day", "residents": cast},
        "backgrounds": [
            {"identity": p["identity"], "sections": [{"title": "My duties", "text": p["goal"]}]}
            for p in cast
        ],
        "speed": args.speed,
        "schedule": {
            "turns": [args.turns] * len(cast),
            "intervalTicks": round(args.interval * 60),
            "decisionTicks": 60 * args.seconds,
        },
    }


def meter(store):
    calls = store.receipts()
    return {
        "attempts": len(calls),
        "retries": sum(r["retry"] > 0 for r in calls),
        "images": sum(r["images"] for r in calls),
        "tokens": sum((r["usage"] or {}).get("total_tokens", 0) for r in calls),
        "unreported": sum(not r["usage"] for r in calls),
        "model": calls[0]["model"] if calls else None,
    }


class Recording:
    """Only the spectator sees the joined states. Never include these in packets."""

    def __init__(self, send, directory, config):
        self.worker = send
        self.directory = directory
        self.data = {"version": 1, "cast": config["scene"]["residents"], "frames": [], "turns": []}

    def send(self, op, **args):
        result = self.worker(op, **args)
        if isinstance(result, dict) and "spectator" in result:
            state = result.pop("spectator")
            frames = self.data["frames"]
            if op == "finishSharedTurn":
                seat = args["route"]["seat"]
                answer = args["answer"] or {}
                self.data["turns"].append({
                    "seat": seat, "tick": state["tick"], "speech": answer.get("speech"),
                    "action": answer.get("action"), "result": result["result"],
                })
            # Save every command boundary. Between them the same 60 Hz world
            # can advance without replaying inference or interpolating grips.
            if op != "advanceShared" or result["done"] or state["tick"]-frames[-1]["tick"] >= 60:
                if frames and state["tick"] == frames[-1]["tick"]:
                    frames.pop()
                frames.append(state)
        return result

    def export(self, store, summary):
        for turn, step in zip(self.data["turns"], sorted(summary["steps"],key=lambda s:s["calls"][-1]["answerOrder"]),strict=True):
            assert (step["seat"], step["resolved"]) == (turn["seat"], turn["tick"])
            if step["result"]["status"] == "finished":
                record = store.decision(step["calls"][-1]["key"])
                finish = record["answer"]["choice"]["finish"]
                turn.update(notes=finish["notes"], thought=finish["thought"], opened=step["opened"])
                turn["image"] = record["input"]["images"][-1]
        self.data["usage"] = meter(store)
        path = self.directory / "day.json"
        path.with_suffix(".tmp").write_text(compact(self.data))
        path.with_suffix(".tmp").replace(path)
        return path


async def play(args):
    directory = args.out
    if args.replay and not (directory / "run.sqlite3").exists():
        raise ValueError("Missing recording")
    store = Store(directory)
    with closing(store.db):
        if args.replay:
            config = store.trials()["day"]["shared"]
            model = Playback(store)
            script = None
        else:
            config = setup(args)
            if store.receipts():
                raise ValueError("Choose a fresh directory or use --replay")
            script = None if args.live else Rehearsal()
            if script:
                model = Model(store, 1000, script)
                model.name = "recorded"
            else:
                model = Model(store, args.limit)
                await smoke(model)
        with worker() as send:
            tape = Recording(send, directory, config)
            session = Day(model, tape.send, playback=args.replay, script=script)
            try:
                summary = await run(session, "day", config)
            finally:
                print(meter(store), flush=True)
            print(tape.export(store, summary), "through tick", tape.data["frames"][-1]["tick"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--live", action="store_true")
    modes.add_argument("--replay", action="store_true")
    parser.add_argument("--cast", type=Path, default=Path("src/day/court.json"))
    parser.add_argument("--out", type=Path)
    parser.add_argument("--people", type=int, choices=range(1,6), default=5)
    parser.add_argument("--turns", type=int, default=8)
    parser.add_argument("--seconds", type=int, default=30)
    parser.add_argument("--speed", type=float, default=.5)
    parser.add_argument("--interval", type=float, default=3)
    parser.add_argument("--limit", type=int, default=80)
    args = parser.parse_args()
    if not (1<=args.turns<=120 and 1<=args.seconds<=300 and 0<args.speed<=1 and
            0<=args.interval<=60 and 3<=args.limit<=1000):
        parser.error("Invalid session limits")
    if args.replay and not args.out:
        parser.error("Replay needs --out")
    args.out = args.out or Path("test-results/day") / time.strftime("%Y%m%d-%H%M%S")
    asyncio.run(play(args))
