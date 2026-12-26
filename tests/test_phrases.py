"""Heard fragments stay individually dated, bounded and supported by the ear."""

import unittest
from copy import deepcopy

from host.cognition import Attention, SituatedTurn
from host.exchanges import passage, phrases
from host.life import Life
from host.perspective import recorded_basis
from tests.test_cognition import voice
from tests.test_life import BACKGROUND, FINAL, IMAGE, dispatch


class Phrases(unittest.TestCase):
    def cue(self, parts, count=128):
        life = Life(":memory:", "visitor", 1, BACKGROUND)
        self.addCleanup(life.db.close)
        life.sample([IMAGE | {"sense": "sight"}])
        silent = FINAL | {"notes": []}
        line = {"text": "Can you use the copper clasps?", "volume": "normal"}
        life.remember(1, 0, 30, silent | {"speech": line})
        life.remember(2, 500, 520, silent)
        life.remember(3, 1350, 1390, silent)
        life.sample(parts + [voice(1780, "You asked about those copper clasps.")])
        request = dispatch(1800, 2, 4)
        policy = Attention(exchanges=True, candidates=count, slots=2, testimony=1)
        p = SituatedTurn(life, request, None, policy=policy).packet()
        return life, p

    def test_late_words_retain_individual_dates_and_citations(self):
        first = voice(90, "Thank you,", "Neighbour")
        second = voice(140, "but I cannot.", "Neighbour") | {"continuesAt": 90}
        life, packet = self.cue([first, second])
        own, heard = packet["recalled"]
        self.assertEqual(own["kind"], "output")
        self.assertEqual(heard["reason"], "adjacent")
        self.assertEqual(passage(heard), "Thank you, but I cannot.")
        self.assertNotIn("continuation", life.inspect(heard["ref"]))
        for item in (heard, *heard["continuation"]):
            ref = item["ref"]
            self.assertEqual(item["words"], life.inspect(ref)["words"])
            self.assertIn(ref, packet["availableSources"])
            self.assertEqual(
                recorded_basis(packet, ref),
                {"kind": "hearing", "speaker": "Neighbour", "tick": item["tick"]},
            )
        self.assertEqual(self.cue([first])[1]["recalled"][1]["words"], first["words"])
        self.assertNotIn(
            "continuation", self.cue([first, second | {"tick": 2000}])[1]["recalled"][1]
        )

    def test_no_inferred_link_across_a_gap_bystander_or_truncated_history(self):
        a = voice(80, "不用，")
        b = voice(120, "谢谢。") | {"continuesAt": 80}
        self.assertEqual(passage(self.cue([a, b])[1]["recalled"][1]), "不用，谢谢。")
        for sequence in [
            [a, voice(120, "谢谢。")],
            [a, b | {"speaker": "Other"}],
            [a, voice(102, "Hi."), b],
            [a, b, voice(120, "Hello.")],
        ]:
            heard = self.cue(sequence)[1]["recalled"][1]
            self.assertEqual(passage(heard), "不用，")
        # The first old phrase might be a continuation itself if the hit
        # limit was reached. Grouping fewer records must not undo that guard.
        self.assertEqual([e["kind"] for e in self.cue([a, b], 3)[1]["recalled"]], ["output"])

    def test_limits_on_duration_count_characters_and_own_speech(self):
        sounds = [
            voice(50 * i, "OK.") | {"ref": f"sense:{i}", "continuesAt": 50 * (i - 1)}
            for i in range(1, 7)
        ]
        original = deepcopy(sounds)
        chunks = phrases(sounds, 400)
        self.assertEqual([len(c.get("continuation", [])) for c in chunks], [3, 1])
        self.assertEqual(sounds, original)
        self.assertEqual(len(phrases(sounds[:2], 100)), 2)
        self.assertEqual(len(phrases(sounds[:2], 400, [97])), 2)
        self.assertEqual(len(phrases([sounds[0], sounds[1] | {"tick": 291}], 400)), 2)
        self.assertEqual(len(phrases([sounds[0], sounds[1] | {"words": "x" * 218}], 400)), 2)
