"""A finite shared court session. The only subscription switch is --live."""

import argparse
import asyncio
import json
import subprocess
import time
from contextlib import closing
from functools import partial
from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from .character import Session
from .cognition import GUIDANCE, VOICES, Attention, SituatedTurn
from .court import finish
from .expression import FACIAL_MOVEMENT, VisibleChoice
from .locomotion import (
    HANDOVERS,
    POINTING,
    SLIDING,
    WALKING,
    CourtChoice,
    ExchangeChoice,
    GestureChoice,
    PhysicalChoice,
    WalkChoice,
)
from .mind import PERSON, Turn
from .model import Model
from .perspective import INTERPRETATION, PersonalChoice, PerspectiveTurn, recorded_basis
from .posture import POSTURE, PURSUIT, PostureChoice, WatchingChoice
from .sequence import SEQUENCES, SequenceChoice
from .shared import run
from .smoke import smoke
from .social_cases import Script
from .store import Store, compact
from .trials import Playback
from .usage import breakdown, meter
from .worker import worker


class Resident(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)
    role: str = Field(min_length=1, max_length=50)
    identity: str = Field(min_length=1, max_length=900)
    goal: str = Field(min_length=1, max_length=900)
    familiar: list[Annotated[int, Field(ge=0, lt=5)]] | None = Field(default=None, max_length=5)
    knownPlaces: list[Annotated[str, Field(min_length=1, max_length=100)]] | None = Field(
        default=None, max_length=100
    )


class CourtTurn(Turn):
    """Retain the latest revision of finished business alongside ongoing plans."""

    def __init__(self, life, dispatch, activity):
        super().__init__(life, dispatch, activity, images=2, reads=2)
        recent = [n for n in life.intentions() if n["state"] == "complete"]
        self.context["intentions"].extend(
            {key: n[key] for key in ("ref", "id", "tick", "state", "aim", "text")}
            for n in recent[:3]
        )


class DayStore(Store):
    stopped = None

    def reserve(self, *args):
        if self.stopped and self.stopped.is_set():
            raise RuntimeError("Stopped by spectator")
        return super().reserve(*args)


class Day(Session):
    reason = None

    async def ask(self, key, packet):
        try:
            return await super().ask(key, packet)
        except RuntimeError as error:
            message = str(error)
            if message in ("Run request limit reached", "Stopped by spectator"):
                self.reason = self.reason or message
            elif message.startswith(("Subscription login required", "Stopped at ")):
                # Preserve the work already done if a provider refuses later
                # calls. Do not issue a new request after a terminal failure.
                if self.store.stopped is None:
                    raise
                self.store.stopped.set()
                self.reason = self.reason or "Provider stopped. Check the launcher terminal."
                print(message, flush=True)
            else:
                raise
            return None

    reply = CourtChoice
    context = """
You can walk to a familiar place by its exact name from personal.places. Nearby names
are landmarks you recognize at the opening of this turn. They tell you nothing about
who or what is there. On arrival you face the familiar landmark. A hand stays loaded
until a release succeeds. Your body follows a route while you think. A new action interrupts
the previous one. Use null to let it finish. Live at an ordinary human pace. You need
not speak every time you think, or explain your actions to an audience. Keep speech
short enough to utter in a breath. Let others reply. Use "read" only when needed.
"""
    instructions = Session.instructions + context


class Rehearsal(Script):
    def record(self, name, seat, serial, packet):
        # No text interpretation. These controls only consult this person's
        # body and local evidence. Vary the cadence without a shared RNG.
        here = packet["personal"].get("nearby", [])
        places = packet["personal"]["places"]
        index = seat + serial - 1
        cue = next((s for s in reversed(packet["sensations"]) if s.get("words")), None)
        action = None
        if cue and cue.get("bearing") in {"left", "right"}:
            yaw = 45 if cue["bearing"] == "left" else -45
            action = {"yaw": yaw, "pitch": 5, "action": "look"}
        elif packet["self"]["activity"] == "idle":
            start = index % max(1, len(places))
            stop = next((p for p in places[start:] + places[:start] if p not in here), None)
            if stop and (index % 4 != 2 or serial == 1):
                action = {"action": "walk", "place": stop}
            else:
                action = {"yaw": (index * 23) % 63 - 31, "pitch": 8, "action": "look"}
        reply = finish(action=action, delay=3 + index % 3)
        if "mayRevise" in packet:
            reply["finish"]["belief"] = None
            reply["finish"]["face"] = (
                {"smile": 0, "knit": 0, "lift": 0.12, "widen": 0.22, "holdSeconds": 0.7}
                if action and action["action"] == "look"
                else None
            )
        return 650 + (seat * 113 + serial * 71) % 410, reply


