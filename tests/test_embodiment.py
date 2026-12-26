"""Private-only checks. No renderer, provider, or remote model."""

import unittest

from pydantic import ValidationError

from host.embodiment.mind import Rapid, StudyTurn, contract, suggestion
from host.life import Life
from host.mind import INSTRUCTIONS, Choice, Turn
from host.model import InvalidReply, request
from tests.test_life import BACKGROUND, FINAL, IMAGE, dispatch


class Embodiment(unittest.TestCase):
    def setUp(self):
        self.life = Life(":memory:", "seat:0", 1, BACKGROUND)
        self.addCleanup(self.life.db.close)
        self.life.sample([IMAGE | {"sense": "sight"}])
        self.state = {"dispatch": dispatch(10, 2, 1), "activity": "activity:1"}

    def turn(self, mode, frames=None):
        return StudyTurn(self.life, self.state, 4, {"mode": mode}, frames or {})

    def test_baseline_unchanged(self):
        actual = request("local", self.turn("A").packet(), *contract("A"))
        default = Turn(self.life, self.state["dispatch"], "activity:1")
        self.assertEqual(actual, request("local", default.packet(), INSTRUCTIONS, Choice))
        for mode in ("B", "C"):
            self.assertIn("immediate body command", contract(mode)[0])
            self.assertNotIn("Only finish can\nchange", contract(mode)[0])
        with self.assertRaises(ValueError):
            contract("D")

    def test_act_cannot_expand_commands_or_cite_private_routes(self):
        body = {"action": "stop", "activity": "activity:1"}
        value = {"choice": {"act": body}}
        with self.assertRaises(ValidationError):
            Choice.model_validate(value)
        for extra in ({"actor": 0}, {"notes": []}, {"speech": "now"}):
            with self.assertRaises(ValidationError):
                Rapid.model_validate({"choice": {"act": body | extra}})
        p = self.turn("C").packet()
        checked = Rapid.model_validate(value)
        checked.check(p)
        for patch in ({"commandsLeft": 0}, {"activity": None}, {"activity": "activity:2"}):
            with self.assertRaises(InvalidReply):
                checked.check(p | patch)
        for choice in (
            {"finish": FINAL | {"sources": ["secret"]}},
            {"read": {"inspect_memory": []}},
        ):
            with self.assertRaises(InvalidReply):
                Rapid.model_validate({"choice": choice}).check(p)

    def test_continue_keeps_private_reads_replaces_aim(self):
        turn = self.turn(
            "C", {i: {"visibleSpace": {"frame": i, "tick": (i - 1) * 10}} for i in range(1, 4)}
        )
        turn.read({"inspect_memory": ["frame:1"]}, 10)
        turn.continue_after(
            {"action": "stop", "activity": "activity:1"},
            15,
            {"dispatch": dispatch(20, 3, 2), "activity": None},
        )
        p = turn.packet()
        self.assertEqual(p["opened"], 10)
        self.assertEqual(p["readsLeft"], 3)
        self.assertEqual(p["commandsLeft"], 1)
        self.assertEqual(p["targets"], [{"frame": 3}])
        self.assertEqual([s["tick"] for s in p["visibleSpace"]], [10, 0, 20])
        self.assertNotIn("proprioception", p)
        self.assertNotIn("result", p["attempts"][0])
        for i in (1, 2, 3):
            reply = Rapid.model_validate(
                {
                    "choice": {
                        "act": {"action": "reach", "hand": "left", "uv": [0.3, 0.4], "frame": i}
                    }
                }
            )
            if i != 3:
                with self.assertRaises(InvalidReply):
                    reply.check(p)
            else:
                reply.check(p)
        self.assertFalse(self.turn("B").packet()["reads"])

    def test_private_reminders_separate_testimony_and_identity(self):
        self.life.sample(
            [
                {"sense": "hearing", "tick": 10, "words": "Lin from Willow Mill."},
                {"sense": "hearing", "tick": 20000, "words": "Rui from Willow Mill."},
            ]
        )
        cue = [{"words": "Rui from Willow Mill."}]
        hint = suggestion(self.life, 5000, cue)
        self.assertEqual(hint["tick"], 10)
        self.assertIn("Lin", hint["preview"])
        self.assertNotIn("speaker", hint)
        self.assertIsNone(suggestion(self.life, 5000, [{"words": "Another message."}]))
        self.assertIsNone(suggestion(self.life, 50, cue))


class ReplayWindow(unittest.TestCase):
    def test_command_slots_do_not_count_as_extra_deliberations(self):
        import sqlite3
        from types import SimpleNamespace

        from host.embodiment.window import completed

        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("""
        CREATE TABLE rounds(trial,step,job,unfinished);
        CREATE TABLE decisions(trial,step,job,answer);
        INSERT INTO rounds VALUES ('test',1,0,0),('test',1,1,0),('test',3,0,0),('test',3,1,0),('test',4,0,1);
        INSERT INTO decisions VALUES ('test',1,0,'{"choice":{"act":{}}}'),
         ('test',1,1,'{"choice":{"finish":{}}}'),
         ('test',3,0,'{"choice":{"read":{}}}'),
         ('test',3,1,'{"choice":{"act":{}}}');
        """)
        store = SimpleNamespace(db=db)
        self.assertEqual(completed(store, "test", "C"), 2)
        self.assertEqual(completed(store, "test", "B"), 4)
        self.assertEqual(completed(store, "missing", "A"), 0)
