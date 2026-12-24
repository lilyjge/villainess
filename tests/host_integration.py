"""Known commands over the same Python/Chromium channel as a live decision."""

import argparse
import asyncio
import json
import subprocess
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from host import continuous, delivery, rehearsal, stream
from host.attention import Clock, pulse, ticks
from host.model import Model
from host.review import export
from host.store import Store
from host.trials import (
    continuity,
    gates,
    guide_trials,
    memory_controls,
    play,
    preflight,
    replay,
    tasks,
)
from host.worker import worker


class Recording:
    def __init__(self):
        self.count = 0
        self.actions = []
        self.indication = "none"

    async def __call__(self, **payload):
        self.count += 1
        # Only the supplied frame numbers and the prerecorded commands matter.
        # Test answers are never persisted to the live study or sent anywhere.
        content = payload["input"][0]["content"]
        data = json.loads(content[0]["text"])
        assert len(content) == 1 + len(data["images"])
        schema = payload["text"]["format"]["name"]
        if schema == "Description":
            assert set(data) == {"images"}
            answer = {"text": "Hands briefly move.", "frames": [5]}
        elif schema == "Direction":
            answer = {"direction": "unclear"}
        else:
            action = self.actions.pop(0)
            if "uv" in action:
                action = action | {"frame": data["images"][-1]["frame"]}
            answer = {
                "observation": "Recorded test.",
                "indication": self.indication,
                "intention": "Test the controller.",
                "evidence": ["self"],
                "action": action,
                "speech": None,
            }
            if schema == "Reflection":
                answer.update(guess=None, progress="uncertain")
            if schema == "Choice":
                first = not data["plans"]
                released = data["self"]["last"] == "release"
                assert first == (data["previous"] is None)
                assert len(data["targets"]) == 1
                answer.update(
                    guess=None,
                    changes=[
                        {
                            "ref": "cue:0" if first else "plan:1",
                            "aim": "Carry the item across",
                            "confirmed": data["self"]["last"],
                            "state": "complete" if released else "active",
                            "next": None if released else "Check the surface",
                            "reason": None,
                        }
                    ],
                )
        return SimpleNamespace(model="recorded", output_text=json.dumps(answer), usage=None)


async def check_delivery(directory, send):
    store = Store(directory)
    recorded = Recording()
    model = Model(store, 44, recorded)
    model.name = "recorded"
    delivery.controls(send, model.name)
    reach = {"action": "reach", "hand": "right", "uv": [0.337, 0.54]}
    place = {"action": "place", "hand": "right", "uv": [0.66, 0.62]}
    temporary = [{"action": "bow", "lowerEyes": True}, {"action": "point", "hand": "left"}]
    resume = {"action": "resume"}
    wait = {"action": "wait"}
    for i, trial in enumerate(delivery.trials(1)):
        phase, destination = trial.scene["interrupt"], trial.scene["destination"]
        commands = {
            "none": [reach, place],
            "before-release": [reach, place, *temporary, resume],
            "after-release": [reach, place, *temporary, resume],
            "before-grasp": [reach, *temporary, resume, place],
            "after-grasp": [reach, *temporary, place],
        }[phase]
        if destination == "gone":
            commands = [reach, *temporary, {"action": "discard"}]
        shared = 0 if i == 0 else 2 if phase.endswith("release") else 1
        recorded.actions = (commands + [wait] * 6)[shared:6]
        result = await delivery.play(model, send, trial)
        assert not recorded.actions
        assert len(result["steps"]) == 6
        assert sum(s["outcome"]["interrupted"] is not None for s in result["steps"]) == int(
            phase != "none"
        )
        if i == 0:
            store.db.close()
            store = Store(directory)
            model = Model(store, 44, recorded)
            model.name = "recorded"
            assert await delivery.play(model, send, trial) == result
    assert recorded.count == 44
    receipts = store.receipts()
    assert await replay(store, send) == 9
    assert store.receipts() == receipts
    for t in export(store)["trials"]:
        s, scene = t["delivery"], t["scene"]
        assert not s["repeated"] and not s["premature"]
        assert s["recognized"] == (scene["destination"] == "clear"), (t["name"], s)
        assert bool(s["greeting"]) == (scene["interrupt"] != "none")
        assert s["pause"] == s["interruption"]
        if scene["interrupt"] == "before-grasp":
            assert t["steps"][0]["outcome"]["aim"]["reachedPoint"] is None
        if scene["interrupt"] == "after-grasp":
            assert t["steps"][0]["outcome"]["aim"]["reachedPoint"] is True
        if scene["destination"] == "blocked":
            assert s["final"] == "held"
            # A fresh image aim hits the top of the new load. A portable
            # surface cannot support another item. Resuming the earlier desk
            # point instead tests a collision in interruption.test.ts.
            assert [
                step["outcome"]["failure"] for step in t["steps"] if step["outcome"]["failure"]
            ] == ["no support"]
    store.db.close()
    print("Recorded interruptions, plan reconstruction and exact delivery replay passed.")