def setup(args):
    data = json.loads(args.cast.read_text())
    if not isinstance(data, list) or not 1 <= len(data) <= 5 or not 1 <= args.people <= 5:
        raise ValueError("Choose one to five residents")
    # Only a profile is used in a hosted run. Local preview routes and
    # dialogue from the default file are never offered as decisions.
    cast = [
        Resident.model_validate(person, extra="ignore").model_dump(exclude_none=True)
        for person in data[: args.people]
    ]
    scene = {
        "task": "day",
        "residents": cast,
        "pacedSpeech": True,
        "voiceMemory": True,
        "competingSpeech": True,
        "passing": True,
        "timedOffers": True,
    }
    if getattr(args, "setting", None):
        layout = json.loads(args.setting.read_text())
        if not isinstance(layout, dict) or not layout:
            raise ValueError("Expected a setting")
        scene["setting"] = layout
    else:
        scene.update(decorate=True, responsive=True, northHall=True, bench=True)
    if "setting" in scene or any("knownPlaces" in p or "familiar" in p for p in cast):
        check = subprocess.run(
            ["node", "scripts/check-setting.mjs"],
            input=compact(scene),
            check=False,
            text=True,
            capture_output=True,
            timeout=20,
        )
        if check.returncode:
            raise ValueError("Invalid layout or cast. " + check.stderr.strip()[:250])
    return {
        "scene": scene,
        "memory": getattr(args, "memory", "situated"),
        "backgrounds": [
            {"identity": p["identity"], "sections": [{"title": "My duties", "text": p["goal"]}]}
            for p in cast
        ],
        "speed": args.speed,
        "schedule": {
            "openingOnly": True,
            "detailOnRequest": True,
            "rgbPNG": True,
            "approach": True,
            "coordinated": True,
            "movingScreens": True,
            "facialMovement": True,
            "tracking": getattr(args, "memory", "situated") == "situated",
            "sequences": getattr(args, "memory", "situated") == "situated",
            "sceneMemory": getattr(args, "memory", "situated") == "situated",
            "seating": getattr(args, "memory", "situated") == "situated",
            "interpretation": getattr(args, "memory", "situated") == "situated",
            "slide": True,
            "pointing": True,
            "turns": [args.turns] * len(cast),
            "intervalTicks": round(args.interval * 60),
            "decisionTicks": 60 * args.seconds,
        },
    }


