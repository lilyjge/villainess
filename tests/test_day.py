"""No offscreen worker or subscription required."""

import json
import tempfile
import threading
import unittest
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from host.court import finish
from host.day import DayStore, Rehearsal, meter, play, setup
from host.locomotion import (
    CourtChoice,
    ExchangeChoice,
    GestureChoice,
    PhysicalChoice,
    WalkChoice,
)
from host.model import InvalidReply
from host.usage import TURN_TOKENS, breakdown, budget_used


class Court(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.out = Path(directory.name)
        self.args = SimpleNamespace(
            cast=Path("src/day/court.json"),
            people=5,
            speed=0.75,
            turns=8,
            interval=4,
            seconds=30,
            replay=False,
            live=False,
            limit=8,
            out=self.out,
        )

    def test_profiles(self):
        for cast in ["court", "qing"]:
            self.args.cast = Path("src/day") / (cast + ".json")
            spec = setup(self.args)
            residents = spec["scene"]["residents"]
            self.assertEqual(spec["schedule"]["turns"], [8] * 5)
            self.assertEqual(spec["schedule"]["daySkin"], 2)
            for person, background in zip(residents, spec["backgrounds"], strict=True):
                self.assertEqual(
                    set(person) - {"familiar", "callWords", "stays", "joinWalks"},
                    {"role", "goal", "identity"},
                )
                if cast == "qing":
                    self.assertEqual(person["callWords"], [person["role"]])
                    self.assertTrue(person["stays"])
                    self.assertNotIn("stays", background)
                else:
                    self.assertNotIn("callWords", person)
                self.assertEqual(background["identity"], person["identity"])
                self.assertEqual([s["text"] for s in background["sections"]], [person["goal"]])
        self.args.people = 2
        self.assertEqual(len(setup(self.args)["backgrounds"]), 2)

    def test_places_and_controller_routes(self):
        self.args.cast = self.out / "friends.json"
        cast = json.loads(Path("src/day/qing.json").read_text())[:2]
        cast[0].update(favourite="North hall", knownPlaces=["North hall"])
        self.args.cast.write_text(json.dumps(cast))
        with self.assertRaisesRegex(ValueError, "stays"):
            setup(self.args)
        cast[0]["stays"] = [{"place": "North hall", "seconds": 60}]
        cast[1]["routine"] = True
        self.args.cast.write_text(json.dumps(cast))
        self.assertEqual(setup(self.args)["schedule"]["localRoutes"], [True, True])
        self.args.live = True
        live = setup(self.args)
        self.assertEqual(live["schedule"]["localRoutes"], [False, True])
        self.assertEqual(live["schedule"]["visitMemory"], "voices")
        self.assertEqual(live["scene"]["residents"][0]["favourite"], "North hall")
        self.assertNotIn("favourite", live["scene"]["residents"][1])
        cast[0]["knownPlaces"] = ["Plum tree"]
        self.args.cast.write_text(json.dumps(cast))
        with self.assertRaisesRegex(ValueError, "favourite"):
            setup(self.args)

    def test_blank_or_large_profile(self):
        self.args.cast = self.out / "input.json"
        for goal in [" ", None, 15, "a" * 901]:
            self.args.cast.write_text(json.dumps([{"role": "A", "identity": "B", "goal": goal}]))
            with self.assertRaises(ValueError):
                setup(self.args)

    async def test_other_setting_and_invalid_layout_before_model_checks(self):
        self.args.cast = Path("tests/fixtures/workers.json")
        self.args.setting = Path("tests/fixtures/workroom.json")
        config = setup(self.args)
        self.assertNotIn("decorate", config["scene"])
        self.assertEqual(config["scene"]["residents"][0]["familiar"], [])
        self.assertEqual(config["scene"]["setting"]["room"]["floor"]["left"], 9)
        self.args.live = True
        broken = config["scene"]["setting"]
        broken["room"]["floor"]["right"] = 8
        self.args.setting = self.out / "invalid.json"
        self.args.setting.write_text(json.dumps(broken))
        with (
            patch("host.day.smoke", new_callable=AsyncMock) as smoke,
            patch("host.day.worker") as worker,
        ):
            with self.assertRaisesRegex(ValueError, "Invalid floor"):
                await play(self.args)
            smoke.assert_not_awaited()
            worker.assert_not_called()

    async def test_starting_place_checked_even_when_familiarity_is_omitted(self):
        self.args.cast = self.out / "profiles.json"
        people = [
            {
                "role": role,
                "identity": "New here",
                "goal": "Look",
                "startAt": "Plum tree",
                "fabric": 0x654321,
            }
            for role in ("Visitor", "Host")
        ]
        self.args.cast.write_text(json.dumps(people[:1]))
        config = setup(self.args)
        self.assertEqual(config["scene"]["residents"], people[:1])
        self.args.cast.write_text(json.dumps(people))
        self.args.live = True
        with (
            patch("host.day.smoke", new_callable=AsyncMock) as smoke,
            patch("host.day.worker") as worker,
        ):
            with self.assertRaisesRegex(ValueError, "need more space"):
                await play(self.args)
            smoke.assert_not_awaited()
            worker.assert_not_called()

    def test_sizes_pass_through_cast_preflight_with_strict_bounds(self):
        self.args.cast = self.out / "profiles.json"
        for n in (0.9, 1, 1.08, 1.1, True, 0.8, 1.2, "1"):
            people = [{"role": "Visitor", "identity": "New here", "goal": "Look", "bodyScale": n}]
            self.args.cast.write_text(json.dumps(people))
            if type(n) in (int, float) and 0.9 <= n <= 1.1:
                self.assertEqual(setup(self.args)["scene"]["residents"], people)
            else:
                with self.assertRaises(ValueError):
                    setup(self.args)

    def test_recorded_walk_consults_only_personal_places_and_current_activity(self):
        control = Rehearsal()
        idle = {
            "self": {"activity": "idle"},
            "personal": {"places": ["Bench", "Door"], "nearby": ["Bench"]},
            "sensations": [],
        }

        def act(packet, serial=1):
            reply = control.record("test", 0, serial, packet)[1]["finish"]
            self.assertIsNone(reply["speech"])
            return reply["action"]

        for t in (1, 2, 4, 5):
            self.assertEqual(act(idle, t), {"action": "walk", "place": "Door"})
        moving = idle | {"self": {"activity": "walk"}}
        self.assertIsNone(act(moving))
        self.assertEqual(
            act(moving | {"sensations": [{"bearing": "right", "words": "Hello."}]})["yaw"], -45
        )
        self.assertEqual(act(idle | {"personal": {"places": []}})["action"], "look")

    def test_navigation(self):
        reply = CourtChoice.model_validate(
            {
                "choice": {
                    "finish": {
                        "notes": [],
                        "thought": None,
                        "action": {"action": "walk", "place": "Gallery"},
                        "sources": [],
                        "speech": None,
                        "reconsiderAfterSeconds": None,
                    }
                }
            }
        )
        packet = {"availableSources": [], "personal": {"places": ["Gallery"]}}
        reply.check(packet)
        packet["personal"]["places"] = []
        with self.assertRaises(InvalidReply):
            reply.check(packet)

    def test_stop_short_requires_current_personal_frame(self):
        reply = WalkChoice.model_validate(
            {
                "choice": {
                    "finish": {
                        "notes": [],
                        "thought": None,
                        "action": {
                            "action": "approach",
                            "frame": 3,
                            "uv": [0.5, 0.4],
                            "shortOf": 1.3,
                        },
                        "sources": [],
                        "speech": None,
                        "reconsiderAfterSeconds": None,
                    }
                }
            }
        )
        packet = {"availableSources": [], "images": [{"frame": 3}], "targets": [{"frame": 3}]}
        reply.check(packet)
        packet["targets"] = [{"frame": 4}]
        with self.assertRaises(InvalidReply):
            reply.check(packet)
        invalid = reply.model_dump()
        invalid["choice"]["finish"]["action"]["shortOf"] = -1.0
        with self.assertRaises(ValueError):
            WalkChoice.model_validate(invalid)

    def test_a_stroke_needs_a_current_frame_and_a_bounded_personal_offset(self):
        def stroke(shift):
            action = {
                "shift": shift,
                "frame": 2,
                "uv": [0.43, 0.6],
                "hand": "left",
                "action": "slide",
            }
            return PhysicalChoice.model_validate(
                {
                    "choice": {
                        "finish": {
                            "notes": [],
                            "thought": None,
                            "action": action,
                            "sources": [],
                            "speech": None,
                            "reconsiderAfterSeconds": None,
                        }
                    }
                }
            )

        packet = {"availableSources": [], "images": [{"frame": 2}], "targets": [{"frame": 2}]}
        stroke([-0.3, 0.1]).check(packet)
        for delta in ([0.0, 0.0], [0.28, 0.28]):
            with self.assertRaises(InvalidReply):
                stroke(delta).check(packet)
        with self.assertRaises(InvalidReply):
            stroke([0.12, 0.1]).check(packet | {"targets": [{"frame": 3}]})
        with self.assertRaises(ValueError):
            stroke([0.1])
        with self.assertRaises(ValueError):
            WalkChoice.model_validate(stroke([0.12, 0.0]).model_dump())

    def test_directional_point_preserves_simple_gestures_and_requires_a_private_aim(self):
        hand = {"hand": "left", "action": "point"}
        aim = {"pointAt": [0.5, 0.5], "frame": 5}
        packet = {"availableSources": [], "images": [{"frame": 5}], "targets": [{"frame": 5}]}

        def check(action):
            GestureChoice.model_validate({"choice": finish(action)}).check(packet)

        check(hand)
        check(hand | aim)
        with self.assertRaises(ValueError):
            check(hand | aim | {"item": "crate"})
        with self.assertRaises(InvalidReply):
            check(hand | aim | {"pointAt": [2.1, 0.5]})
        packet["targets"] = []
        with self.assertRaises(InvalidReply):
            check(hand | aim)
        check(hand)

    def test_a_timed_offer_is_body_relative_and_acceptance_still_needs_an_eligible_image(self):
        packet = {"availableSources": [], "images": [{"frame": 1}], "targets": [{"frame": 1}]}

        def check(action):
            ExchangeChoice.model_validate({"choice": finish(action)}).check(packet)

        hand = {"hand": "right", "action": "offer"}
        pose = {"extend": [-0.1, 1.2, 0.5], "holdSeconds": 8}
        check(hand | pose)
        with self.assertRaises(ValueError):
            check(hand | pose | {"recipient": "a"})
        with self.assertRaises(ValueError):
            check(hand | pose | {"extend": [1, 2]})
        with self.assertRaises(ValueError):
            check(hand | pose | {"holdSeconds": 23})
        with self.assertRaises(ValueError):
            check(hand | pose | {"action": "accept"})
        aim = {"uv": [0.45, 0.5], "frame": 1}
        check(hand | aim)
        check(hand | aim | {"action": "accept"})
        packet["targets"] = []
        with self.assertRaises(InvalidReply):
            check(hand | aim | {"action": "accept"})
        check(hand | pose)

    def test_stop_and_reservations(self):
        store = DayStore(self.out)
        with closing(store.db):
            store.stopped = threading.Event()
            k = ("day", 1, "seat-0")
            first = store.reserve(k, "fixture", "a", 2, 2)
            store.finish(
                first,
                30,
                "invalid reply",
                None,
                {
                    "total_tokens": 82,
                    "input_tokens": 80,
                    "input_tokens_details": {"cached_tokens": 60},
                    "output_tokens": 2,
                },
                None,
                None,
            )
            store.stopped.set()
            with self.assertRaisesRegex(RuntimeError, "Stopped by spectator"):
                store.reserve(k, "fixture", "a", 2, 2)
            store.stopped.clear()
            store.reserve(k, "fixture", "a", 2, 2)
            with self.assertRaisesRegex(RuntimeError, "limit reached"):
                store.reserve(("day", 1, "seat-1"), "fixture", "b", 1, 2)
            usage = meter(store.receipts())
            for field, value in {
                "attempts": 2,
                "retries": 1,
                "images": 4,
                "unreported": 1,
                "tokens": 82,
                "cachedTokens": 60,
                "outputTokens": 2,
                "inputTokens": 80,
                "medianMs": 30,
                "p90Ms": 30,
            }.items():
                self.assertEqual(usage[field], value)

    def test_soft_token_target_includes_probes_and_overlapping_receipts(self):
        store = DayStore(self.out)
        with closing(store.db):
            store.target = 2240 + 2 * TURN_TOKENS
            check = store.reserve(("image-check", 0, "probe"), "mock", "a", 1, 8)
            self.assertEqual(budget_used(store.db), 270)
            store.finish(check, 30, "ok", None, {"total_tokens": 240}, {}, {})
            key = ("day", 1, "seat-0-call-0")
            a = store.reserve(key, "mock", "b", 1, 8)
            b = store.reserve(("day", 1, "seat-1-call-0"), "mock", "c", 1, 8)
            self.assertEqual(budget_used(store.db), 240 + 2 * TURN_TOKENS)
            store.finish(a, 300, "invalid reply", None, {"total_tokens": 2000}, None, None)
            self.assertEqual(budget_used(store.db), 2240 + TURN_TOKENS)
            again = store.reserve(key, "mock", "d", 1, 8)
            stats = breakdown(store.receipts(), store.target)
            self.assertEqual(
                (stats["tokens"], stats["reservedTokens"], stats["retries"]),
                (2240, 2 * TURN_TOKENS, 1),
            )
            with self.assertRaisesRegex(RuntimeError, "Token target reached"):
                store.reserve(("day", 1, "seat-2-call-0"), "mock", "e", 1, 8)
            self.assertFalse(store.db.in_transaction)
            store.finish(b, 310, "ok", None, {"total_tokens": 3000}, {}, {})
            store.finish(again, 390, "ok", None, {"total_tokens": 1400}, {}, {})
            self.assertEqual(budget_used(store.db), 6640)
            # A late lower bill must not reopen a closed session.
            with self.assertRaisesRegex(RuntimeError, "Token target reached"):
                store.reserve(("day", 1, "seat-2-call-0"), "mock", "f", 1, 8)
            self.assertEqual(len(store.receipts()), 4)
            self.assertEqual(breakdown(store.receipts(), store.target)["reservedTokens"], 0)

    def test_missing_reports_keep_holds_and_actual_usage_can_exceed_estimates(self):
        store = DayStore(self.out)
        with closing(store.db):
            store.target = 2 * TURN_TOKENS
            first = store.reserve(("day", 1, "a"), "mock", "a", 1, 4)
            store.finish(first, 300, "invalid reply", None, None, None, None)
            second = store.reserve(("day", 1, "a"), "mock", "b", 1, 4)
            store.finish(second, 310, "ok", None, {"total_tokens": 6123}, {}, {})
            self.assertEqual(budget_used(store.db), 6123 + TURN_TOKENS)
            stats = breakdown(store.receipts(), store.target)
            self.assertEqual(stats["tokens"], 6123)
            self.assertEqual(stats["reservedTokens"], TURN_TOKENS)
            with self.assertRaisesRegex(RuntimeError, "Token target reached"):
                store.reserve(("day", 2, "a"), "mock", "c", 1, 4)
        for target in (False, 10000.0, 9000, -1):
            self.args.target_tokens = target
            with self.assertRaisesRegex(ValueError, "Token target"):
                setup(self.args)

    async def test_early_stop(self):
        self.args.live = True
        stop = threading.Event()
        stop.set()
        with (
            patch(
                "host.day.smoke", new=AsyncMock(side_effect=RuntimeError("Stopped by spectator"))
            ),
            patch("host.day.worker") as worker,
        ):
            self.assertIsNone(await play(self.args, stopped=stop))
            worker.assert_not_called()
        self.assertFalse((self.out / "day.json").exists())


if __name__ == "__main__":
    unittest.main()
