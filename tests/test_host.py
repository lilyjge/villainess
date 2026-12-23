"""Run with the wrapper virtualenv. No account or graphics required."""

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from host.model import Model, request
from host.smoke import QUESTION, Direction, known_image, smoke
from host.store import Store


def response(direction):
    return SimpleNamespace(
        model="fixture",
        output_text=json.dumps({"direction": direction}),
        usage=SimpleNamespace(model_dump=lambda **_: {"input_tokens": 123, "output_tokens": 8}),
    )


class HostTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name))
        self.addCleanup(self.store.db.close)
        self.packet = {"images": [{"frame": 1, "png": "data:image/png;base64,AA=="}]}
        self.key = ("private trial label", 0, "probe")
        self.send = AsyncMock(return_value=response("left"))
        self.model = Model(self.store, 2, self.send)

    async def ask(self):
        return await self.model.ask(self.key, self.packet, QUESTION, Direction)

    async def test_reopening_cannot_dispatch_or_charge_twice(self):
        self.assertEqual(await self.ask(), {"direction": "left"})
        self.assertEqual(await self.ask(), {"direction": "left"})
        self.send.assert_awaited_once()
        (row,) = self.store.receipts()
        self.assertEqual(row["images"], 1)
        self.assertEqual(row["usage"]["input_tokens"], 123)
        self.assertNotIn(QUESTION, str(list(self.store.db.iterdump())))
        self.assertNotIn(self.key[0], str(self.send.call_args))
        self.packet["tick"] = 50
        with self.assertRaisesRegex(ValueError, "changed"):
            await self.ask()
        self.send.assert_awaited_once()

    async def test_retry_uses_budget_and_does_not_record_provider_errors(self):
        error = RuntimeError("raw traffic")
        error.status_code = 503
        self.send.side_effect = [error, response("unclear")]
        with patch("host.model.asyncio.sleep", new=AsyncMock()):
            await self.ask()
        self.assertEqual([r["retry"] for r in self.store.receipts()], [0, 1])
        self.assertNotIn("raw traffic", str(list(self.store.db.iterdump())))
        self.key = ("another", 1, "probe")
        with self.assertRaisesRegex(RuntimeError, "limit"):
            await self.ask()
        self.assertEqual(self.send.await_count, 2)

    async def test_malformed_answer_has_a_receipt_but_no_decision(self):
        self.send.return_value = response("secret")
        with self.assertRaisesRegex(RuntimeError, "invalid reply"):
            await self.ask()
        row, retry = self.store.receipts()
        self.assertEqual(retry["retry"], 1)
        self.assertEqual(row["usage"]["output_tokens"], 8)
        self.assertNotIn("secret", str(list(self.store.db.iterdump())))
        self.assertEqual(self.store.db.execute("SELECT count(*) FROM decisions").fetchone()[0], 0)

    async def test_interrupted_dispatch_stays_reserved(self):
        self.store.reserve(self.key, "fixture", "digest", 1, 2)
        with self.assertRaisesRegex(RuntimeError, "dispatched"):
            await self.ask()
        self.send.assert_not_awaited()

    async def test_failed_probe_still_compares_both_directions(self):
        self.send.return_value = response("right")
        with (
            patch.object(Path, "is_file", return_value=True),
            patch.object(Path, "read_bytes", side_effect=[b"a", b"b"]),
            self.assertRaisesRegex(RuntimeError, "Image check failed"),
        ):
            await smoke(self.model)
        self.assertEqual(self.send.await_count, 2)

    async def test_authentication_requires_login_without_retries(self):
        from openai_codex_client import AuthError

        self.send.side_effect = AuthError("private error")
        with self.assertRaisesRegex(RuntimeError, "login required"):
            await self.ask()
        self.send.assert_awaited_once()
        self.assertEqual(self.store.receipts()[0]["status"], "AuthError")

    async def test_failed_login_still_exports_the_partial_review(self):
        from host.__main__ import main

        async def stopped(model):
            error = RuntimeError("raw traffic")
            error.status_code = 401
            self.send.side_effect = error
            model.send = self.send
            await model.ask(self.key, self.packet, QUESTION, Direction)

        args = SimpleNamespace(
            live=True, replay=False, field_guide=False, out=self.store.directory, limit=2, repeats=2
        )
        with (
            patch("host.__main__.worker"),
            patch("host.__main__.preflight", return_value={}),
            patch("host.__main__.smoke", new=stopped),
            self.assertRaisesRegex(RuntimeError, "login required"),
        ):
            await main(args)
        data = json.loads((args.out / "baseline.json").read_text())
        self.assertEqual(data["cost"]["attempts"], 1)
        self.assertEqual(data["cost"]["completed"], 0)
        self.assertEqual(data["trials"], [])
        self.assertEqual(data["models"], [])
        self.assertEqual(data["attemptedModels"], [self.model.name])
        self.assertNotIn("raw traffic", (args.out / "review.html").read_text())

    async def test_a_run_cannot_mix_models(self):
        await self.ask()
        self.model.name = "different"
        self.key = ("second", 0, "probe")
        with self.assertRaisesRegex(ValueError, "Model changed"):
            await self.ask()
        self.send.assert_awaited_once()

    async def test_a_resumed_baseline_counts_comparison_attempts(self):
        from host.__main__ import main

        extra = Store(self.store.directory / "field-guide")
        extra.reserve(("example", 0, "decision"), "fixture", "digest", 0, 1)
        extra.db.close()

        async def probe(model):
            model.send = self.send
            await model.ask(self.key, self.packet, QUESTION, Direction)

        args = SimpleNamespace(
            live=True, replay=False, field_guide=False, out=self.store.directory, limit=1, repeats=1
        )
        with (
            patch("host.__main__.worker"),
            patch("host.__main__.preflight", return_value={}),
            patch("host.__main__.smoke", new=probe),
            self.assertRaisesRegex(RuntimeError, "limit"),
        ):
            await main(args)
        self.send.assert_not_awaited()
        self.assertFalse(self.store.receipts())

    async def test_speech_retry_only_clarifies_the_format_and_can_replay(self):
        from host.decision import INSTRUCTIONS, Decision
        from host.trials import Playback

        key = ("private", 0, "decision")
        packet = {"sensations": [], "personal": {"memories": []}, "images": []}

        def chosen(action):
            result = response("left")
            result.output_text = json.dumps(
                {
                    "observation": "Quiet.",
                    "indication": "none",
                    "intention": "Think.",
                    "evidence": ["self"],
                    "action": {"action": action},
                    "speech": None,
                }
            )
            return result

        self.send.side_effect = [chosen("speak"), chosen("wait")]
        with patch("host.model.asyncio.sleep", new=AsyncMock()):
            answer = await self.model.ask(key, packet, INSTRUCTIONS, Decision)
        first, second = [c.kwargs.copy() for c in self.send.call_args_list]
        self.assertTrue(second.pop("instructions").startswith(first.pop("instructions")))
        self.assertEqual(first, second)
        self.assertTrue(self.store.missing_speech(key))
        self.assertEqual(
            await Playback(self.store).ask(key, packet, INSTRUCTIONS, Decision), answer
        )
        self.assertEqual(await self.model.ask(key, packet, INSTRUCTIONS, Decision), answer)
        self.assertEqual(self.send.await_count, 2)

    def test_replay_mismatch_preserves_both_originals(self):
        self.store.complete("first", {"tick": 0}, {"effects": []})
        path = self.store.directory / "archives" / "first.json"
        for tick, effects in ((1, []), (0, [1])):
            with self.assertRaisesRegex(ValueError, "Replay differs"):
                self.store.complete("first", {"tick": tick}, {"effects": effects})
            self.assertEqual(self.store.trials()["first"], {"tick": 0})
            self.assertEqual(json.loads(path.read_text()), {"effects": []})

    def test_images_have_no_side_channel(self):
        with patch.object(Path, "read_bytes", side_effect=[b"first", b"second"]):
            a, b = [
                request("same", known_image(Path(side)), QUESTION, Direction)
                for side in ("left", "right")
            ]
        self.assertNotEqual(
            a["input"][0]["content"][1].pop("image_url"),
            b["input"][0]["content"][1].pop("image_url"),
        )
        self.assertEqual(a, b)
        self.assertFalse(a["store"])


