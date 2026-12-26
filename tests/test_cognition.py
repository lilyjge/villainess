"""Counterfactual observers in unrelated tasks. No scene imports or model calls."""

import unittest

from host.cognition import Attention, SituatedTurn, hand_expectation
from host.life import Life
from host.store import compact
from tests.test_life import BACKGROUND, FINAL, IMAGE, NOTE, dispatch


def voice(tick, words, name=None):
    event = {
        "sense": "hearing",
        "sound": "voice",
        "strength": "clear",
        "bearing": "left",
        "tick": tick,
        "words": words,
    }
    if name:
        event["speaker"] = name
    return event


class Cognition(unittest.TestCase):
    def observer(self):
        life = Life(":memory:", "visitor", 1, BACKGROUND)
        self.addCleanup(life.db.close)
        life.sample([IMAGE | {"sense": "sight"}])
        return life

    def make(self, life, tick=6000, *, slots=4, nearby=None):
        request = dispatch(tick, 2, 10)
        request["packet"]["personal"] = {"goal": "Keep the workspace tidy.", "nearby": nearby or []}
        return SituatedTurn(life, request, None, policy=Attention(slots=slots))

    def test_cue_can_restore_paused_intention_amid_interference(self):
        for words, aim in [
            ("Has the kiln cooled?", "Inspect the kiln"),
            ("窑炉凉了吗？", "去查看窑炉"),
        ]:
            life = self.observer()
            life.remember(1, 0, 20, FINAL | {"notes": [NOTE | {"state": "paused", "aim": aim}]})
            for serial in range(2, 9):
                life.remember(
                    serial,
                    serial * 500,
                    serial * 500 + 10,
                    FINAL | {"notes": [NOTE | {"aim": "Sort tools " + str(serial)}]},
                )
            before = self.make(life).packet()
            self.assertNotIn(aim, compact(before))
            life.sample([voice(5991, words)])
            packet = self.make(life).packet()
            self.assertEqual(len(packet["intentions"]) + len(packet["recalled"]), 4)
            recalled = next(n for n in packet["intentions"] if n["aim"] == aim)
            self.assertEqual(recalled["state"], "paused")
            self.assertEqual(recalled["reason"], "cue")
            self.assertEqual(recalled["origin"]["ref"], "frame:1")
            self.assertEqual(packet["targets"], [{"frame": 2}])
            self.assertEqual([i["frame"] for i in packet["images"]], [2])
            self.assertIn(recalled["id"], packet["availableSources"])
            self.assertEqual(packet, self.make(life).packet())

    def test_last_revision_wins_and_closed_work_stays_closed(self):
        life = self.observer()
        life.remember(
            1, 0, 5, FINAL | {"notes": [NOTE | {"aim": "Revisit observatory", "state": "active"}]}
        )
        life.remember(
            2,
            20,
            40,
            FINAL
            | {
                "notes": [
                    NOTE | {"ref": "plan:1.0", "aim": "Revisit observatory", "state": "declined"}
                ]
            },
        )
        self.assertFalse(self.make(life).packet()["intentions"])
        p = self.make(life, nearby=["Observatory"]).packet()
        self.assertEqual([n["state"] for n in p["intentions"]], ["declined"])
        self.assertFalse(life.intentions(pending=True))

    def test_retrieved_words_remain_dated_testimony_and_are_private(self):
        one, two = self.observer(), self.observer()
        one.sample([voice(20, "Violet cloth is upstairs.", "Visitor")])
        for life in [one, two]:
            life.sample([voice(5983, "Where is the violet cloth?")])
        before = self.make(two).packet()
        packet = self.make(one).packet()
        self.assertEqual(len(packet["recalled"]), 1)
        entry = packet["recalled"][0]
        self.assertEqual(
            (entry["speaker"], entry["tick"], entry["kind"]), ("Visitor", 20, "hearing")
        )
        self.assertIn(entry["ref"], packet["availableSources"])
        self.assertNotIn("upstairs", compact(before))
        one.sample([voice(6001, "Violet cloth is on the roof.")])
        self.assertEqual(packet, self.make(one).packet())
        self.assertEqual(before, self.make(two).packet())
        self.assertEqual(len(packet["dialogue"]), 1)

    def test_source_pointer_cannot_give_an_old_image_an_aim(self):
        life = self.observer()
        life.remember(1, 0, 40, FINAL)
        turn = self.make(life)
        self.assertIn("frame:1", turn.packet()["availableSources"])
        turn.read({"inspect_memory": ["frame:1"]}, 6001)
        packet = turn.packet()
        self.assertEqual({i["frame"] for i in packet["images"]}, {1, 2})
        self.assertEqual(packet["targets"], [{"frame": 2}])

    def conversation(self, speaker=None, state="paused", ambiguous=False):
        life = self.observer()
        initial = voice(50, "Mend the rope when you have time.", speaker) | {"strength": "loud"}
        life.sample([initial])
        if ambiguous:
            life.sample([voice(50, "Try the other door.")])
        ref = life.cite_hearing([initial])[0]["ref"]
        note = NOTE | {"ref": ref, "aim": "Repair cord", "state": state}
        life.remember(1, 60, 80, FINAL | {"notes": [note], "sources": [ref]})
        for n in range(2, 6):
            other = NOTE | {"ref": "goal", "aim": f"Check equipment {n}"}
            life.remember(n, n * 900, n * 900 + 20, FINAL | {"notes": [other]})
        return life

    def test_a_returning_familiar_voice_can_cue_one_unfinished_note(self):
        for speaker in ("Neighbour", "邻居"):
            for known in (speaker, "Another", None):
                life = self.conversation(speaker)
                life.sample([voice(5800, "Good afternoon.", known)])
                packet = self.make(life).packet()
                plans = [n for n in packet["intentions"] if n["reason"] == "voice"]
                self.assertFalse(packet["recalled"])
                self.assertEqual(bool(plans), speaker == known)
                if plans:
                    self.assertEqual(len(plans), 1)
                    self.assertEqual(plans[0]["origin"]["speaker"], speaker)
                    self.assertEqual(plans[0]["origin"]["tick"], 50)
                    self.assertEqual(plans[0]["state"], "paused")
                    self.assertEqual(plans[0]["aim"], "Repair cord")
                    self.assertIn(plans[0]["origin"]["ref"], packet["availableSources"])
                    self.assertNotIn("Mend the rope", compact(packet))
                life.remember(8, 5800, 5810, FINAL | {"notes": []})
                life.sample([voice(5983, "Good evening.", known)])
                self.assertNotIn("Repair cord", compact(self.make(life).packet()))

    def test_only_an_unambiguous_loud_sample_can_link_an_unidentified_voice(self):
        for at, strength, ambiguous, expected in (
            (50, "loud", False, True),
            (50, "loud", True, False),
            (50, "clear", False, False),
            (51, "loud", False, False),
            (5983, "loud", False, False),
        ):
            life = self.conversation(ambiguous=ambiguous)
            cue = voice(5983, "Good evening.") | {"strength": strength, "similarVoiceAt": at}
            life.sample([cue])
            p = self.make(life).packet()
            self.assertEqual(p["dialogue"][-1]["similarVoiceAt"], at)
            self.assertNotIn("speaker", compact(p))
            self.assertEqual("Repair cord" in compact(p), expected)
            self.assertEqual(p["targets"], [{"frame": 2}])
            self.assertEqual(len(p["intentions"]), 4)

    def test_return_cannot_reopen_a_declined_or_completed_plan(self):
        for state in ("declined", "complete", "abandoned"):
            life = self.conversation("Worker", state=state)
            life.sample([voice(5800, "Good morning.", "Worker")])
            self.assertNotIn("Repair cord", compact(self.make(life).packet()))

    def test_overlap_in_one_short_word_cannot_resurface_testimony(self):
        for a, b in [
            ("Did you leave the station?", "I closed the book."),
            ("姐姐在院子里。", "姐姐可安好？"),
        ]:
            life = self.observer()
            life.sample([voice(12, a), voice(5930, b)])
            self.assertFalse(self.make(life).packet()["recalled"])

    def test_an_earlier_question_is_not_a_new_cue_on_every_turn(self):
        life = self.observer()
        life.sample(
            [voice(20, "Violet cloth upstairs."), voice(5800, "Where is the violet cloth?")]
        )
        self.assertTrue(self.make(life).packet()["recalled"])
        life.remember(1, 5820, 5930, FINAL | {"notes": []})
        packet = self.make(life).packet()
        self.assertFalse(packet["recalled"])
        self.assertTrue(packet["dialogue"])
        # This arrived after the opening, while the actor was still deciding.
        life.sample([voice(5910, "Someone asked about violet cloth.")])
        self.assertTrue(self.make(life).packet()["recalled"])

    def test_body_expectation_is_not_success(self):
        action = {"action": "place", "hand": "left"}
        out = [{"ref": "turn:8", "action": action}]
        body = {"hands": {"left": "light load", "right": "empty"}, "activity": "place"}
        self.assertEqual(hand_expectation(out, body)["comparison"], "pending")
        body["activity"] = "idle"
        self.assertEqual(hand_expectation(out, body)["comparison"], "unexpected")
        action["action"] = "reach"
        report = hand_expectation(out, body)
        self.assertEqual(report["comparison"], "consistent")
        self.assertNotIn("object", report)
        self.assertNotIn("success", report)
        self.assertEqual(body["hands"]["left"], "light load")

    def test_a_decision_to_continue_preserves_only_unfinished_motor_predictions(self):
        hands = {"left": "light load", "right": "empty"}
        action = {"action": "reach", "hand": "left"}

        def packet(activity, movement=None, *, enabled=True, later=0):
            life = self.observer()
            life.remember(1, 0, 10, FINAL | {"action": action, "notes": []})
            life.sample([{"tick": 31, "sense": "body", "activity": activity, "hands": hands}])
            life.remember(2, 40, 70, FINAL | {"action": movement, "notes": []})
            if later:
                life.remember(3, 76, 80, FINAL | {"notes": []})
            life.sample([{"tick": 91, "sense": "body", "activity": "idle", "hands": hands}])
            start = dispatch(122, 2, 4)
            start["packet"]["self"]["hands"] = hands
            return SituatedTurn(life, start, None, policy=Attention(pending_grip=enabled)).packet()

        for later in (0, 1):
            confirmed = packet("reach", later=later)
            self.assertEqual(confirmed["handPrediction"]["comparison"], "consistent")
            self.assertEqual(confirmed["handPrediction"]["request"], "turn:1")
            self.assertIn("turn:1", confirmed["availableSources"])
            self.assertNotIn("handPrediction", packet("idle", later=later))
        self.assertNotIn("handPrediction", packet("reach", enabled=False))
        self.assertNotIn("handPrediction", packet("reach", {"action": "stop"}))
        self.assertNotIn("handPrediction", packet("place"))

    def test_compare_both_grips_only_after_the_transfer_was_attempted(self):
        change = {"action": "switch", "fromHand": "right"}
        steps = [{"action": "reach", "hand": "right"}, change]
        recent = [{"ref": "turn:9", "action": {"action": "sequence", "sequence": steps}}]
        hands = {"left": "empty", "right": "light load"}
        body = {"hands": hands, "activity": "idle", "step": {"index": 2, "pending": True}}
        before = hand_expectation(recent, body)
        self.assertEqual(before["expected"], "loaded")
        self.assertEqual(before["comparison"], "consistent")
        self.assertNotIn("receiving", before)
        body.pop("step")
        self.assertEqual(
            hand_expectation(recent, body | {"activity": "switch"})["comparison"], "pending"
        )
        for a, b in (("light load", "light load"), ("empty", "empty"), ("empty", "heavy load")):
            hands.update(left=a, right=b)
            self.assertEqual(hand_expectation(recent, body)["comparison"], "unexpected")
        hands.update(left="light load", right="empty")
        after = hand_expectation(recent, body)
        self.assertEqual(after["comparison"], "consistent")
        self.assertEqual(
            after["receiving"], {"hand": "left", "expected": "loaded", "felt": "loaded"}
        )
        self.assertEqual(after, hand_expectation([{"ref": "turn:9", "action": change}], body))
        self.assertNotIn("success", after)

    def test_a_line_attempted_while_still_speaking_is_not_remembered_as_said(self):
        life = self.observer()
        speech = {"volume": "normal", "text": "Leave it there."}
        life.remember(1, 0, 10, FINAL | {"speech": speech}, spoken=False)
        packet = self.make(life, 20).packet()
        self.assertIsNone(packet["recent"][0]["speech"])
        self.assertEqual(packet["recent"][0]["unspoken"], speech)
        self.assertEqual(packet["dialogue"], [])

    def test_too_many_steps_do_not_erase_recent_speech(self):
        life = self.observer()
        life.sample(
            [voice(5400, "Would you hold this?")]
            + [
                {
                    "tick": 5400 + i,
                    "sense": "hearing",
                    "sound": "step",
                    "strength": "faint",
                    "bearing": "right",
                }
                for i in range(1, 301)
            ]
        )
        self.assertEqual(self.make(life).packet()["dialogue"][0]["words"], "Would you hold this?")


if __name__ == "__main__":
    unittest.main()