class Recording:
    """Only the spectator sees the joined states. Never include these in packets."""

    def __init__(self, send, directory, config, publish=None):
        self.publish = publish
        self.closed = False
        self.boundary = None
        self.worker = send
        self.directory = directory
        self.data = {"version": 1, "cast": config["scene"]["residents"], "frames": [], "turns": []}
        if "setting" in config["scene"]:
            self.data["title"] = config["scene"]["setting"]["title"]
            self.data["setting"] = config["scene"]["setting"]

    def send(self, op, **args):
        # This part runs on the host thread, outside the offloaded clock pulse.
        if op == "finishSharedTurn" and not self.closed:
            decision = args["route"]["decision"]
            if self.session.reason or self.boundary == decision:
                args["closeAdmissions"] = True
                self.closed = True
                if not self.session.playback:
                    self.session.store.db.execute(
                        "INSERT INTO halt VALUES (?,?)", (decision, self.session.reason)
                    )
                self.data["reason"] = self.session.reason or self.reason
        result = self.worker(op, **args)
        if isinstance(result, dict) and "spectator" in result:
            state = result.pop("spectator")
            frames = self.data["frames"]
            # Local visual feedback can steer gaze between replies. Store
            # each correction as a spectator boundary, even on large jumps.
            for movement in result.pop("eyeMovements", []):
                if frames and movement["tick"] <= frames[-1]["tick"]:
                    raise ValueError("Out of order tracking view")
                frames.append(movement)
                if self.publish:
                    self.publish(movement, None)
            if op == "finishSharedTurn":
                seat = args["route"]["seat"]
                answer = args["answer"] or {}
                self.data["turns"].append(
                    {
                        "seat": seat,
                        "tick": state["tick"],
                        "speech": answer.get("speech"),
                        "action": answer.get("action"),
                        "result": result["result"],
                    }
                )
            # Save every command boundary. Between them the same 60 Hz world
            # can advance without replaying inference or interpolating grips.
            if op != "advanceShared" or result["done"] or state["tick"] - frames[-1]["tick"] >= 60:
                if frames and state["tick"] == frames[-1]["tick"]:
                    frames.pop()
                frames.append(state)
                if self.publish:
                    turn = self.data["turns"][-1] if op == "finishSharedTurn" else None
                    if turn and turn["result"]["status"] == "finished":
                        self.enrich(turn, self.session.store, args["route"])
                    self.publish(state, turn)
        return result

    def enrich(self, turn, store, route):
        serial, seat = route["serial"], route["seat"]
        job = store.db.execute(
            "SELECT job FROM decisions WHERE trial='day' AND step=? AND job LIKE ? "
            "ORDER BY attempt DESC LIMIT 1",
            (serial, f"seat-{seat}-call-%"),
        ).fetchone()[0]
        record = store.decision(("day", serial, job))
        finish = record["answer"]["choice"]["finish"]
        turn.update(
            notes=finish["notes"], thought=finish["thought"], opened=record["input"]["opened"]
        )
        turn["image"] = max(record["input"]["images"], key=lambda im: im["tick"])
        turn["dialogue"] = record["input"]["dialogue"]
        if "recalled" in record["input"]:
            turn["focus"] = record["input"]["intentions"] + record["input"]["recalled"]
            turn["prediction"] = record["input"].get("handPrediction")
            turn["focus"].extend(record["input"].get("beliefs", []))
            for entry in turn["focus"]:
                if entry["kind"] == "sight":
                    image = next(
                        (
                            im
                            for im in record["input"]["images"]
                            if entry["ref"] == f"frame:{im['frame']}"
                            and im["tick"] == entry["tick"]
                        ),
                        None,
                    )
                    if image:
                        entry["picture"] = image["png"]
            if finish.get("belief"):
                turn["belief"] = finish["belief"] | {
                    "ref": f"belief:{serial}",
                    "origin": recorded_basis(record["input"], finish["belief"]["basis"]),
                }

    def export(self, store, summary):
        for turn, step in zip(
            self.data["turns"],
            sorted(summary["steps"], key=lambda s: s["calls"][-1]["answerOrder"]),
            strict=True,
        ):
            assert (step["seat"], step["resolved"]) == (turn["seat"], turn["tick"])
            if step["result"]["status"] == "finished":
                self.enrich(turn, store, step)
        self.data["usage"] = breakdown(store.receipts())
        path = self.directory / "day.json"
        path.with_suffix(".tmp").write_text(compact(self.data))
        path.with_suffix(".tmp").replace(path)
        return path


