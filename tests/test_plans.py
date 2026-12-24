import unittest

from host.model import InvalidReply
from host.plans import Choice, Notebook, instructions


def frame(tick, words=None):
    return {
        "tick": tick,
        "personal": {"goal": "Rest", "memories": []},
        "actions": ["wait"],
        "targets": [{"frame": tick}],
        "images": [{"tick": tick, "frame": tick, "png": "sample"}],
        "sensations": [{"words": words}] if words else [],
        "self": {"last": None},
    }


def note(ref, state="active"):
    return {
        "ref": ref,
        "aim": "Greet a visitor",
        "state": state,
        "confirmed": None,
        "next": "Introduce myself",
        "reason": None,
    }


def reply(*changes):
    return {
        "observation": "Someone spoke.",
        "guess": None,
        "indication": "none",
        "intention": "Listen",
        "evidence": ["self"],
        "action": {"action": "wait"},
        "speech": None,
        "changes": list(changes),
    }


class PlanTests(unittest.TestCase):
    def test_own_notes_outlast_the_incoming_cue_and_other_work(self):
        book = Notebook()
        packet = book.input(frame(1, "Speak to the person at the gate"))
        choice = reply(note("cue:0"))
        Choice(**choice).check(packet)
        book.remember(packet, choice)
        choice["changes"][0]["aim"] = "corrupted"
        second = book.input(frame(2))
        self.assertEqual(second["plans"][0]["aim"], "Greet a visitor")
        self.assertNotIn("gate", str(second))
        paused = note("plan:1", "paused") | {"reason": "I heard something."}
        book.remember(second, reply(paused))
        for tick in range(3, 15):
            packet = book.input(frame(tick))
            book.remember(packet, reply(note("self", "complete")))
        last = book.input(frame(15))
        self.assertEqual(len(last["plans"]), 5)
        kept = last["plans"][0]
        self.assertEqual(kept["source"], {"tick": 1, "ref": "cue:0"})
        self.assertEqual(kept["state"], "paused")
        self.assertEqual(kept["reason"], paused["reason"])
        self.assertEqual([im["tick"] for im in last["images"]], [14, 15])
        self.assertEqual(last["targets"], [{"frame": 15}])
        revised = reply(note("plan:1", "abandoned")) | {"evidence": ["plan:1"]}
        Choice(**revised).check(last)
        book.remember(last, revised)
        self.assertEqual(book.input(frame(16))["plans"][0]["state"], "abandoned")
        self.assertEqual(kept["state"], "paused")

    def test_speech_never_auto_assigns_a_commitment(self):
        for changes in [[], [note("cue:0", "declined")]]:
            book = Notebook()
            first = book.input(frame(1, "Please help me"))
            book.remember(first, reply(*changes))
            packet = book.input(frame(2))
            self.assertNotIn("Please help me", str(packet))
            self.assertEqual(packet["personal"], first["personal"])
            self.assertFalse(any(p["state"] == "active" for p in packet["plans"]))

    def test_sources_and_target_frames_are_private(self):
        book = Notebook()
        book.remember(book.input(frame(1)), reply())
        packet = book.input(frame(2))
        for bad in [
            reply(note("plan:1")),
            reply(note("cue:0")),
            reply(note("frame:3")),
            reply(note("self"), note("self")),
            reply() | {"evidence": ["plan:1"]},
            reply() | {"action": {"action": "look", "uv": [0.5, 0.6], "frame": 1}},
        ]:
            with self.assertRaises(InvalidReply):
                Choice(**bad).check(packet)
        for forbidden in ("desk", "parcel", "visitor", "recipient"):
            self.assertNotIn(forbidden, instructions())
