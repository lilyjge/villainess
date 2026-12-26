import tempfile
import unittest
from pathlib import Path

from host.life import Life
from host.mind import Choice, Turn
from host.model import InvalidReply

BACKGROUND = {
    "identity": "Visiting clerk",
    "sections": [{"title": "Family", "text": "My sister makes hats.", "date": "Last spring"}],
}
IMAGE = {"frame": 1, "tick": 0, "width": 1, "height": 1, "png": "data:image/png;base64,AA=="}
NOTE = {"ref": "frame:1", "aim": "Check later", "state": "active", "text": "Is it hers?"}
FINAL = {
    "thought": "I wonder.",
    "sources": ["frame:1"],
    "action": None,
    "speech": None,
    "reconsiderAfterSeconds": 2.0,
    "notes": [NOTE],
}


def dispatch(tick, frame, serial):
    return {
        "serial": serial,
        "packet": {
            "tick": tick,
            "personal": {"goal": "Meet the visitors."},
            "triggers": ["periodic"],
            "self": {"activity": "idle"},
            "images": [IMAGE | {"tick": tick, "frame": frame}],
            "targets": [{"frame": frame}],
            "sensations": [],
        },
    }


class PersonalHistory(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "life.db"
        self.open()
        self.life.sample(
            [
                IMAGE | {"sense": "sight"},
                {"sense": "hearing", "words": "Mine.", "tick": 3, "sound": "voice"},
            ]
        )

    def open(self):
        self.life = Life(self.path, "one", 1, BACKGROUND)
        self.addCleanup(self.life.db.close)

    def test_reopen_and_reconsider(self):
        life = self.life
        life.remember(1, 0, 12, FINAL)
        with self.assertRaises(ValueError):
            life.remember(1, 0, 13, FINAL)
        bad = FINAL | {"notes": [NOTE, NOTE | {"ref": "plan:unknown"}]}
        with self.assertRaises(ValueError):
            life.remember(2, 14, 20, bad)
        self.assertIsNone(life.inspect("turn:2"))
        self.assertEqual(len(life.intentions()), 1)
        plan = life.intentions()[0]
        life.remember(
            2,
            15,
            24,
            FINAL
            | {
                "notes": [
                    NOTE | {"ref": plan["id"], "state": "abandoned", "text": "No reason to go."}
                ]
            },
        )
        self.assertFalse(life.intentions(pending=True))
        life.db.close()
        self.open()
        history = self.life.intentions(ref=plan["id"])
        self.assertEqual([r["tick"] for r in history], [24, 12])
        self.assertEqual(history[0]["source"], history[1]["source"])
        self.assertEqual(self.life.intentions(query="reason"), history[:1])
        self.assertEqual(self.life.search("sister", "exact", None, 0, 20)[0]["tick"], None)
        self.assertFalse(self.life.search("sister", "exact", None, 1, 20))
        self.assertEqual(self.life.inspect("prior:1")["date"], "Last spring")
        self.assertEqual(self.life.search("MINE", "exact", "hearing", 3, 3)[0]["words"], "Mine.")
        for name, number in [("other", 1), ("one", 2)]:
            with self.assertRaises(ValueError):
                Life(self.path, name, number, BACKGROUND)

    def test_budget_does_not_forget_or_aim_into_the_past(self):
        late = 21 * 24 * 3600 * 60
        self.life.remember(1, 0, 12, FINAL)
        self.life.sample(
            [IMAGE | {"frame": i, "tick": i * 10, "sense": "sight"} for i in range(2, 1002)]
        )
        self.life.sample([IMAGE | {"frame": 1002, "tick": late, "sense": "sight"}])
        self.assertEqual(self.life.db.execute("SELECT count(*) FROM pictures").fetchone()[0], 1)
        current = dispatch(late, 1002, 2)
        turn = Turn(self.life, current, None, images=1)
        turn.read({"inspect_memory": ["frame:1"]}, late)
        self.assertEqual(len(turn.packet()["images"]), 1)
        turn = Turn(self.life, current, None, images=2)
        turn.read({"read_background": "prior:1"}, late)
        turn.read({"review_intentions": {"plan": "plan:1.0", "query": "", "offset": 0}}, late)
        turn.read({"recall_period": 3}, late)
        turn.read({"inspect_memory": ["frame:1"]}, late)
        packet = turn.packet()
        self.assertEqual([i["tick"] for i in packet["images"]], [late, 0])
        self.assertEqual(packet["targets"], [{"frame": 1002}])
        self.assertEqual(packet["readsLeft"], 0)
        self.assertEqual(packet["reads"][0]["results"][0]["known"], "before simulation")
        self.assertFalse(self.life.search("inspect_memory", "exact", None, 0, late))
        Choice(choice={"finish": FINAL}).check(packet)
        for choice in [
            {"read": {"observe": True}},
            {"finish": FINAL | {"sources": ["frame:300"]}},
            {"finish": FINAL | {"action": {"frame": 1, "uv": [0.5, 0.5], "action": "walk"}}},
        ]:
            with self.assertRaises(InvalidReply):
                Choice(choice=choice).check(packet)

    def test_paginated_background_and_sensor_boundary(self):
        text = "A family story. " * 500
        background = {
            "identity": "Weaver",
            "sections": [{"text": text, "title": "Family", "author": "privileged"}],
        }
        life = Life(":memory:", "one", 1, background)
        self.addCleanup(life.db.close)
        entry = life.inspect("prior:1")
        pages = []
        while entry:
            self.assertLessEqual(len(entry["text"]), 1800)
            self.assertIsNone(entry["tick"])
            self.assertNotIn("author", entry)
            pages.append(entry["text"])
            entry = life.inspect(entry.get("next"))
        self.assertEqual("".join(pages), text)
        life.sample(
            [
                IMAGE | {"sense": "sight", "actor": "privileged", "depth": [123]},
                {"tick": 1, "sense": "hearing", "sound": "knock", "cause": "privileged"},
            ]
        )
        self.assertNotIn("depth", life.inspect("frame:1"))
        self.assertFalse(life.search("privileged", "exact", None, 0, 1))

    def test_refresh_keeps_the_old_source_but_only_the_new_target(self):
        turn = Turn(self.life, dispatch(0, 1, 1), "activity:0")
        self.life.sample([IMAGE | {"frame": 2, "tick": 10, "sense": "sight"}])
        new = dispatch(10, 2, 1) | {"activity": None}
        turn.read({"observe": True}, 10, new)
        packet = turn.packet()
        self.assertIn("frame:1", packet["availableSources"])
        self.assertEqual(packet["targets"], [{"frame": 2}])
        aim = {"frame": 2, "uv": [0.5, 0.5], "action": "walk"}
        Choice(choice={"finish": FINAL | {"action": aim}}).check(packet)
        for invalid in [
            {"action": aim | {"frame": 1}},
            {"action": aim | {"uv": [-0.1, 0.5]}},
            {"action": {"action": "stop", "activity": "activity:0"}},
            {"notes": [NOTE, NOTE]},
        ]:
            with self.assertRaises(InvalidReply):
                Choice(choice={"finish": FINAL | invalid}).check(packet)

    def test_incoming_speech_not_retroactively_citable(self):
        turn = Turn(self.life, dispatch(0, 1, 1), None)
        ref = self.life.recent(3, "hearing", 1)[0]["ref"]
        reply = Choice(choice={"finish": FINAL | {"sources": [ref]}})
        with self.assertRaises(InvalidReply):
            reply.check(turn.packet())
        turn.read({"inspect_memory": [ref]}, 0)
        with self.assertRaises(InvalidReply):
            reply.check(turn.packet())
        turn.read({"inspect_memory": [ref]}, 3)
        reply.check(turn.packet())
        self.assertEqual(len(self.life.recent(3, "hearing", 8)), 1)
