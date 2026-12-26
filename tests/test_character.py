import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from host.character import Elapsed, Session
from host.life import Life
from host.model import Model
from host.store import Store, compact
from host.trials import Playback
from tests.test_life import BACKGROUND, FINAL, IMAGE, dispatch


class SharedClock(unittest.TestCase):
    def test_overlapping_waits_and_refresh(self):
        elapsed = []

        def send(op, **values):
            if op == "refresh":
                return {"packet": {"tick": 30}}
            elapsed.append(values["ticks"])
            return 10 + values["ticks"]

        clock = Elapsed(dispatch(10, 1, 1), send, 1 / 16)
        for ms in (1000, 1500, 1250, 4000):
            clock.advance(ms)
        self.assertEqual(elapsed, [3, 5, 5, 15])
        clock.refresh()
        clock.advance(5000)
        self.assertEqual(clock.now, 33)


class Boundary(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name))
        self.addCleanup(self.store.db.close)
        self.inputs = []

    async def invoke(self, **payload):
        self.inputs.append(payload)
        return SimpleNamespace(
            model="fixture", output_text=compact({"choice": next(self.replies)}), usage=None
        )

    async def attempt(self, limit, replay=False):
        self.applied = []
        now = 0

        def send(op, **data):
            nonlocal now
            if op == "advance":
                now = data["ticks"]
                return now
            if op == "drain":
                return []
            if op == "finishTurn":
                self.applied.append(data["answer"])
                return {"start": 0, "resolved": now, "result": {"status": "finished"}}
            raise AssertionError(op)

        self.life = life = Life(":memory:", "one", 1, BACKGROUND)
        self.addCleanup(life.db.close)
        life.sample([IMAGE | {"sense": "sight"}])
        model = Playback(self.store) if replay else Model(self.store, limit, self.invoke)
        session = Session(model, send, playback=replay)
        state = {"dispatch": dispatch(0, 1, 1), "activity": None}
        with patch("host.model.asyncio.sleep"):
            return await session.think(life, state, 1, lambda n, i, p: ("case", n, str(i)), True, 4)

    async def test_resume_at_a_quota_stop_between_read_and_finish(self):
        self.replies = iter([{"read": {"read_background": "prior:1"}}, {"finish": FINAL}])

        async def fixed(send, dispatch, speed, ask, **options):
            return await ask(), {"ms": 2000}

        with (
            patch("host.character.running", fixed),
            self.assertRaisesRegex(RuntimeError, "limit reached"),
        ):
            await self.attempt(1)
        self.assertIsNone(self.life.inspect("turn:1"))
        self.assertFalse(self.applied)
        self.assertEqual(len(self.store.receipts()), 1)
        await self.attempt(2)
        self.assertEqual(len(self.applied), 1)
        self.assertEqual([r["retry"] for r in self.store.receipts()], [0, 0])
        self.assertGreaterEqual(self.life.inspect("turn:1")["tick"], 120)
        self.assertEqual(len(self.life.intentions()), 1)

    async def test_bad_draft_retry_and_playback(self):
        self.replies = iter(
            [
                {"read": {"read_background": "prior:1"}},
                {"finish": FINAL | {"sources": ["frame:99"], "thought": "Draft only"}},
                {"finish": FINAL},
            ]
        )
        results = []
        for replay in (False, True):
            results.append(await self.attempt(3, replay))
            self.assertEqual(len(self.applied), 1)
            self.assertEqual(self.life.inspect("turn:1")["thought"], FINAL["thought"])
            self.assertEqual(len(self.life.intentions()), 1)
            self.assertFalse(self.life.search("Draft only", "exact", None, 0, 100))
            self.assertFalse(self.life.search("read_background", "exact", None, 0, 100))
        self.assertEqual(len(self.inputs), 3)
        self.assertEqual(self.inputs[1], self.inputs[2])
        self.assertEqual([r["retry"] for r in self.store.receipts()], [0, 0, 1])
        self.assertEqual(results[0], results[1])


class Hearing(unittest.TestCase):
    def test_refresh_can_cite_words_and_create_a_note_without_an_extra_read(self):
        from host.mind import Choice, Turn

        life = Life(":memory:", "one", 1, BACKGROUND)
        self.addCleanup(life.db.close)
        turn = Turn(life, dispatch(0, 1, 1), None)
        voice = {"tick": 12, "sense": "hearing", "sound": "voice", "words": "Wait."}
        other = voice | {"words": "Go."}
        life.sample([other, voice, IMAGE | {"sense": "sight", "tick": 20, "frame": 2}])
        fresh = dispatch(20, 2, 1)["packet"]
        fresh["sensations"] = [voice, other]
        turn.read({"observe": True}, 20, {"packet": fresh, "activity": None})
        packet = turn.packet()
        ref = packet["sensations"][0]["ref"]
        self.assertEqual(life.inspect(ref)["words"], "Wait.")
        self.assertNotEqual(ref, packet["sensations"][1]["ref"])
        note = FINAL["notes"][0] | {"ref": ref}
        final = FINAL | {"sources": [ref], "notes": [note]}
        Choice(choice={"finish": final}).check(packet)
        life.remember(1, 0, 21, final)
        self.assertEqual(life.intentions()[0]["source"]["ref"], ref)
