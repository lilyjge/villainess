import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from pydantic import ValidationError

from host.attention import Clock, Mind, Response, ticks
from host.model import InvalidReply, Model
from host.store import Store
from host.stream import cases
from host.trials import Playback


def packet(tick, *frames):
    return {
        "tick": tick,
        "actions": ["wait"],
        "personal": {"goal": "Observe", "memories": []},
        "images": [
            {"frame": f, "tick": tick - frames[-1] + f, "png": "data:image/png;base64,AA=="}
            for f in frames
        ],
        "targets": [{"frame": frames[-1]}],
        "sensations": [],
    }


def keep():
    return {
        "observation": "Quiet.",
        "indication": "none",
        "intention": "Stay here.",
        "action": {"action": "continue"},
        "speech": None,
        "evidence": ["self"],
        "changes": [],
        "guess": None,
        "focus": "watching",
        "reconsider": 2,
    }


class PrivateAttention(unittest.TestCase):
    def test_scheduler_chooses_views_and_only_listed_targets_can_guide(self):
        mind = Mind()
        first = mind.input(packet(0, 1))
        answer = keep()
        mind.remember(first, answer)
        data = mind.input(packet(320, 10, 33))
        self.assertEqual([10, 33], [i["frame"] for i in data["images"]])
        self.assertIn("continue", data["actions"])
        self.assertEqual(data["previous"]["focus"], "watching")
        Response.model_validate(answer | {"evidence": ["frame:10"]}).check(data)
        aim = {"action": "look", "frame": 10, "uv": [0.5, 0.5]}
        with self.assertRaisesRegex(InvalidReply, "aim"):
            Response.model_validate(answer | {"action": aim}).check(data)
        with self.assertRaises(ValidationError):
            Response.model_validate(answer | {"reconsider": 900})

    def test_budget_and_matching(self):
        suite = list(cases())
        self.assertEqual(len(suite), len({t.name for t in suite}))
        self.assertEqual(36, sum(t.name.startswith(("slow-", "normal-")) for t in suite))
        watch = [c for c in suite if c.scene["task"] == "watch"]
        self.assertEqual(len(watch), 6)
        self.assertEqual({(c.images, c.horizon, c.speed) for c in watch}, {(4, 720, 0.25)})
        self.assertEqual(len({c.key(packet(0, 1), 0) for c in watch}), 1)
        self.assertEqual(len({c.key(packet(0, 1), 0) for c in suite[:2]}), 1)
        errands = [c for c in suite if c.scene["task"] == "delivery"]
        holding = packet(330, 34) | {"self": {"activity": "reach"}}
        self.assertEqual(len({c.key(holding, 1) for c in errands}), 9)
        self.assertEqual(ticks(5000, 1), 300)
        self.assertEqual(ticks(5000, 1 / 16), 18)


class MeasuredClock(unittest.IsolatedAsyncioTestCase):
    async def test_wrong_recording_suite_stops_before_dispatch(self):
        from host import continuous, recorded, trials
        from host.__main__ import main

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            send = Mock(side_effect=AssertionError("Unexpected worker message"))
            for kind, summary in [
                ("paused", {"scene": {"task": "delivery"}}),
                ("moving", {"continuous": {"name": "test"}}),
            ]:
                store = Store(root / kind)
                self.addCleanup(store.db.close)
                store.complete("test", summary, {})
                with self.assertRaisesRegex(ValueError, "milestone 4"):
                    recorded.retime(send, store.directory)
                with self.assertRaisesRegex(ValueError, "continuous"):
                    if kind == "paused":
                        await continuous.replay(store, send)
                    else:
                        await trials.replay(store, send)
                args = SimpleNamespace(
                    live=True, replay=False, field_guide=False, out=store.directory
                )
                with (
                    patch("host.__main__.worker") as worker,
                    self.assertRaisesRegex(ValueError, "Different experiment suite"),
                ):
                    worker.return_value.__enter__.return_value = send
                    await main(args)
                self.assertEqual(store.receipts(), [])
            send.assert_not_called()

    async def test_advance_during_inference_then_replay_exact_delay_at_another_speed(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = Store(Path(tmp))
            self.addCleanup(store.db.close)
            started = asyncio.Event()
            sent, pulses = [], []
            loop = asyncio.get_running_loop()

            def send(op, serial, ticks):
                self.assertEqual((op, serial), ("advance", 7))
                pulses.append(ticks)
                loop.call_soon_threadsafe(started.set)
                return 100 + ticks

            async def provider(**request):
                sent.append(request)
                await asyncio.wait_for(started.wait(), timeout=2)
                return SimpleNamespace(model="test", output_text=json.dumps(keep()), usage=None)

            dispatch = {"serial": 7, "packet": packet(100, 11)}
            data = Mind().input(dispatch["packet"])
            key = ("first", 0, "decision")
            clock = Clock(Model(store, 1, provider), send)
            answer, ms = await clock.choose(key, dispatch, data, 1)
            self.assertEqual(answer, keep())
            self.assertEqual(len(sent), 1)
            self.assertGreaterEqual(len(pulses), 2)
            self.assertEqual(pulses, sorted(pulses))
            self.assertEqual(pulses[-1], ticks(ms, 1))
            pulses.clear()
            replay = Clock(Playback(store), send)
            self.assertEqual(await replay.choose(key, dispatch, data, 1 / 16), (answer, ms))
            self.assertEqual(pulses, [ticks(ms, 1 / 16)])
            with self.assertRaisesRegex(ValueError, "input changed"):
                await replay.choose(key, dispatch, data | {"tick": 101}, 1)
            self.assertEqual(len(store.receipts()), 1)