async def play(args, publish=None, stopped=None, compare_opening=None):
    directory = args.out
    if compare_opening and not args.replay:
        raise ValueError("A memory comparison needs a recording")
    if args.replay and not (directory / "run.sqlite3").exists():
        raise ValueError("Missing recording")
    store = DayStore(directory)
    store.stopped = stopped
    with closing(store.db):
        if args.replay:
            config = store.trials()["day"]["shared"]
            model = Playback(store)
            script = None
        else:
            config = setup(args)
            store.db.execute("CREATE TABLE IF NOT EXISTS halt(decision INTEGER, reason TEXT)")
            if store.receipts():
                raise ValueError("Choose a fresh directory or use --replay")
            script = None if args.live else Rehearsal()
            if script:
                model = Model(store, args.limit, script)
                model.name = "recorded"
            else:
                model = Model(store, args.limit)
                try:
                    await smoke(model)
                except RuntimeError as error:
                    if str(error) != "Stopped by spectator":
                        raise
                    return
                if stopped and stopped.is_set():
                    return
        with worker() as send:
            tape = Recording(send, directory, config, publish)
            session = Day(model, tape.send, playback=args.replay, script=script)
            tape.session = session
            if "setting" in config["scene"]:
                session.instructions = "You are one person. " + PERSON + Day.context
            if config["schedule"].get("approach"):
                session.reply = WalkChoice
                session.instructions += WALKING
            if config["schedule"].get("slide"):
                session.reply = PhysicalChoice
                session.instructions += SLIDING
            if config["schedule"].get("pointing"):
                session.reply = GestureChoice
                session.instructions += POINTING
            if config["scene"].get("timedOffers"):
                session.reply = ExchangeChoice
                session.instructions += HANDOVERS
            if config["schedule"].get("detailOnRequest"):
                session.instructions += """
The observe read gives a fresh, sharper view from your eyes. Time passes and the
new image replaces the old aim. Use it sparingly for small details.
"""
            if config["schedule"].get("movingScreens"):
                session.instructions += """
Open and close can move a sliding panel. Aim at a reachable patch of its face.
Your hand must follow the stroke. After a partial movement, look and aim again.
"""
            if config["schedule"].get("coordinated"):
                session.instructions += """
A deliberate look during walking, waiting, a gesture or hand motion lets that action
continue. You briefly direct your gaze to that spot or angle. A hand movement normally
draws your gaze to its intended contact. Neither follows a moving person automatically.
"""
            if config["scene"].get("pacedSpeech"):
                session.instructions += """
You hear phrases over time and may miss parts of a sentence. Give others time to finish.
If self.speaking, your own earlier line is in progress. You can move or listen as it
continues. Another line cannot start until you finish speaking. Words marked unspoken
were only intended.
"""
            if config["scene"].get("competingSpeech"):
                session.instructions += """
Masked sounds are voices you could not separate from other speech. You can
turn toward a voice to help pick it out. Only audible words are supplied.
"""
            voices = config["scene"].get("voiceMemory", False)
            if voices:
                session.instructions += VOICES
            if config.get("memory"):
                if config["memory"] == "situated":
                    session.turn_type = partial(SituatedTurn, policy=Attention(partners=voices))
                    session.instructions += GUIDANCE
                    if config["schedule"].get("interpretation"):
                        session.reply = PersonalChoice
                        scenes = config["schedule"].get("sceneMemory", False)
                        session.turn_type = partial(
                            PerspectiveTurn,
                            policy=Attention(partners=voices, beliefs=2, scenes=scenes),
                        )
                        if scenes:
                            from .scenes import FAMILIARITY

                            session.instructions += FAMILIARITY
                        session.instructions += INTERPRETATION
                        if config["schedule"].get("facialMovement"):
                            session.reply = VisibleChoice
                            session.instructions += FACIAL_MOVEMENT
                            if config["schedule"].get("seating"):
                                session.reply = PostureChoice
                                session.instructions += POSTURE
                                if config["schedule"].get("tracking"):
                                    session.reply = WatchingChoice
                                    session.instructions += PURSUIT
                                    if config["schedule"].get("sequences"):
                                        session.reply = SequenceChoice
                                        session.instructions += SEQUENCES
                elif config["memory"] == "recent-completions":
                    session.turn_type = CourtTurn
                else:
                    raise ValueError("Unknown memory policy")
                halt = store.db.execute("SELECT * FROM halt").fetchone()
                if halt:
                    tape.boundary, tape.reason = halt
            if compare_opening:
                original = getattr(session, "turn_type", Turn)

                def compare(life, dispatch, activity):
                    recorded = original(life, dispatch, activity)
                    alternative = SituatedTurn(life, dispatch, activity)
                    compare_opening(dispatch, recorded.packet(), alternative.packet())
                    return recorded

                session.turn_type = compare
            try:
                summary = await run(session, "day", config)
            finally:
                print(meter(store.receipts()), flush=True)
            if compare_opening:
                return
            path = tape.export(store, summary)
            print(path, "through tick", tape.data["frames"][-1]["tick"])
            return tape.data.get("reason", "Session complete")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--live", action="store_true")
    modes.add_argument("--replay", action="store_true")
    parser.add_argument("--cast", type=Path, default=Path("src/day/court.json"))
    parser.add_argument("--out", type=Path)
    parser.add_argument(
        "--setting", type=Path, help="Optional JSON floor, fixtures, stations and places"
    )
    parser.add_argument("--memory", choices=["recent-completions", "situated"], default="situated")
    parser.add_argument("--people", type=int, choices=range(1, 6), default=5)
    parser.add_argument("--turns", type=int, default=8)
    parser.add_argument("--seconds", type=int, default=30)
    parser.add_argument("--speed", type=float, default=0.75)
    parser.add_argument("--interval", type=float, default=4)
    parser.add_argument("--limit", type=int, default=80)
    args = parser.parse_args()
    if not (
        1 <= args.turns <= 120
        and 1 <= args.seconds <= 300
        and 0 < args.speed <= 1
        and 0 <= args.interval <= 60
        and 3 <= args.limit <= 1000
    ):
        parser.error("Invalid session limits")
    if args.replay and not args.out:
        parser.error("Replay needs --out")
    args.out = args.out or Path("test-results/day") / time.strftime("%Y%m%d-%H%M%S")
    asyncio.run(play(args))
