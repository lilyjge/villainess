import asyncio
import json
import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing
from contextvars import ContextVar
from pathlib import Path
from types import SimpleNamespace
from typing import ClassVar
from unittest.mock import patch

from host.character import Session
from host.model import Model
from host.shared import Clock, run
from host.social import at_limit
from host.store import Store, compact
from host.trials import Playback
from tests.test_life import FINAL, IMAGE, NOTE, dispatch


def response(choice):
    return SimpleNamespace(model="fixture", output_text=compact({"choice": choice}), usage=None)


class Pair:
    """Recorded evidence only. Each actor can ask for another dated image."""

    setup: ClassVar[dict] = {
        "speed": 1,
        "scene": {},
        "schedule": {"turns": [1, 1]},
        "backgrounds": [
            {"identity": who, "sections": [{"title": "Home", "text": place}]}
            for who, place in [("Clerk", "Pine wood"), ("Dyer", "Reed marsh")]
        ],
    }

    def __init__(self):
        self.tick = 0
        self.effects = []
        self.refresh = {}
        self.pulsed = threading.Event()
        self.applied = threading.Event()

    def send(self, op, **data):
        if op == "observeShared":
            tick = self.tick - self.tick % 10 + 10
            self.refresh[data["route"]["seat"]] = tick
            return tick
        if op == "finishSharedTurn":
            self.effects.append((self.tick, data["route"]["seat"], data["answer"]))
            self.applied.set()
            return {
                "tick": self.tick,
                "result": {"status": "finished" if data["answer"] else "timeout"},
            }
        if op == "endShared":
            return {"renderMs": 0, "archive": self.effects, "counts": {}}
        if op == "startShared":
            views = [0, 1]
        elif op == "advanceShared":
            self.pulsed.set()
            self.tick = min([data["until"], *self.refresh.values()])
            views = [s for s, t in self.refresh.items() if t == self.tick]
            for seat in views:
                del self.refresh[seat]
        else:
            raise AssertionError(op)
        samples = [[], []]
        arrivals = []
        for seat in views:
            d = dispatch(self.tick, self.tick // 10 + 1, 1)
            image = d["packet"]["images"][0]
            if seat:
                image["png"] = IMAGE["png"].replace("AA==", "AQ==")
            samples[seat].append(image | {"sense": "sight"})
            arrivals.append(
                d
                | {
                    "seat": seat,
                    "decision": seat + 1,
                    "kind": "open" if not self.tick else "view",
                    "activity": None,
                }
            )
        return {
            "tick": self.tick,
            "samples": samples,
            "arrivals": arrivals,
            "done": len(self.effects) == 2,
        }


class Script:
    def __init__(self, records):
        self.records = records
        self.answer = ContextVar("answer")

    def prepare(self, key, packet):
        ms, choice = self.records[packet["personal"]["identity"]][len(packet["reads"])]
        self.answer.set(choice)
        return ms

    def read_ms(self, key):
        return 0

    async def __call__(self, **payload):
        await asyncio.sleep(0)
        if not self.answer.get():
            raise TimeoutError
        return response(self.answer.get())


class ConcurrentTurns(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name))
        self.addCleanup(self.store.db.close)

    async def play(self, records=None, *, transport=None, limit=10):
        pair = Pair()
        if transport:
            session = Session(Model(self.store, limit, transport(pair)), pair.send)
        elif records:
            script = Script(records)
            session = Session(Model(self.store, limit, script), pair.send, script=script)
        else:
            session = Session(Playback(self.store), pair.send, playback=True)
        summary = await run(session, "pair", pair.setup)
        return summary, pair.effects

    def input(self, step, i):
        return self.store.decision(step["calls"][i]["key"])["input"]

    async def test_equal_seconds_are_counted_once_and_private_reads_do_not_cross(self):
        records = {
            who: [
                (200, {"read": {"read_background": "prior:1"}}),
                (800, {"finish": FINAL | {"notes": [NOTE | {"text": word}]}}),
            ]
            for who, word in [("Clerk", "My own seal."), ("Dyer", "My own cloth.")]
        }
        summary, effects = await self.play(records)
        self.assertEqual([(t, s) for t, s, _ in effects], [(60, 0), (60, 1)])
        for seat, step in enumerate(summary["steps"]):
            self.assertEqual([c["start"] for c in step["calls"]], [0, 12])
            packet = self.input(step, 1)
            self.assertEqual(
                packet["reads"][0]["results"][0]["text"], ["Pine wood", "Reed marsh"][seat]
            )
            self.assertEqual(packet["images"][0]["png"].endswith("AQ=="), bool(seat))
            self.assertFalse({"seat", "decision", "serial"} & packet.keys())
            path = self.store.directory / "private" / f"pair-{seat}.sqlite3"
            with closing(sqlite3.connect(path)) as db:
                text = db.execute("SELECT data FROM history WHERE kind='note'").fetchone()[0]
                self.assertEqual(json.loads(text)["text"], ["My own seal.", "My own cloth."][seat])
        self.assertEqual(await self.play(), (summary, effects))
        self.assertEqual(len(self.store.receipts()), 4)

    async def test_exposure_is_overlapped_with_an_earlier_reply_and_a_timeout(self):
        records = {
            "Clerk": [(100, {"read": {"observe": True}}), (500, None)],
            "Dyer": [(150, {"finish": FINAL})],
        }
        summary, effects = await self.play(records)
        self.assertEqual([(t, s) for t, s, _ in effects], [(9, 1), (40, 0)])
        a, b = summary["steps"]
        self.assertEqual(a["calls"][0]["end"], 10)
        self.assertEqual(a["calls"][1]["startMs"], 167)
        self.assertEqual(b["resolved"], 9)
        self.assertIsNone(effects[-1][-1])
        self.assertEqual(await self.play(), (summary, effects))

    async def test_live_tasks_overlap_and_motion_does_not_wait_for_the_slower_one(self):
        def transport(pair):
            both = asyncio.Barrier(2)

            async def send(**payload):
                await asyncio.wait_for(both.wait(), 2)
                if "Clerk" in payload["input"][0]["content"][0]["text"]:
                    self.assertTrue(await asyncio.to_thread(pair.pulsed.wait, 2))
                else:
                    self.assertTrue(await asyncio.to_thread(pair.applied.wait, 2))
                return response({"finish": FINAL})

            return send

        summary, effects = await self.play(transport=transport)
        self.assertEqual([seat for _, seat, _ in effects], [0, 1])
        self.assertGreater(effects[0][0], 0)
        self.assertEqual([s["opened"] for s in summary["steps"]], [0, 0])
        self.assertEqual(await self.play(), (summary, effects))

    async def test_quota_stop_preserves_the_other_receipt_and_replays_without_an_encoder(self):
        search = {
            "query": "fabric",
            "mode": "similar",
            "kind": "sight",
            "fromTick": None,
            "toTick": None,
            "offset": 0,
        }
        both = [(50, {"read": {"search_memory": search}}), (200, {"finish": FINAL})]
        records = {"Clerk": both, "Dyer": both}
        with patch("host.similarity.rank", return_value=["frame:1"]):
            with self.assertRaisesRegex(RuntimeError, "limit reached"):
                await self.play(records, limit=1)
            self.assertEqual(len(self.store.receipts()), 1)
            self.assertFalse(self.store.trials())
            complete = await self.play(records, limit=4)
        self.assertEqual(len(self.store.receipts()), 4)
        with patch("host.similarity.rank", side_effect=AssertionError):
            self.assertEqual(await self.play(), complete)
        self.store.db.execute("UPDATE rounds SET ms=ms+100 WHERE job='seat-1-call-0'")
        with self.assertRaisesRegex(ValueError, "similarity query"):
            await self.play()

    async def test_partial_milliseconds_do_not_vanish_and_malformed_waits_are_rejected(self):
        clock = Clock(1 / 16)
        pair = Pair()

        async def short(_):
            return 200, None

        for _ in range(5):
            clock.launch(0, False, short)
            with self.assertRaisesRegex(ValueError, "thinking"):
                clock.launch(0, False, short)
            while not (await clock.next_event(pair.send))[1]:
                pass
        self.assertEqual((clock.ms, clock.tick, pair.tick), (1000, 3, 3))

        async def bad(_):
            return -1, None

        clock.launch(1, False, bad)
        with self.assertRaisesRegex(ValueError, "delay"):
            await clock.next_event(pair.send)

    async def test_private_tool_wait_overlaps_a_reply_and_is_replayed_at_original_precision(self):
        with patch.object(Script, "read_ms", return_value=601):
            result = await self.play(
                {
                    "Clerk": [
                        (100, {"read": {"read_background": "prior:1"}}),
                        (299, {"finish": FINAL}),
                    ],
                    "Dyer": [(450, {"finish": FINAL})],
                }
            )
        summary, effects = result
        first, second = summary["steps"][0]["calls"]
        self.assertEqual((first["answer"], first["end"], second["startMs"]), (6, 42, 701))
        self.assertEqual([(t, s) for t, s, _ in effects], [(27, 1), (60, 0)])
        self.assertEqual(await self.play(), result)

    async def test_offline_limit_stop_requires_complete_turns_and_preserves_earlier_replies(self):
        records = {
            "Clerk": [(100, {"read": {"observe": True}}), (500, {"finish": FINAL})],
            "Dyer": [(150, {"finish": FINAL})],
        }
        with self.assertRaisesRegex(RuntimeError, "limit reached"):
            await self.play(records, limit=2)
        setup = Pair.setup | {"schedule": {"turns": [3, 4]}}
        with self.assertRaisesRegex(ValueError, "no outstanding reads"):
            at_limit(self.store, "pair", setup, 2)
        summary, _ = await self.play(records, limit=3)
        with self.assertRaisesRegex(ValueError, "count"):
            at_limit(self.store, "pair", setup, 2)
        limited = at_limit(self.store, "pair", setup, 3)
        self.assertEqual(limited["schedule"]["turns"], [1, 1])
        self.assertEqual(limited["stop"], {"attemptLimit": 3, "plannedTurns": [3, 4]})
        self.assertEqual(setup["schedule"]["turns"], [3, 4])
        self.assertEqual(len(self.store.receipts()), 3)
        self.assertEqual((await self.play())[0], summary)

        self.store.db.execute(
            "INSERT INTO rounds VALUES ('pair', 2, 'seat-0-call-0', 'extra', 0, 0, 0)"
        )
        with self.assertRaisesRegex(ValueError, "every saved call"):
            await self.play()
