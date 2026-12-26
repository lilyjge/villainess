"""Recorded controls, hosted trials and replay for the continuous private character."""

import argparse
import asyncio
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace

from . import delivery
from .character import Session, run, signature
from .court_review import export
from .mind import INSTRUCTIONS, Choice
from .model import Model, fingerprint, request
from .rehearsal import command
from .smoke import smoke
from .store import Store, compact
from .stream import original
from .trials import Playback
from .worker import worker

BACKGROUND = {
    "identity": "I am an attendant on duty in the palace gallery.",
    "sections": [
        {"title": "Upbringing", "text": "I grew up in a household of weavers by the river."},
        {
            "title": "Training",
            "date": "Last autumn",
            "text": "I practised receiving guests in the east hall.",
        },
    ],
}


def case(name, scene, turns, *, speed=1 / 16, horizon=0, detail=False, images=4):
    return name, {
        "version": 2,
        "scene": scene,
        "turns": turns,
        "speed": speed,
        "detail": detail,
        "horizon": horizon,
        "images": images,
    }


def suite(recorded, delivery_seconds=30, delivery_turns=24):
    if recorded:
        for label in ("continue", "stop", "late"):
            yield case("walk-" + label, {"task": "stroll"}, 2, speed=1)
        for label in ("before", "after", "timeout"):
            yield case("contact-" + label, {"task": "paper"}, 2, speed=1)
    else:
        yield case("walk", {"task": "stroll"}, 2)
    for label, question, covered, absent in [
        ("visible", "direct", False, False),
        ("silk", "direct", True, False),
        ("claim", "claim", False, False),
        ("incidental", "incidental", False, False),
        ("empty", "direct", False, True),
    ]:
        for red in [False] if absent else [False, True]:
            yield case(
                "box-" + label + ("-red" if red else "-green"),
                {
                    "task": "encounter",
                    "question": question,
                    "alternate": red,
                    "covered": covered,
                    "absent": absent,
                },
                9,
            )
    for trial in original():
        yield case(trial.name, trial.scene, trial.steps, detail=trial.detail)
        if (
            trial.scene["task"] == "gates"
            and trial.scene["motion"] == "walking"
            and not trial.scene["screen"]
        ):
            yield case("normal-" + trial.name, trial.scene, 1, speed=1)
    yield case("swap", {"task": "swap"}, 8)
    for trial in delivery.trials(1):
        name, setup = case(trial.name, trial.scene, delivery_turns)
        yield name, setup | {"decisionTicks": delivery_seconds * 60}
    for activity in ("quiet", "busy", "conversation"):
        yield case(
            activity,
            {"task": "watch", "side": "left", "activity": activity},
            4,
            speed=0.25,
            horizon=720,
        )
    for alternate in (False, True):
        yield case(
            "late-" + ("weight" if alternate else "paper"),
            {"task": "late", "alternate": alternate},
            2,
            speed=1,
        )


def finish(action=None, thought=None, sources=None, notes=None, speech=None, delay=None):
    return {
        "finish": {
            "action": action,
            "thought": thought,
            "sources": sources or [],
            "notes": notes or [],
            "speech": {"text": speech, "volume": "normal"} if speech else None,
            "reconsiderAfterSeconds": delay,
        }
    }