class DecisionTests(unittest.TestCase):
    def setUp(self):
        self.packet = {
            "sensations": [{"sound": "voice"}],
            "images": [{"frame": 3}],
            "personal": {"memories": []},
        }
        self.answer = {
            "observation": "I see something.",
            "indication": "unclear",
            "intention": "Take a closer look.",
            "evidence": ["frame:3", "cue:0"],
            "action": {"action": "look", "frame": 3, "uv": [0.4, 0.6]},
            "speech": None,
        }

    def validate(self, **override):
        from host.decision import Decision

        decision = Decision.model_validate(self.answer | override)
        decision.check(self.packet)

    def test_never_accept_world_targets_or_unsupplied_evidence(self):
        self.validate()
        self.validate(action={"action": "try", "capability": "mend"})
        self.validate(action={"action": "turn", "degrees": 180})
        for ref in ("cue:1", "frame:2", "description", "memory:0", "truth"):
            with self.assertRaises(ValueError):
                self.validate(evidence=[ref])
        for aim in ({"frame": 1}, {"at": [0, 0, 0]}, {"uv": [0, -0.1]}, {"uv": [1]}):
            with self.assertRaises(ValueError):
                self.validate(action=self.answer["action"] | aim)
        self.packet["images"] = []
        with self.assertRaises(ValueError):
            self.validate(evidence=["goal"])

    def test_unambiguous_strict_action_schema_and_caption_sources(self):
        from host.decision import Decision, Description

        schema = Decision.model_json_schema()
        arms = schema["properties"]["action"]["anyOf"]
        actions = [schema["$defs"][arm["$ref"].split("/")[-1]] for arm in arms]
        self.assertEqual(len({a["required"][0] for a in actions}), len(arms))
        for action in actions:
            self.assertEqual(list(action["properties"]), action["required"])
            self.assertFalse(action["additionalProperties"])
        Description(text="An outstretched hand.", frames=[3]).check(self.packet)
        for text, frames in (("Something.", [1]), ("", [3]), ("Many " * 31, [3])):
            with self.assertRaises(ValueError):
                Description(text=text, frames=frames).check(self.packet)


class PairTests(unittest.TestCase):
    def test_live_design_is_balanced_and_an_input_leak_aborts(self):
        from collections import Counter
        from copy import deepcopy

        from host.trials import gates, verify_pair

        arms = Counter((t.mode, t.scene["side"]) for t in gates(2))
        self.assertEqual(set(arms.values()), {9})
        left = {
            "images": [{"tick": t, "png": "data:image/png;base64,AA=="} for t in [10, 40, 70]],
            "targets": [1, 2, 3],
            "tick": 70,
        }
        right = deepcopy(left)
        verify_pair("fixture", left, right, False)
        right["images"][1]["png"] = "data:image/png;base64,AQ=="
        verify_pair("fixture", left, right, True)
        with self.assertRaises(ValueError):
            verify_pair("fixture", left, right, False)
        for change in ({"tick": 90}, {"targets": [3, 2, 1]}, {"description": "right"}):
            with self.assertRaises(ValueError):
                verify_pair("fixture", left, right | change, True)
