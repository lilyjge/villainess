"""A finite shared court session. The only subscription switch is --live."""

import argparse
import asyncio
import json
import subprocess
import time
from contextlib import closing
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from .brief import EDITION
from .character import Session
from .cognition import SituatedTurn
from .court import finish
from .locomotion import CourtChoice
from .mind import Turn
from .model import Model
from .perspective import recorded_basis
from .repertoire import configure
from .shared import run
from .smoke import smoke
from .social_cases import Script
from .store import Store, compact
from .trials import Playback
from .usage import SEAT, TOKEN_STOP, breakdown, budget_used, estimated, meter
from .worker import worker


class Stay(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)
    place: str = Field(min_length=1, max_length=100)
    seconds: int = Field(ge=1, le=3600)
    againAfter: int | None = Field(default=None, ge=1, le=3600)


class Resident(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)
    role: str = Field(min_length=1, max_length=50)
    identity: str = Field(min_length=1, max_length=900)
    goal: str = Field(min_length=1, max_length=900)
    callWords: list[Annotated[str, Field(min_length=1, max_length=48)]] | None = Field(
        default=None, max_length=6
    )
    favourite: str | None = Field(default=None, min_length=1, max_length=100)
    startAt: str | None = Field(default=None, min_length=1, max_length=100)
    bodyScale: float | None = Field(default=None, ge=0.9, le=1.1)
    fabric: int | None = Field(default=None, ge=0, le=0xFFFFFF)
    routine: bool | None = None
    joinWalks: bool | None = None
    socialPreference: Literal["company", "quiet"] | None = None
    stays: list[Stay] | None = Field(default=None, max_length=100)
    familiar: list[Annotated[int, Field(ge=0, lt=5)]] | None = Field(default=None, max_length=5)
    knownPlaces: list[Annotated[str, Field(min_length=1, max_length=100)]] | None = Field(
        default=None, max_length=100
    )


class DayStore(Store):
    stopped = None
    target = None
    exhausted = False

    def check_allowance(self, key):
        if self.stopped and self.stopped.is_set():
            raise RuntimeError("Stopped by spectator")
        if self.target is not None and (
            self.exhausted or budget_used(self.db) + estimated(key[0]) > self.target
        ):
            # Closing the session is irreversible even if a late receipt
            # releases a reservation. Finish requests already admitted.
            self.exhausted = True
            raise RuntimeError(TOKEN_STOP)


