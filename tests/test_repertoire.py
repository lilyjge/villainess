"""Every recorded prefix has its original schema and instructions."""

import unittest
from types import SimpleNamespace

from host.day import Day
from host.locomotion import CourtChoice, ExchangeChoice
from host.perspective import PersonalChoice, PerspectiveTurn
from host.repertoire import SITUATED, CourtTurn, configure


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