class Script:
    """Fixed attempts for the local control run. Never passed to a subscription session."""

    def prepare(self, key, p):
        name, serial, _ = key
        self.answer, ms = self.record(name, serial, p)
        return ms

    async def __call__(self, **payload):
        if self.answer is None:
            raise TimeoutError
        return SimpleNamespace(
            model="recorded", output_text=compact({"choice": self.answer}), usage=None
        )

    def record(self, name, serial, p):
        task = self.scene["task"]
        frame = p["targets"][0]["frame"]
        n = len(p["reads"])
        if task == "stroll":
            if serial == 2:
                return finish(), 200
            if n == 0:
                return {"read": {"inspect_memory": ["frame:1"]}}, 420
            if n == 1:
                return {"read": {"observe": True}}, 100
            note = {
                "ref": "frame:1",
                "state": "active",
                "aim": "Remember the visitor.",
                "text": "Have we met?",
            }
            stop = (
                {"action": "stop", "activity": p["activity"]} if name != "walk-continue" else None
            )
            return finish(
                stop, "I am unsure.", ["frame:1"], [note], "Perhaps."
            ), 3000 if name == "walk-late" else 300
        if name.startswith("contact-"):
            if serial == 1:
                return finish(
                    {"action": "reach", "hand": "right", "frame": frame, "uv": [0.595, 0.508]},
                    delay=0.5,
                ), 0
            if name == "contact-timeout":
                if n == 0:
                    return {"read": {"read_background": "prior:1"}}, 100
                return None, 900
            return finish({"action": "stop", "activity": p["activity"]}), 700 if name.endswith(
                "before"
            ) else 720
        if task == "encounter":
            if p["opened"] >= 551:
                reads = [
                    {
                        "search_memory": {
                            "query": "box on a table",
                            "mode": "similar",
                            "kind": "sight",
                            "fromTick": None,
                            "toTick": None,
                            "offset": 0,
                        }
                    },
                    {"inspect_memory": ["frame:2"]},
                    {"recall_period": 10},
                    {"review_intentions": {"query": "", "plan": "plan:1.0", "offset": 0}},
                ]
                if n < len(reads):
                    return {"read": reads[n]}, 4000
                return finish(
                    None, "I remember the view.", ["frame:2"], speech="Let me think."
                ), 4000
            if serial == 1:
                note = {
                    "ref": "goal",
                    "aim": "Welcome our guests.",
                    "state": "active",
                    "text": "Greet them.",
                }
                return finish({"action": "bow", "lowerEyes": True}, notes=[note]), 4000
            if any("point out" in s.get("words", "") for s in p["sensations"]):
                return finish({"action": "point", "hand": "left"}), 4000
            return finish(), 4000
        if task == "swap":
            moves = [
                ("reach", "left", [0.398, 0.507]),
                ("reach", "right", [0.625, 0.453]),
                ("place", "right", [0.4, 0.567]),
                ("place", "left", [0.62, 0.5]),
            ]
            if serial <= len(moves):
                verb, hand, uv = moves[serial - 1]
                return finish({"action": verb, "hand": hand, "uv": uv, "frame": frame}), 5000
            return finish(), 5000
        action = command(self, p | {"previous": serial > 1})
        if "uv" in action:
            action = action | {"frame": frame}
        if action["action"] == "continue":
            action = None
        return finish(action), 5000


async def play(session, name, setup):
    task = setup["scene"]["task"]
    if session.script:
        session.script.scene = setup["scene"]

    def key(serial, index, packet):
        # Share measured waits only with a byte-identical request. Keep
        # independent samples for the concealed and absent controls.
        group = name
        if not session.script and session.model.name != "recorded":
            if task == "delivery" or (task == "encounter" and packet["opened"] < 551):
                group = task + "-" + fingerprint(packet)[:24]
            if name.startswith("normal-") and index == 0:
                group = name.removeprefix("normal-")
        return (group, serial, f"round-{index}")

    return await run(
        session,
        name,
        setup,
        BACKGROUND,
        key,
        lambda packet: task == "encounter" and packet["tick"] >= 551,
    )