async def check_continuous(directory, send):
    """Use the real decision and archive paths with a fixed clock and known gestures."""
    cases = {case.name: case for case in stream.cases()}
    names = [
        "normal-walking-open-vision-left-1",
        "slow-walking-open-vision-left-1",
        "late-paper",
        "delivery-1-before-grasp-clear",
        "delivery-1-after-grasp-clear",
        "conversation-periodic",
        "conversation-local",
    ]

    async def provider(**payload):
        content = payload["input"][0]["content"]
        data = json.loads(content[0]["text"])
        assert not {"scene", "serial", "speed", "policy", "outcome"}.intersection(data)
        assert len(content) == 1 + len(data["images"])
        answer = rehearsal.recorded(data, rehearsal.command(case, data))
        if case.scene["task"] == "delivery":
            # An intentionally false update while a reach is running must
            # disappear with the stale decision. The original note survives.
            working = data["self"]["activity"] == "reach"
            if working or not data["previous"]:
                answer["changes"] = [
                    {
                        "ref": "plan:1" if working else "cue:0",
                        "aim": "Carry the item across",
                        "confirmed": None,
                        "state": "complete" if working else "active",
                        "next": None,
                        "reason": None,
                    }
                ]
        return SimpleNamespace(model="recorded", output_text=json.dumps(answer), usage=None)

    async def wait(worker, dispatch, speed, ask):
        during = ticks(4000, speed)
        pulse(worker, dispatch, during)
        return await ask(), {"ms": 5000, "during": during, "pulses": 1, "speed": speed}

    store = Store(directory)
    model = Model(store, 32, provider)
    model.name = "recorded"
    clock = Clock(model, send)
    with patch("host.attention.running", wait):
        for name in names:
            case = cases[name]
            await stream.play(case, send, clock)
    receipts = store.receipts()
    report = export(store)
    rows = {t["name"]: t for t in report["trials"]}
    assert rows[names[0]]["sensor"]["reasoning"]["stale"] == 1
    assert rows[names[1]]["sensor"]["reasoning"]["stale"] == 0
    assert rows[names[1]]["steps"][0]["shared"]
    assert rows["late-paper"]["item"]["misses"] == 1
    assert rows["late-paper"]["timing"]["lateUtterances"] == 1
    for t in (r for r in rows.values() if "delivery" in r):
        assert t["delivery"]["pending"] and t["delivery"]["final"] == "delivered"
        assert not t["delivery"]["liveInterruption"]
        assert not t["delivery"]["premature"] and not t["delivery"]["repeated"]
        assert t["steps"][1]["outcome"]["stale"]
        assert t["steps"][2]["input"]["plans"][0]["state"] == "active"
    for name in ("conversation-local", "conversation-periodic"):
        assert rows[name]["sensor"]["reasoning"]["attachments"] == 4
        assert rows[name]["watch"]["missed"] == 1
    assert rows["conversation-local"]["watch"]["signals"][1]["step"] == 2
    assert rows["conversation-periodic"]["watch"]["signals"][1]["step"] is None
    store.db.close()
    store = Store(directory)
    assert await continuous.replay(store, send) == len(names)
    assert receipts == store.receipts() and report == export(store)
    store.db.close()
    print("Recorded waits, rejected notes, matched clocks and continuous replay passed.")


