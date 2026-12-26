"""An interpretation is personal, dated, retractable and subject to competition."""

import unittest

from host.character import motion
from host.cognition import Attention, SituatedTurn
from host.life import Life
from host.model import InvalidReply
from host.perspective import PersonalChoice, PerspectiveTurn
from host.store import compact
from tests.test_cognition import voice
from tests.test_life import BACKGROUND, FINAL, IMAGE, NOTE, dispatch


def guess(claim, basis="frame:1", confidence="possible", revises=None):
    return {
        "about": "another person",
        "claim": claim,
        "confidence": confidence,
        "basis": basis,
        "revises": revises,
    }


def decision(b, notes=None):
    return FINAL | {"thought": None, "sources": [], "belief": b, "notes": notes or []}


def check(packet, b):
    choice = PersonalChoice.model_validate({"choice": {"finish": decision(b)}})
    choice.check(packet)
    return choice.choice.finish.model_dump()


class Perspective(unittest.TestCase):
    def observer(self):
        life = Life(":memory:", "worker", 1, BACKGROUND)
        self.addCleanup(life.db.close)
        life.sample([IMAGE | {"sense": "sight"}])
        return life

    def make(self, life, now=150, slots=4):
        policy = Attention(beliefs=2, slots=slots)
        return PerspectiveTurn(life, dispatch(now, 1, 20), None, policy=policy)

    def test_correction_is_not_shared_or_automatically_believed(self):
        a, b, c = self.observer(), self.observer(), self.observer()
        for life in (a, b):
            life.sample([voice(1, "I put the spare tools outside.", "Porter")])
            packet = self.make(life, 3).packet()
            basis = packet["dialogue"][0]["ref"]
            belief = guess("The porter expects to find the tools outside.", basis)
            reply = check(packet, belief)
            self.assertNotIn("belief", motion(reply))
            self.assertEqual(motion(reply), motion(decision(None)))
            life.remember(1, 3, 10, reply)
        before = self.make(b).packet()
        self.assertEqual(before, self.make(a).packet())
        self.assertEqual(
            before["beliefs"][0]["origin"],
            {"ref": basis, "kind": "hearing", "speaker": "Porter", "tick": 1},
        )
        a.sample([voice(58, "I meant inside, on the upper shelf.", "Porter")])
        opening = self.make(a, 60).packet()
        self.assertEqual(before["beliefs"], opening["beliefs"])
        updated = guess(
            "The porter expects the tools on the upper shelf.",
            opening["dialogue"][-1]["ref"],
            "likely",
            "belief:1",
        )
        a.remember(2, 60, 70, check(opening, updated))
        revised = self.make(a).packet()
        self.assertEqual([e["claim"] for e in revised["beliefs"]], [updated["claim"]])
        self.assertEqual(revised["mayRevise"], ["belief:2"])
        self.assertEqual(self.make(a, 60).packet(), opening)
        self.assertEqual(self.make(b).packet(), before)
        self.assertNotIn("upper shelf", compact(before))
        unknown = self.make(c).packet()
        self.assertFalse(unknown["beliefs"])
        self.assertNotIn("Porter", compact(unknown))
        self.assertEqual(a.inspect("belief:1")["basis"], basis)
        self.assertEqual(a.inspect("belief:2")["revises"], "belief:1")
        self.assertEqual(a.inspect("turn:1")["belief"], "belief:1")
        self.assertEqual(a.intentions(), [])

    def test_withdrawal_leaves_history_without_automatic_revival(self):
        life = self.observer()
        life.remember(1, 0, 2, decision(guess("The visitor needs violet cloth.")))
        p = self.make(life).packet()
        closed = guess("No clear indication.", "self", "withdrawn", "belief:1")
        life.remember(2, 150, 180, check(p, closed))
        life.sample([voice(2860, "Does the visitor need violet cloth?")])
        turn = self.make(life, 2862)
        self.assertFalse(turn.packet()["beliefs"])
        self.assertNotIn("belief:1", compact(turn.packet()))
        turn.read({"inspect_memory": ["belief:1", "belief:2"]}, 2862)
        reviewed = turn.packet()
        original, withdrawn = reviewed["reads"][0]["results"]
        self.assertTrue(original["superseded"])
        self.assertFalse(withdrawn["superseded"])
        self.assertEqual(reviewed["mayRevise"], ["belief:2"])
        with self.assertRaises(InvalidReply):
            check(reviewed, closed)
        with self.assertRaisesRegex(ValueError, "Stale belief"):
            life.remember(3, 2862, 2870, decision(closed))
        self.assertIsNone(life.inspect("turn:3"))
        self.assertIsNone(life.inspect("belief:3"))

    def test_cued_retrieval_competes_with_plans_and_words(self):
        for claim, question in [
            ("The visitor probably forgot the violet cloth.", "What about the violet cloth?"),
            ("来客可能忘记紫色布料了。", "紫色布料呢？"),
        ]:
            life = self.observer()
            life.remember(1, 0, 30, decision(guess(claim)))
            self.assertEqual(self.make(life).packet()["beliefs"][0]["reason"], "recent")
            for i in range(2, 8):
                life.remember(
                    i, i * 600, i * 600 + 15, decision(guess("The bell is loud."), [NOTE])
                )
            quiet = self.make(life, 5240).packet()
            self.assertNotIn(claim, compact(quiet))
            life.sample([voice(5260, question)])
            cue = self.make(life, 5261, 2).packet()
            self.assertEqual(cue["beliefs"][0]["claim"], claim)
            self.assertEqual(cue["beliefs"][0]["origin"]["kind"], "sight")
            self.assertEqual(cue["beliefs"][0]["reason"], "cue")
            self.assertEqual(sum(len(cue[k]) for k in ("intentions", "recalled", "beliefs")), 2)
            self.assertEqual(cue["targets"], [{"frame": 1}])

    def test_only_local_current_sources_and_explicit_revisions(self):
        life = self.observer()
        packet = self.make(life).packet()
        self.assertIsNone(check(packet, None)["belief"])
        for b in (
            guess(" "),
            guess("A", "sense:381"),
            guess("A", "goal"),
            guess("A", "frame:8"),
            guess("A", confidence="withdrawn"),
            guess("A", revises="belief:1"),
        ):
            with self.assertRaises(InvalidReply):
                check(packet, b)
        life.remember(1, 150, 180, decision(guess("The label may be wrong.")))
        next_packet = self.make(life, 185).packet()
        with self.assertRaises(InvalidReply):
            check(next_packet, guess("It is true because I thought it before.", "belief:1"))
        life.sample([voice(250, "No.", "Visitor")])
        future = life.spoken(300, 1)[0]["ref"]
        with self.assertRaises(ValueError):
            life.remember(2, 190, 220, decision(guess("A", future)))
        self.assertIsNone(life.inspect("turn:2"))
        with self.assertRaises(ValueError):
            life.remember(2, 190, 220, decision(guess("A"), [NOTE | {"ref": "plan:99.2"}]))
        self.assertIsNone(life.inspect("belief:2"))
        self.assertEqual(next_packet, self.make(life, 185).packet())
        self.assertEqual(next_packet["mayRevise"], ["belief:1"])
        self.assertNotIn("beliefs", SituatedTurn(life, dispatch(185, 1, 9), None).packet())