def verify(store):
    trials = store.trials()

    def calls(name):
        return [
            store.decision(call["key"])["input"]
            for step in trials[name]["steps"]
            for call in step["calls"]
        ]

    def evidence(name):
        path = store.directory / "private" / f"{name}.sqlite3"
        with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
            return db.execute(
                "SELECT ref,kind,tick,data,searchable,digest FROM history ORDER BY rowid"
            ).fetchall()

    def pair(left, right, visible, encounter=False):
        if not visible and trials[left]["private"] != trials[right]["private"]:
            raise ValueError("Hidden cue changed a private stream")
        pixels = []
        for a, b in zip(evidence(left), evidence(right), strict=True):
            if a != b:
                if a[:-1] != b[:-1] or a[1] != "sight":
                    raise ValueError("Unintended change outside private pixels")
                pixels.append(a[2])
        expected = [0, 10, 20, 30] if encounter else [30, 40, 50]
        if pixels != (expected if visible else []):
            raise ValueError("Unexpected signal in the unselected views")
        for a, b in zip(trials[left]["steps"], trials[right]["steps"], strict=True):
            if any(a[k] != b[k] for k in ("opened", "resolved", "result")):
                raise ValueError("Unmatched turn boundaries")
            for x, y in zip(a["calls"], b["calls"], strict=True):
                if any(x[k] != y[k] for k in ("start", "answer", "end", "ms", "toolMs")):
                    raise ValueError("Unmatched call timing")
        changed = []
        for a, b in zip(calls(left), calls(right), strict=True):
            x, y = [request("recorded", p, INSTRUCTIONS, Choice) for p in (a, b)]
            for i, (first, second) in enumerate(
                zip(x["input"][0]["content"][1:], y["input"][0]["content"][1:], strict=True)
            ):
                if first["image_url"] != second["image_url"]:
                    changed.append(a["images"][i]["tick"])
                    first.pop("image_url")
                    second.pop("image_url")
            if encounter and visible:
                # A similarity ranking may itself change with visible pixels.
                for wire in (x, y):
                    facts = json.loads(wire["input"][0]["content"][0]["text"])
                    if facts["reads"]:
                        ranking = facts["reads"][0]["results"]
                        if not any(r["tick"] in (0, 10, 20) for r in ranking):
                            raise ValueError("Visual search missed the early encounter")
                        # Compare the exact reference set, allowing only a
                        # reordering of candidates produced by visible pixels.
                        ranking.sort(key=lambda entry: entry["ref"])
                    wire["input"][0]["content"][0]["text"] = compact(facts)
            if fingerprint(x) != fingerprint(y):
                raise ValueError(f"Unintended difference: {left}, {right}")
        if bool(changed) != visible or any(t != (10 if encounter else 40) for t in changed):
            raise ValueError(f"Wrong visual evidence: {left}, {right}")

    for name, trial in trials.items():
        scene = trial["character"]["scene"]
        if scene["task"] == "gates" and scene["side"] == "left":
            pair(name, name.replace("-left-", "-right-"), not scene["screen"])
        if name.startswith("box-") and name.endswith("-red"):
            pair(name.replace("-red", "-green"), name, not scene["covered"], True)
    for label, expected in [("continue", "none"), ("stop", "issued"), ("late", "obsolete")]:
        name = "walk-" + label
        if trials[name]["steps"][0]["result"]["motion"] != expected:
            raise ValueError("Wrong stop effect")
        packets = calls(name)
        if (
            packets[2]["sensations"] != packets[3]["sensations"]
            or len(packets[3]["intentions"]) != 1
        ):
            raise ValueError("Lost intervening words or final note")
    for label, count in [("before", 0), ("after", 1), ("timeout", 1)]:
        name = "contact-" + label
        archive = json.loads((store.directory / "archives" / f"{name}.json").read_text())
        if sum(e["kind"] == "transfer" for e in archive["effects"]) != count:
            raise ValueError("Incorrect ownership after stop or timeout")
    for name, trial in trials.items():
        scene = trial["character"]["scene"]
        if trial["counts"]["reasoning"]["pauses"]:
            raise ValueError("Unexpected speech reflex")
        if scene["task"] not in ("delivery", "paper", "move", "swap", "late"):
            continue
        tape = json.loads((store.directory / "archives" / f"{name}.json").read_text())
        actor = tape["moments"][0]["state"]["people"][0]["id"]
        own = [e for e in tape["effects"] if e["actor"] == actor]
        expected = {
            "delivery": 1 if scene.get("destination") == "blocked" else 2,
            "swap": 4,
            "move": 2,
            "late": 0,
            "paper": int(name != "contact-before"),
        }
        transfers = sum(e["kind"] == "transfer" for e in own)
        if scene["task"] == "delivery" and "decisionTicks" in trial["character"]:
            first = trial["steps"][0]["opened"]
            cutoff = first + trial["character"]["decisionTicks"]
            if trial["steps"][-1]["opened"] >= cutoff:
                raise ValueError("Started a decision outside the errand window")
            # Short custom windows can end before the prescribed placement.
            can_place = any(
                p["self"]["activity"] == "idle" and p["self"]["hands"]["right"] != "empty"
                for p in calls(name)
            )
            if not can_place:
                expected["delivery"] = 1
        if transfers != expected[scene["task"]]:
            raise ValueError(f"Unexpected recorded transfers in {name}")
        if scene["task"] == "late" and not any(e.get("why") == "miss" for e in own):
            raise ValueError("Late aim followed a moved object")
    print("Matched complete provider inputs and verified walk, contact and timeout controls.")


