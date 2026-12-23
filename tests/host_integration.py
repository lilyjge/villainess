"""Known commands over the same Python/Chromium channel as a live decision."""

import argparse
import asyncio
import json
import subprocess
import tempfile
from pathlib import Path
from types import SimpleNamespace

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
        return SimpleNamespace(model="recorded", output_text=json.dumps(answer), usage=None)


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
        for folder in (Path(tmp), Path(tmp) / "memory"):
            subprocess.run(["node", "tests/host-review.mjs", folder], check=True)