class Day(Session):
    reason = None
    local = None

    def roles(self, residents):
        self.seats = tuple(bool(p.get("routine")) for p in residents)
        self.local = Rehearsal() if any(self.seats) else None

    def script_for(self, key):
        if self.local is not None:
            match = SEAT.fullmatch(key[2])
            if not match or int(match[1]) >= len(self.seats):
                raise ValueError("Unrecognized decision route")
            if self.seats[int(match[1])]:
                return self.local
        return self.script

    def local_choice(self, key, packet):
        # Keep this resident's complete evidence on disk for deterministic
        # replay. A NULL attempt is an explicit local choice, never a bill.
        if self.playback:
            row = self.store.decision(key)
            if row["input"] != packet or row["receipt"] is not None:
                raise ValueError("Changed local evidence or decision source")
            value = row["answer"]
        else:
            if self.store.stopped and self.store.stopped.is_set():
                raise RuntimeError("Stopped by spectator")
            value = {"choice": self.local.answer.get()}
        checked = self.reply.model_validate(value)
        checked.check(packet)
        answer = checked.model_dump(mode="json")
        if not self.playback:
            self.store.db.execute(
                "INSERT INTO decisions(trial,step,job,packet,answer,attempt) VALUES (?,?,?,?,?,NULL)",
                (*key, compact(packet), compact(answer)),
            )
        return answer["choice"]

    async def ask(self, key, packet):
        try:
            if self.local is not None and self.script_for(key) is self.local:
                return self.local_choice(key, packet)
            if not self.playback and not self.script and "localRoute" in packet.get("personal", {}):
                raise ValueError("Unexpected local route in a model request")
            return await super().ask(key, packet)
        except RuntimeError as error:
            message = str(error)
            if message in ("Run request limit reached", "Stopped by spectator", TOKEN_STOP):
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
            if "localRoute" in packet["personal"]:
                stop = (packet["personal"]["localRoute"] or {}).get("place")
            else:
                start = index % max(1, len(places))
                stop = next((p for p in places[start:] + places[:start] if p not in here), None)
            if stop and (index % 4 != 2 or serial == 1):
                action = {"action": "walk", "place": stop}
            else:
                action = {"yaw": (index * 23) % 63 - 31, "pitch": 8, "action": "look"}
        reply = finish(action=action, delay=3 + index % 3)
        if "mayRevise" in packet:
            reply["finish"]["belief"] = None
            reply["finish"]["head"] = (
                {"axis": "pitch", "degrees": 7, "cycles": 1}
                if cue and cue.get("bearing") == "ahead" and not packet["self"].get("head")
                else None
            )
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
    if getattr(args, "live", False) and all(p.get("routine") for p in cast):
        raise ValueError("Every resident is local. Record a rehearsal or enable a model role.")
    scene = {
        "task": "day",
        "residents": cast,
        "pacedSpeech": True,
        "voiceMemory": "phrases",
        "competingSpeech": True,
        "turnTaking": True,
        "socialGaze": "motion",
        "passing": "adaptive",
        "timedOffers": True,
        "balanced": True,
        "planted": True,
        "momentum": True,
        "pivots": True,
        "inertia": True,
        "interoception": True,
        "eyeHead": True,
        "lowReach": True,
        "leanReach": True,
        "gatherSleeves": True,
        "followHand": True,
        "dynamics": True,
        "avoidance": True,
        "contactRoutes": True,
        "carryLoads": True,
        "loadDynamics": "impacts",
    }
    if getattr(args, "setting", None):
        layout = json.loads(args.setting.read_text())
        if not isinstance(layout, dict) or not layout:
            raise ValueError("Expected a setting")
        scene["setting"] = layout
    else:
        scene.update(
            decorate=True, responsive=True, northHall=True, bench=True, screens=True, joinery=True
        )
    if "setting" in scene or any(
        {
            "knownPlaces",
            "familiar",
            "favourite",
            "startAt",
            "fabric",
            "bodyScale",
            "callWords",
            "stays",
        }
        & p.keys()
        for p in cast
    ):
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
    target = getattr(args, "target_tokens", None)
    if target is not None and (type(target) is not int or target < 10000):
        raise ValueError("Token target must be at least 10000")
    memory = getattr(args, "memory", "situated")
    situated = memory == "situated"
    return {
        "scene": scene,
        "memory": memory,
        **({"targetTokens": target} if target is not None else {}),
        **({"guidance": EDITION} if situated else {}),
        "backgrounds": [
            {"identity": p["identity"], "sections": [{"title": "My duties", "text": p["goal"]}]}
            for p in cast
        ],
        "speed": args.speed,
        "schedule": {
            "openingOnly": True,
            "detailOnRequest": True,
            "rgbPNG": True,
            "daySkin": 2,
            "approach": True,
            "visibleClearance": True,
            "predictMotion": situated,
            "coordinated": True,
            "movingScreens": True,
            "portableSupports": True,
            "facialMovement": True,
            "tracking": situated,
            "following": situated,
            "guidedReach": situated,
            "handChange": situated,
            "impulses": situated,
            "steps": situated,
            "pendingGrip": situated,
            "sequences": situated,
            "retrace": situated,
            "headMovement": situated,
            "writing": situated,
            "glimpses": "edges" if situated else False,
            "briefMotion": situated,
            "faceOrientation": situated,
            "sceneMemory": situated,
            "appearanceMemory": situated,
            "visitMemory": "voices" if situated else False,
            "passingLooks": situated,
            "footsteps": situated,
            "gestureLooks": "dense" if situated else False,
            "localRoutes": [
                not getattr(args, "live", False) or bool(p.get("routine")) for p in cast
            ],
            "exchangeMemory": situated,
            "seating": situated,
            "interpretation": situated,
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
        self.target = config.get("targetTokens")
        self.waiting = {}
        self.show_earlier = config.get("schedule", {}).get("glimpses", False)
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
                if result["result"].get("prepared"):
                    if seat in self.waiting:
                        raise ValueError("Duplicate prepared speech")
                    self.waiting[seat] = self.data["turns"][-1]
            for seat in result.get("onsets", ()):
                turn = self.waiting.pop(seat)
                when = state["tick"]
                if state["people"][seat].get("speechFrom") != when:
                    raise ValueError("Vocal onset disagrees with the body")
                turn["result"] = turn["result"] | {"spoken": True, "spokeAt": when}
            # Save every command boundary. Between them the same 60 Hz world
            # can advance without replaying inference or interpolating grips.
            if (
                op != "advanceShared"
                or result["done"]
                or result.get("onsets")
                or state["tick"] - frames[-1]["tick"] >= 60
            ):
                if frames and state["tick"] == frames[-1]["tick"]:
                    frames.pop()
                frames.append(state)
                if self.publish:
                    turn = self.data["turns"][-1] if op == "finishSharedTurn" else None
                    if turn and turn["result"]["status"] == "finished":
                        self.enrich(turn, self.session.store, args["route"])
                    self.publish(state, dict(turn) if turn else None)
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
        personal = record["input"]["personal"]
        if brief := personal.get("briefMotion"):
            turn["briefMotion"] = brief
        if front := personal.get("possibleFrontalView"):
            turn["possibleFrontalView"] = front
        if cue := personal.get("possibleAddress"):
            turn["possibleAddress"] = cue
        if stops := personal.get("recentStops"):
            turn["recentStops"] = stops
        if local := personal.get("localRoute"):
            action = turn.get("action") or {}
            if action.get("action") == "walk" and action.get("place") == local["place"]:
                turn["routeReason"] = local["reason"]
        if "recalled" in record["input"]:
            turn["focus"] = record["input"]["intentions"] + record["input"]["recalled"]
            turn["prediction"] = record["input"].get("handPrediction")
            turn["focus"].extend(record["input"].get("beliefs", []))
            action = finish.get("action") or {}
            if "retrace" in action:
                ref = f"frame:{action['retrace']}"
                remembered = next(
                    i for i in record["input"]["images"] if i["frame"] == action["retrace"]
                )
                if not any(e["ref"] == ref for e in turn["focus"]):
                    turn["focus"].append(
                        {"ref": ref, "kind": "sight", "reason": "view", "tick": remembered["tick"]}
                    )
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
            if self.show_earlier:
                shown = {e["ref"] for e in turn["focus"] if e.get("picture")}
                # Show only actual attachments. An earlier picture is useful
                # evidence even when its depth is no longer eligible for aim.
                for image in record["input"]["images"]:
                    if (
                        image["tick"] < turn["image"]["tick"]
                        and f"frame:{image['frame']}" not in shown
                    ):
                        turn["earlierImage"] = image
                        break
            if finish.get("belief"):
                turn["belief"] = finish["belief"] | {
                    "ref": f"belief:{serial}",
                    "origin": recorded_basis(record["input"], finish["belief"]["basis"]),
                }

    def export(self, store, summary):
        if self.waiting:
            raise ValueError("Recording ended with unspoken prepared speech")
        for turn, step in zip(
            self.data["turns"],
            sorted(summary["steps"], key=lambda s: s["calls"][-1]["answerOrder"]),
            strict=True,
        ):
            assert (step["seat"], step["resolved"]) == (turn["seat"], turn["tick"])
            if step["result"]["status"] == "finished":
                self.enrich(turn, store, step)
        self.data["usage"] = breakdown(store.receipts(), self.target)
        if all(p.get("routine") for p in self.data["cast"]):
            self.data["usage"]["model"] = "recorded"
        path = self.directory / "day.json"
        path.with_suffix(".tmp").write_text(compact(self.data))
        path.with_suffix(".tmp").replace(path)
        return path


async def play(
    args, publish=None, stopped=None, compare_opening=None, *, comparison_turn=SituatedTurn
):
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
            model = Playback(
                store, local_only=all(p.get("routine") for p in config["scene"]["residents"])
            )
            script = None
        else:
            config = setup(args)
            store.target = config.get("targetTokens")
            store.db.execute("CREATE TABLE IF NOT EXISTS halt(decision INTEGER, reason TEXT)")
            if (
                store.receipts()
                or store.db.execute(
                    "SELECT 1 FROM decisions UNION ALL SELECT 1 FROM trials LIMIT 1"
                ).fetchone()
            ):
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
                    if str(error) == TOKEN_STOP:
                        print("Token target reached during image checks.", flush=True)
                        return
                    if str(error) != "Stopped by spectator":
                        raise
                    return
                if stopped and stopped.is_set():
                    return
        with worker() as send:
            tape = Recording(send, directory, config, publish)
            session = Day(model, tape.send, playback=args.replay, script=script)
            tape.session = session
            session.roles(config["scene"]["residents"])
            configure(session, config)
            if config.get("memory"):
                halt = store.db.execute("SELECT * FROM halt").fetchone()
                if halt:
                    tape.boundary, tape.reason = halt
            if compare_opening:
                original = getattr(session, "turn_type", Turn)

                def compare(life, dispatch, activity):
                    recorded = original(life, dispatch, activity)
                    alternative = comparison_turn(life, dispatch, activity)
                    compare_opening(dispatch, recorded.packet(), alternative.packet())
                    return recorded

                session.turn_type = compare
            try:
                summary = await run(
                    session, "day", config, retain_histories=not getattr(args, "compact", False)
                )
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
        "--compact",
        action="store_true",
        help="Retain the ledger, archive and viewer. Rebuild separate histories with --replay on the original renderer.",
    )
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
    parser.add_argument(
        "--target-tokens",
        type=int,
        help="Optional soft target for reported usage plus estimated reservations (minimum 10000). A rehearsal uses estimates only.",
    )
    args = parser.parse_args()
    if not (
        1 <= args.turns <= 120
        and 1 <= args.seconds <= 300
        and 0 < args.speed <= 1
        and 0 <= args.interval <= 60
        and 3 <= args.limit <= 1000
        and (args.target_tokens is None or args.target_tokens >= 10000)
    ):
        parser.error("Invalid session limits")
    if args.replay and not args.out:
        parser.error("Replay needs --out")
    args.out = args.out or Path("test-results/day") / time.strftime("%Y%m%d-%H%M%S")
    asyncio.run(play(args))
