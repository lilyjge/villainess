"""A private utterance can cue another sound without resolving its meaning."""

import unittest

from host.cognition import Attention, SituatedTurn
from host.life import Life
from host.perspective import recorded_basis
from tests.test_cognition import voice
from tests.test_life import BACKGROUND, FINAL, IMAGE, dispatch


class Exchanges(unittest.TestCase):
    def build(self, phrase="Could you check the copper clasps?", *, spoken=True):
        life = Life(":memory:", "visitor", 1, BACKGROUND)
        self.addCleanup(life.db.close)
        life.sample([IMAGE | {"sense": "sight"}])
        line = FINAL | {
            "speech": {"text": phrase, "volume": "normal"},
            "notes": [],
            "thought": "A private remark.",
        }
        life.remember(1, 0, 30, line, spoken=spoken)
        return life

    def packet(
        self,
        life,
        *,
        cue="I found those copper clasps.",
        thought=None,
        goal="Go indoors.",
        **options,
    ):
        silent = FINAL | {"speech": None, "notes": [], "thought": None}
        life.remember(2, 400, 500, silent)
        life.remember(3, 1500, 1620, silent | {"thought": thought})
        if cue:
            life.sample([voice(1780, cue)])
        request = dispatch(1800, 2, 4)
        request["packet"]["personal"]["goal"] = goal
        return SituatedTurn(
            life, request, None, policy=Attention(exchanges=True, **options)
        ).packet()

    def test_spoken_and_heard_are_separately_citable_in_both_languages(self):
        for phrase, cue in [
            ("Could you check the copper clasps?", "Have you seen the copper clasps?"),
            ("能看看这块绣花布吗？", "那块绣花布收好了。"),
        ]:
            life = self.build(phrase)
            life.sample([voice(80, "On the shelf.")])
            packet = self.packet(life, cue=cue)
            a, b = packet["recalled"]
            self.assertEqual((a["kind"], a["reason"], a["words"]), ("output", "topic", phrase))
            self.assertEqual(
                (b["kind"], b["reason"], b["words"]), ("hearing", "adjacent", "On the shelf.")
            )
            self.assertNotIn("thought", a)
            self.assertNotIn("speaker", b)
            for item in (a, b):
                self.assertIn(item["ref"], packet["availableSources"])
                self.assertEqual(
                    recorded_basis(packet, item["ref"]),
                    {"kind": item["kind"], "tick": item["tick"]},
                )
            self.assertEqual(len(packet["targets"]), 1)

    def test_no_invented_topic_or_confident_attribution(self):
        for cue in (None, "Have a seat."):
            self.assertEqual(self.packet(self.build(), cue=cue)["recalled"], [])
        for observations in (
            [voice(80, "A"), voice(80, "B")],
            [voice(1810, "Future")],
            [voice(399, "Late")],
        ):
            life = self.build()
            life.sample(observations)
            recalled = self.packet(life)["recalled"]
            self.assertEqual([x["kind"] for x in recalled], ["output"])
        self.assertEqual(self.packet(self.build(spoken=False))["recalled"], [])

    def test_a_goal_needs_a_current_personal_cue(self):
        goal = "Bring my copper clasps back to the workshop."
        self.assertEqual(self.packet(self.build(), cue=None, goal=goal)["recalled"], [])
        p = self.packet(self.build(), cue=None, goal=goal, thought="The clasps are still missing.")
        self.assertEqual(p["recalled"][0]["reason"], "goal")

    def test_a_second_sound_spends_another_slot_and_obeys_the_hearing_limit(self):
        for limits in ({"slots": 1}, {"testimony": 0}):
            life = self.build()
            life.sample([voice(85, "I will see.")])
            self.assertEqual(
                [x["kind"] for x in self.packet(life, **limits)["recalled"]], ["output"]
            )

    def test_repeated_cues_and_direct_reads_do_not_refresh_the_same_reminder(self):
        life = self.build()
        first = self.packet(life)
        policy = Attention(exchanges=True)
        again = SituatedTurn(life, dispatch(1800, 2, 4), None, policy=policy).packet()
        self.assertEqual(first["recalled"], again["recalled"])
        self.assertEqual(
            SituatedTurn(life, dispatch(1900, 3, 5), None, policy=policy).packet()["recalled"], []
        )
        self.assertEqual(life.inspect("turn:1")["speech"]["text"], first["recalled"][0]["words"])
        life.sample([voice(2570, "I have those copper clasps.")])
        self.assertIn(
            first["recalled"][0],
            SituatedTurn(life, dispatch(2600, 4, 6), None, policy=policy).packet()["recalled"],
        )

    def test_a_later_own_line_breaks_temporal_adjacency(self):
        life = self.build()
        life.remember(
            8, 60, 85, FINAL | {"speech": {"text": "It is sunny.", "volume": "normal"}, "notes": []}
        )
        life.sample([voice(120, "I agree.")])
        p = self.packet(life)
        self.assertEqual([x["kind"] for x in p["recalled"]], ["output"])