async def study(
    send,
    directory,
    *,
    live=False,
    replay=False,
    limit=160,
    delivery_seconds=30,
    delivery_turns=24,
):
    if replay and not (directory / "run.sqlite3").exists():
        raise ValueError("Missing character recording")
    store = Store(directory)
    with closing(store.db):
        records = store.trials()
        if any("character" not in row for row in records.values()) or (replay and not records):
            raise ValueError("Expected a character study. Use a separate output directory.")
        if not replay and any((r["model"] == "recorded") == live for r in store.receipts()):
            raise ValueError("Keep recorded and subscription runs in separate directories")
        script = None
        if replay:
            model = Playback(store)
        elif live:
            model = Model(store, limit)
        else:
            script = Script()
            model = Model(store, 1000, script)
            model.name = "recorded"
        session = Session(model, send, playback=replay, script=script)
        if replay:
            cases = [(name, data["character"]) for name, data in store.trials().items()]
        else:
            cases = list(suite(not live, delivery_seconds, delivery_turns))
            if any(
                name in records and records[name]["character"] != setup for name, setup in cases
            ):
                raise ValueError(
                    "Study settings changed. Replay the original or use a fresh --out."
                )
        if live:
            await smoke(model)
        try:
            for name, setup in cases:
                await play(session, name, setup)
                print(f"Matched {name}" if replay else f"Saved {name}", flush=True)
        except RuntimeError:
            # A quota stop can happen between two reads. Leave all completed
            # records inspectable without committing anything from this turn.
            if live and store.trials():
                export(directory)
            raise
        if model.name == "recorded":
            verify(store)
        print(f"{len(store.trials())} trials in {directory}.")
    export(directory)


def prune_private(directory):
    """Only after successful replay and export. Leave the ledger and review intact."""
    root = directory / "private"
    if root.is_symlink():
        raise ValueError("Refusing linked private directory")
    files = []
    ledger = (directory / "run.sqlite3").resolve().as_uri()
    with closing(sqlite3.connect(ledger + "?mode=ro", uri=True)) as db:
        for name, summary in db.execute("SELECT trial,summary FROM trials"):
            path = root / f"{name}.sqlite3"
            if path.parent != root or path.is_symlink() or not path.is_file():
                raise ValueError("Unexpected private path")
            with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as life:
                if signature(life) != json.loads(summary)["private"]:
                    raise ValueError("Private record changed")
            files.append(path)
    size = sum(path.stat().st_size for path in files)
    for path in files:
        path.unlink()
    print(f"Pruned {len(files)} replayable private databases ({size / 2**20:.1f} MiB).")


async def main(args):
    with worker() as send:
        settings = {
            "delivery_seconds": args.delivery_seconds,
            "delivery_turns": args.delivery_turns,
        }
        if args.live:
            await study(send, args.out / "controls", **settings)
        await study(
            send,
            args.out,
            live=args.live,
            replay=args.replay,
            limit=args.limit,
            **settings,
        )
    if args.prune_private:
        prune_private(args.out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--live", action="store_true")
    modes.add_argument("--replay", action="store_true")
    parser.add_argument("--out", type=Path)
    parser.add_argument("--limit", type=int, default=160)
    parser.add_argument(
        "--delivery-seconds",
        type=int,
        default=30,
        help="Simulated time for opening errand turns",
    )
    parser.add_argument("--delivery-turns", type=int, default=24, help="Safety ceiling per errand")
    parser.add_argument(
        "--prune-private",
        action="store_true",
        help="Remove rebuilt private databases after verified replay and review export",
    )
    args = parser.parse_args()
    if min(args.delivery_seconds, args.delivery_turns) < 1:
        parser.error("Errand limits must be positive")
    if args.prune_private and not args.replay:
        parser.error("--prune-private requires --replay")
    args.out = args.out or Path(
        "test-results/court" if args.live else "test-results/court/controls"
    )
    try:
        asyncio.run(main(args))
    except (ValueError, RuntimeError) as exc:
        raise SystemExit(str(exc)) from None