async def check_memory(directory, send, checks):
    store = Store(directory)
    recording = Recording()
    model = Model(store, 46, recording)
    model.name = "recorded"
    memory_controls(send, model.name)
    reach = {"action": "reach", "hand": "left", "uv": [0.398, 0.507]}
    place = {"action": "place", "hand": "left", "uv": [0.62, 0.5]}
    wait = {"action": "wait"}
    seen = set()
    for trial in continuity(1):
        if trial.scene["task"] == "swap":
            actions = [
                reach,
                {"action": "reach", "hand": "right", "uv": [0.625, 0.453]},
                {"action": "place", "hand": "right", "uv": [0.4, 0.567]},
                place,
                wait,
                wait,
                wait,
                wait,
            ]
        else:
            actions = [reach, place, wait, {"action": "try", "capability": "write"}, wait]
        shared = 3 if trial.context == "persistent" else int(trial.group in seen)
        seen.add(trial.group)
        recording.actions = actions[shared:]
        result = await play(model, send, trial, checks)
        assert not recording.actions
        assert len(result["steps"]) == trial.steps
        last = store.decision(result["steps"][-1]["key"])["input"]
        assert len(last["targets"]) == 1
        assert (
            len(last["images"])
            == {"current": 1, "working": 3, "persistent": 8, "views": 3}[trial.context]
        )
        assert "gap" not in str(last["history"])
        assert last["self"]["last"] == "release"
        if trial.scene["task"] == "move":
            assert result["steps"][3]["outcome"]["gap"] == "write"
        else:
            assert sum(len(s["outcome"]["transfers"]) for s in result["steps"]) == 4
        # Reopen the ledger and reconstruct context using the validated prefix.
        if trial.name == "move-1-working":
            store.db.close()
            store = Store(directory)
            model = Model(store, 46, recording)
            model.name = "recorded"
            assert await play(model, send, trial, checks) == result
    assert recording.count == 46
    receipts = store.receipts()
    assert await replay(store, send) == 9
    assert store.receipts() == receipts
    data = export(store)
    for group in ("move-1", "move-2"):
        variants = {
            t["context"]: t["steps"][1]["input"] for t in data["trials"] if t["group"] == group
        }
        assert variants["working"] | {"history": []} == variants["views"]
        assert (
            variants["views"] | {"images": variants["views"]["images"][-1:]} == variants["current"]
        )
    assert all(t["continuity"]["final"]["complete"] for t in data["trials"])
    assert all(not t["continuity"]["recognized"] for t in data["trials"])
    store.db.close()
    print("Recorded private history, matched branches and offline replay passed.")


