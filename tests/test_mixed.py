"""Exercise simultaneous measured and fixed decisions with an in-process stand-in."""

import asyncio
import json
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from host.day import Day, DayStore, play
from host.model import Model
from host.shared import run
from host.trials import Playback
from tests.test_life import FINAL, IMAGE
from tests.test_shared import Pair, response


class Partners(Pair):
    def send(self, op, **kwargs):
        state = super().send(op, **kwargs)
        for arrival in state.get("arrivals", []):
            arrival["packet"]["personal"]["places"] = []
        return state


class Mixed(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = DayStore(Path(tmp.name))
        self.addCleanup(self.store.db.close)
        self.store.stopped = threading.Event()

    async def test_private_routine_suggestions_are_rejected_by_model_path(self):
        actors = Partners()
        model = AsyncMock()
        session = Day(Model(self.store, 1, model), actors.send)
        session.roles([{}, {}])
        with self.assertRaisesRegex(ValueError, "Unexpected local route"):
            await session.ask(
                ("pair", 1, "seat-0-call-0"), {"personal": {"localRoute": {"place": "Home"}}}
            )
        model.assert_not_awaited()
        self.assertFalse(self.store.receipts())

    async def test_measured_route_does_not_include_local_personal_context_or_pictures(self):
        roles = [{"routine": True}, {}]
        seen = []

        async def stand_in(**request):
            seen.append(request)
            await asyncio.sleep(0.012)
            return response({"finish": FINAL})

        actors = Partners()
        session = Day(Model(self.store, 1, stand_in), actors.send)
        session.roles(roles)
        result = await run(session, "pair", actors.setup)
        self.assertEqual(len(seen), 1)
        self.assertEqual([c["job"] for c in self.store.receipts()], ["seat-1-call-0"])
        sent = json.dumps(seen, ensure_ascii=False)
        self.assertNotIn("Pine wood", sent)
        self.assertNotIn("Clerk", sent)
        self.assertNotIn(IMAGE["png"], sent)
        self.assertIn("Dyer", sent)
        self.assertIn(IMAGE["png"].replace("AA==", "AQ=="), sent)
        self.assertEqual(result["steps"][0]["resolved"], 43)
        first, second = [self.store.decision(s["calls"][0]["key"]) for s in result["steps"]]
        self.assertEqual(first["input"]["personal"]["identity"], "Clerk")
        self.assertIsNone(first["receipt"])
        self.assertEqual(second["receipt"], 1)
        # Do not re-run local choices even if the policy changes after recording.
        later = Partners()
        replay = Day(Playback(self.store), later.send, playback=True)
        replay.roles(roles)
        with patch("host.day.Rehearsal.record", side_effect=AssertionError):
            self.assertEqual(await run(replay, "pair", later.setup), result)
        self.assertEqual(later.effects, actors.effects)
        self.assertEqual(len(seen), 1)
        with self.assertRaisesRegex(ValueError, "Unrecognized decision route"):
            replay.script_for(("pair", 1, "invalid"))
        with self.assertRaisesRegex(ValueError, "Changed local evidence"):
            await replay.ask(("pair", 1, "seat-0-call-0"), second["input"])

    async def test_all_local_has_no_attempts_and_replays_offline(self):
        roles = [{"routine": True}] * 2
        pair = Partners()
        model = Model(self.store, 1, AsyncMock(side_effect=AssertionError))
        model.name = "recorded"
        session = Day(model, pair.send)
        session.roles(roles)
        result = await run(session, "pair", pair.setup)
        self.assertEqual(len(result["steps"]), 2)
        self.assertEqual(self.store.receipts(), [])
        later = Partners()
        replay = Day(Playback(self.store, local_only=True), later.send, playback=True)
        replay.roles(roles)
        self.assertEqual(await run(replay, "pair", later.setup), result)
        self.assertEqual(later.effects, pair.effects)
        model.send.assert_not_awaited()

    async def test_all_local_subscription_rejected_before_checks(self):
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "cast.json"
            person = {"role": "A", "identity": "B", "goal": "C", "routine": True}
            file.write_text(json.dumps([person]))
            args = SimpleNamespace(replay=False, live=True, out=Path(folder), cast=file, people=1)
            with (
                patch("host.day.smoke", new_callable=AsyncMock) as probe,
                patch("host.day.worker") as worker,
            ):
                with self.assertRaisesRegex(ValueError, "Every resident"):
                    await play(args)
                probe.assert_not_awaited()
                worker.assert_not_called()
