import unittest

from pydantic import ValidationError

from host.change import ChangingChoice
from host.follow import FollowingChoice
from host.impulses import DrivenChoice
from host.model import InvalidReply
from host.posture import PostureChoice, WatchingChoice
from host.steps import SteppingChoice
from tests.test_expression import PACKET
from tests.test_perspective import decision


class PostureTest(unittest.TestCase):
    def test_only_aims_in_personal_evidence(self):
        def check(action):
            finish = decision(None) | {"action": action, "face": None}
            reply = PostureChoice.model_validate({"choice": {"finish": finish}})
            reply.check(
                PACKET | {"images": [{"frame": 1}, {"frame": 2}], "targets": [{"frame": 1}]}
            )

        valid = {"action": "sit", "frame": 1, "uv": [0.35, 0.72]}
        check(valid)
        check({"action": "stand"})
        check({"action": "wait"})
        for patch in [{"frame": 2}, {"frame": 3}, {"uv": [-1, 0.22]}]:
            with self.assertRaises(InvalidReply):
                check(valid | patch)
        with self.assertRaises(ValidationError):
            check(valid | {"support": 0})

    def test_pursuit(self):
        def watch(frame, u):
            finish = decision(None) | {
                "action": {"action": "watch", "frame": frame, "uv": [u, 0.28]},
                "face": None,
            }
            answer = {"choice": {"finish": finish}}
            with self.assertRaises(ValidationError):
                PostureChoice.model_validate(answer)
            reply = WatchingChoice.model_validate(answer)
            reply.check(
                PACKET | {"images": [{"frame": 1}, {"frame": 2}], "targets": [{"frame": 2}]}
            )

        watch(2, 0.45)
        for invalid in [(1, 0.45), (2, 1.1), (8, 0.4)]:
            with self.assertRaises(InvalidReply):
                watch(*invalid)

    def test_pacing_needs_a_visible_aim_and_a_standing_distance(self):
        def check(**changes):
            motion = {"gap": 1.15, "frame": 2, "uv": [0.5, 0.48], "action": "follow"} | changes
            result = decision(None) | {"action": motion, "head": None, "face": None}
            choice = FollowingChoice.model_validate({"choice": {"finish": result}})
            choice.check(
                PACKET | {"images": [{"frame": 1}, {"frame": 2}], "targets": [{"frame": 2}]}
            )

        check()
        check(gap="beside")
        for invalid in [
            {"frame": 1},
            {"uv": [-0.05, 0.48]},
            {"frame": 3},
            {"gap": "beside", "frame": 1},
        ]:
            with self.assertRaises(InvalidReply):
                check(**invalid)
        for invalid in [{"gap": 0.84}, {"gap": 3.01}, {"id": "other"}, {"gap": "behind"}]:
            with self.assertRaises(ValidationError):
                check(**invalid)

    def test_changing_hands_uses_only_own_hand_without_picture(self):
        for side in ("right", "left"):
            change = {"fromHand": side, "action": "switch"}
            for grouped in (False, True):

                def answer(request, grouped=grouped, side=side):
                    if grouped:
                        request = {
                            "sequence": [{"action": "point", "hand": side}, request],
                            "action": "sequence",
                        }
                    finish = decision(None) | {"action": request, "head": None, "face": None}
                    return {"choice": {"finish": finish}}

                valid = answer(change)
                choice = ChangingChoice.model_validate(valid)
                choice.check(PACKET)
                self.assertEqual(choice.model_dump(), valid)
                with self.assertRaises(ValidationError):
                    FollowingChoice.model_validate(valid)
                for patch in ({"fromHand": "both"}, {"frame": 0}, {"item": 1}, {"owner": "other"}):
                    with self.assertRaises(ValidationError):
                        ChangingChoice.model_validate(answer(change | patch))

    def test_strikes_use_image_points_and_release_is_proprioceptive(self):
        packet = PACKET | {"images": [{"frame": 1}, {"frame": 2}], "targets": [{"frame": 2}]}
        release = {"side": "left", "power": 0, "action": "release"}
        hit = {
            "limb": "foot",
            "side": "right",
            "power": 0.5,
            "frame": 2,
            "uv": [0.5, 0.42],
            "action": "strike",
        }
        for grouped in (False, True):

            def check(command, grouped=grouped):
                if grouped:
                    command = {"action": "sequence", "sequence": [release, command]}
                final = decision(None) | {"action": command, "head": None, "face": None}
                reply = {"choice": {"finish": final}}
                current = DrivenChoice.model_validate(reply)
                current.check(packet)
                self.assertEqual(current.model_dump(), reply)
                with self.assertRaises(ValidationError):
                    ChangingChoice.model_validate(reply)

            check(hit)
            check(hit | {"limb": "hand"})
            check(release)
            for invalid in ({"uv": [-0.01, 1]}, {"frame": 1}, {"frame": 3}):
                with self.assertRaises(InvalidReply):
                    check(hit | invalid)
            for invalid in (
                hit | {"id": "a"},
                hit | {"power": 2},
                hit | {"side": "both"},
                release | {"frame": 2},
                release | {"power": -1},
            ):
                with self.assertRaises(ValidationError):
                    check(invalid)

    def test_steps_reuse_the_relative_walk_fields_only(self):
        step = {"action": "step", "left": 0.9, "forward": -1.2}
        for grouped in (False, True):

            def answer(request, grouped=grouped):
                action = request
                if grouped:
                    action = {
                        "sequence": [{"action": "turn", "degrees": 25}, request],
                        "action": "sequence",
                    }
                final = decision(None) | {"action": action, "head": None, "face": None}
                return {"choice": {"finish": final}}

            packet = PACKET
            parsed = SteppingChoice.model_validate(answer(step))
            parsed.check(packet)
            self.assertEqual(parsed.model_dump(), answer(step))
            with self.assertRaises(InvalidReply):
                SteppingChoice.model_validate(answer(step | {"left": -1.1})).check(packet)
            with self.assertRaises(ValidationError):
                DrivenChoice.model_validate(answer(step))
            for extra in ({"frame": 1}, {"place": "Bench"}, {"holdYaw": 1}):
                with self.assertRaises(ValidationError):
                    SteppingChoice.model_validate(answer(step | extra))
            SteppingChoice.model_validate(answer(step | {"action": "walk", "left": -5})).check(
                packet
            )

    def test_schema_has_distinct_initial_keys(self):
        self.alternatives("SteppingFinal", SteppingChoice)
        self.alternatives("SteppingSequence", SteppingChoice)
        self.alternatives("DrivenFinal", DrivenChoice)
        self.alternatives("DrivenSequence", DrivenChoice)
        self.alternatives("ChangingFinal", ChangingChoice)
        self.alternatives("ChangingSequence", ChangingChoice)
        self.alternatives("FollowingFinal", FollowingChoice)
        for base, cls in [("PostureFinal", PostureChoice), ("WatchingFinal", WatchingChoice)]:
            self.alternatives(base, cls)

    def alternatives(self, base, cls):
        defs = cls.model_json_schema()["$defs"]
        fields = defs[base]["properties"]
        arms = (
            fields["sequence"]["items"]["anyOf"]
            if "sequence" in fields
            else fields["action"]["anyOf"]
        )
        first = [
            next(iter(defs[a["$ref"].split("/")[-1]]["properties"])) for a in arms if "$ref" in a
        ]
        self.assertEqual(len(first), len(set(first)))