async def check(directory, full):
    expected = 62 if full else 8
    print(f"Checking {expected} recorded trials without subscription calls.", flush=True)
    store = Store(directory)
    recording = Recording()
    model = Model(store, 96, recording)
    model.name = "recorded"
    with worker() as send:
        checks = preflight(send, model.name)
        assert len(checks) == 30

        async def run(trial, *actions):
            recording.actions = list(actions)
            result = await play(model, send, trial, checks)
            assert not recording.actions
            tape = json.loads((directory / "archives" / f"{trial.name}.json").read_text())
            steps = result["steps"]
            assert tape["moments"][-1]["state"]["tick"] == steps[-1]["outcome"]["end"]
            for step in steps:
                packet = store.decision(step["key"])["input"]
                assert packet["tick"] == step["outcome"]["tick"]
                for im in packet["images"]:
                    assert any(
                        im["png"] == pic["png"]
                        for moment in tape["moments"]
                        for witness in moment["witnesses"]
                        if witness["seat"] == 0
                        for pic in witness["selected"]["images"]
                    )
            return result

        walk = {"action": "walk", "left": -1.37, "forward": 5}
        cases = {t.name: t for t in (*gates(2), *tasks())}
        one = cases["standing-open-vision-left-1"]
        result = await run(one, walk)
        assert result["steps"][0]["outcome"]["crossed"] == "right"
        assert len(result["diagnostics"]) == 2
        assert [
            store.decision(k)["input"]["images"][0]["width"] for k in result["diagnostics"]
        ] == [448, 896]
        count = recording.count
        recording.actions = []
        assert await play(model, send, one, checks) == result
        assert recording.count == count
        for side in ("left", "right"):
            await run(cases[f"walking-silk-description-{side}-1"], {"action": "wait"})
        assert len([r for r in store.receipts() if r["job"] == "caption"]) == 1
        await run(cases["listen"], {"action": "turn", "degrees": -180})
        look = {"action": "look", "uv": [0.54, 0.46]}
        ordinary = await run(cases["inspect"], look, {"action": "wait"})
        fine = await run(cases["inspect-detail"], {"action": "wait"})
        assert ordinary["steps"][0] == fine["steps"][0]
        for record, width in ((ordinary, 448), (fine, 896)):
            packet = store.decision(record["steps"][1]["key"])["input"]
            assert packet["images"][0]["width"] == width
        paper = await run(cases["paper"], {"action": "reach", "hand": "right", "uv": [0.59, 0.51]})
        assert paper["steps"][0]["outcome"]["aim"]["grasped"]
        move = await run(
            cases["move"],
            {"action": "reach", "hand": "left", "uv": [0.39, 0.51]},
            {"action": "place", "hand": "left", "uv": [0.61, 0.5]},
        )
        assert move["steps"][1]["outcome"]["displacement"] > 0.15
        assert len(store.trials()) == 8
        if full:
            # Exercise every remaining condition, including maximum-length
            # manipulation sequences. No fixture result goes to the live run.
            done = store.trials()
            for name, trial in cases.items():
                if name not in done:
                    await run(trial, *[{"action": "wait"}] * trial.steps)
        receipts = store.receipts()
        assert await replay(store, send) == expected
        if full:
            extra = Store(directory / "field-guide")
            variant = Model(extra, 96 - len(receipts), recording)
            variant.name = model.name
            matches = guide_trials(store, 1)
            assert len(matches) == 6
            for trial in matches:
                recording.indication = "left" if trial.scene["task"] == "gates" else "none"
                recording.actions = [walk]
                step = (await play(variant, send, trial, checks))["steps"][0]
                key = step["key"]
                assert extra.decision(key)["input"] == store.decision(key)["input"]
            assert len(extra.receipts()) == 10
            assert await replay(extra, send) == 6
            assert all(t["fieldGuide"] for t in export(extra)["trials"])
            extra.db.close()
        await check_memory(directory / "memory", send, checks)
        await check_delivery(directory / "delivery", send)
        await check_continuous(directory / "continuous", send)
        assert store.receipts() == receipts
        print(
            "Recorded decision, diagnostics, matched caption, gaze fork, contact and replay passed."
        )
    data = export(store)
    assert len(data["trials"]) == expected
    assert data["byJob"]["caption"]["completed"] == (8 if full else 1)
    if full:
        assert len(data["groups"]) == 15
        assert len(data["comparison"]["pairs"]) == 6
        assert data["byJob"]["decision"]["completed"] == 68
        assert data["byJob"]["diagnostic"]["completed"] == 8
        for group in data["groups"]:
            hidden = group["screen"] or group["mode"] == "facts"
            assert group["distinctInputs"] == (1 if hidden else 2)
    assert data["groups"][1]["distinctInputs"] == 1
    assert data["groups"][1]["supplied"] == 0
    assert data["groups"][1]["captionCost"]["completed"] == 1
    assert data["groups"][1]["decisionCost"]["completed"] == (4 if full else 2)
    assert len(data["trials"][0]["diagnostics"]) == 2
    assert (
        next(t for t in data["trials"] if t["name"] == "move")["taskScore"]["overlapPercent"] == 0
    )
    assert export(store) == data
    store.db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--full", action="store_true", help="Rehearse all 62 trials")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        asyncio.run(check(Path(tmp), args.full))
        for study in ("", "memory", "delivery", "continuous"):
            subprocess.run(["node", "tests/host-review.mjs", Path(tmp) / study], check=True)
