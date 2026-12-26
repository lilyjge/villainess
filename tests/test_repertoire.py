"""Every recorded prefix has its original schema and instructions."""

import unittest
from copy import deepcopy
from types import SimpleNamespace

from host.brief import (
    BRIEF,
    EDITION,
    GAPS,
    INITIAL,
    DailyChanging,
    DailyChoice,
    DailyDriven,
    DailyFollowing,
    DailyStepping,
    guidance,
    without_labels,
)
from host.change import CHANGE, ChangingChoice
from host.day import Day
from host.follow import FOLLOW, FollowingChoice
from host.impulses import IMPULSES, DrivenChoice
from host.locomotion import CourtChoice, ExchangeChoice
from host.perspective import PersonalChoice, PerspectiveTurn
from host.repertoire import GUIDED_REACH, SITUATED, CourtTurn, configure
from host.steps import STEPS, SteppingChoice
from host.store import compact
from host.writing import WritingChoice
from tests.brief import calibration, contract, current


def selected(flags, memory="situated"):
    session = SimpleNamespace(context=Day.context, instructions=Day.instructions, reply=Day.reply)
    config = {"schedule": flags, "scene": {"timedOffers": True, "setting": {}}, "memory": memory}
    configure(session, config)
    return session


class Contracts(unittest.TestCase):
    def test_preserve_history(self):
        self.assertIs(Day.reply, CourtChoice)
        legacy = selected({}, "recent-completions")
        self.assertIs(legacy.reply, ExchangeChoice)
        self.assertIs(legacy.turn_type, CourtTurn)
        self.assertTrue(legacy.instructions.startswith("You are one person."))
        with self.assertRaisesRegex(ValueError, "Unknown memory"):
            selected({}, "unknown")

    def test_daily_guide_keeps_every_action_and_order(self):
        full, brief = current()
        self.assertIs(full.reply, SteppingChoice)
        self.assertIs(brief.reply, DailyStepping)
        self.assertEqual(
            brief.instructions, BRIEF + FOLLOW + CHANGE + IMPULSES + STEPS + GUIDED_REACH
        )
        self.assertTrue(full.instructions.endswith(GUIDED_REACH))
        flags = {flag: True for flag, _, _ in SITUATED if flag != "following"}
        prior = {
            "scene": {"timedOffers": True},
            "schedule": {"interpretation": True, **flags},
            "memory": "situated",
        }
        self.assertIs(contract(prior).reply, WritingChoice)
        self.assertIs(contract(prior | {"guidance": EDITION}).reply, DailyChoice)
        prior["schedule"].update(following=True, handChange=False)
        self.assertIs(contract(prior).reply, FollowingChoice)
        older = contract(prior | {"guidance": EDITION})
        self.assertIs(older.reply, DailyFollowing)
        self.assertNotIn(CHANGE, older.instructions)
        self.assertTrue(older.instructions.endswith(FOLLOW))
        prior["schedule"].update(handChange=True, impulses=False)
        self.assertIs(contract(prior).reply, ChangingChoice)
        previous = contract(prior | {"guidance": EDITION})
        self.assertIs(previous.reply, DailyChanging)
        self.assertTrue(previous.instructions.endswith(CHANGE))
        self.assertNotIn(IMPULSES, previous.instructions)
        prior["schedule"].update(impulses=True, steps=False)
        self.assertIs(contract(prior).reply, DrivenChoice)
        previous = contract(prior | {"guidance": EDITION})
        self.assertIs(previous.reply, DailyDriven)
        self.assertTrue(previous.instructions.endswith(IMPULSES))
        self.assertNotIn(STEPS, previous.instructions)
        self.assertLess(len(BRIEF), len(full.instructions) / 2)
        self.assertEqual(brief.turn_type.keywords, full.turn_type.keywords)
        canonical = full.reply.model_json_schema()
        schema = brief.reply.model_json_schema()
        self.assertEqual(compact(without_labels(canonical)), compact(schema))
        self.assertLess(len(compact(schema)), len(compact(canonical)))
        self.assertEqual(full.reply.model_json_schema(), canonical)
        self.assertTrue(schema["$defs"]["Write"]["additionalProperties"] is False)
        self.assertEqual(schema["$defs"]["Write"]["properties"]["size"]["minimum"], 0.012)

    def test_load_advice_matches_the_recorded_world(self):
        self.assertEqual(guidance({}), INITIAL)
        self.assertEqual(guidance({"turnTaking": True}), INITIAL + GAPS)
        self.assertIn("Unload before lifting.", INITIAL)
        self.assertNotIn("Unload before lifting.", BRIEF)
        self.assertIn("reachable load on top", BRIEF)
        full, _ = current()
        self.assertNotIn("Unload a support", full.instructions)
        self.assertIn("carry, slide or offer", full.instructions)

    def test_receipt_calibration_encloses_schema_growth_and_shrinkage(self):
        stats = {
            "recorded_instructions": 160,
            "recorded_schema": 400,
            "brief_instructions": 250,
            "brief_schema": 510,
        }
        calls = [(1, ("image-check",), 249), (2, ("image-check",), 264)]
        calls += [(i, ("day",), n) for i in range(10) for n in (None, 2009)]
        result = calibration([(stats, calls)])
        self.assertEqual(result["decision"], {"low": 2000, "high": 2300})
        self.assertEqual(result["imageCheck"], {"low": 249, "high": 270})
        stats["brief_schema"] = 190
        self.assertEqual(calibration([(stats, calls)])["decision"], {"low": 1800, "high": 2100})
        with self.assertRaises(ValueError):
            calibration([(stats, calls[:-2])])

    def test_bad_edition_and_partial_schema(self):
        for edition in ["unknown", EDITION]:
            with self.assertRaisesRegex(ValueError, "guidance"):
                contract({"guidance": edition, "scene": {}, "schedule": {}})

    def test_preserve_properties_named_title(self):
        original = {"title": "Record", "properties": {"title": {"title": "Book", "type": "string"}}}
        before = deepcopy(original)
        self.assertEqual(without_labels(original), {"properties": {"title": {"type": "string"}}})
        self.assertEqual(original, before)

    def test_prefixes_have_distinct_schemas_and_extend_prior_text(self):
        flags = {"interpretation": True}
        prior = selected(flags)
        self.assertIs(prior.reply, PersonalChoice)
        self.assertIs(prior.turn_type.func, PerspectiveTurn)
        for flag, schema, instructions in SITUATED:
            flags[flag] = True
            current = selected(flags)
            self.assertIs(current.reply, schema)
            self.assertEqual(current.instructions, prior.instructions + instructions)
            self.assertIsNot(current.reply, prior.reply)
            self.assertTrue(issubclass(schema, prior.reply))
            self.assertEqual(len(schema.model_json_schema()["properties"]), 1)
            prior = current
        # Enabling a later feature does not silently enable a missing earlier one.
        flags[SITUATED[0][0]] = False
        self.assertIs(selected(flags).reply, PersonalChoice)
