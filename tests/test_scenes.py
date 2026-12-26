import base64
import io
import unittest

from PIL import Image, ImageDraw

from host.cognition import Attention, SituatedTurn
from host.life import Life
from host.scenes import Views
from tests.test_cognition import voice
from tests.test_life import BACKGROUND, dispatch


def sight(tick, scene, offset=0, size=1):
    # Three unrelated, synthetic fields. Only the pixels reach the observer.
    im = Image.new("RGB", (120, 75), ["#5e3725", "#f9e2cc", "#edece0"][scene])
    if scene < 2:
        d = ImageDraw.Draw(im)
        for x in [1, 23, 61, 88, 118]:
            d.rectangle((x + offset, 0, x + offset + 6, 70), fill=["#fad893", "#424876"][scene])
        d.rectangle((15 + offset, 28, 100 + offset, 61), fill=["#d79971", "#477371"][scene])
    b = io.BytesIO()
    im.resize((120 * size, 75 * size), Image.Resampling.NEAREST).save(b, format="PNG")
    return {
        "tick": tick,
        "frame": tick // 60 + 1,
        "png": "data:image/png;base64," + base64.b64encode(b.getvalue()).decode(),
        "width": 120 * size,
        "height": 75 * size,
        "sense": "sight",
    }


class FamiliarScene(unittest.TestCase):
    def history(self, *, old=0, gap=6, words=True, offset=0):
        life = Life(":memory:", "visitor", 1, BACKGROUND)
        self.addCleanup(life.db.close)
        life.sample([sight(i * 60, old if i <= 3 else 1) for i in range(4 + gap)])
        if words:
            life.sample([voice(128, "Blue thread."), voice(361, "Red pencil.")])
        life.sample(
            [sight(t * 60, 0 if old < 2 else 2, offset=offset, size=2) for t in range(4 + gap, 25)]
        )
        return life

    def recall(self, life, now, slots=4):
        image = life.image(f"frame:{now // 60 + 1}")
        data = dispatch(now, image["frame"], 2)
        data["packet"]["images"] = [image]
        return SituatedTurn(life, data, None, policy=Attention(slots=slots, scenes=True))

    def test_cue_costs_a_slot_and_cannot_supply_a_new_target(self):
        a = self.history(gap=12, offset=5)
        turn = self.recall(a, 960)
        p = turn.packet()
        cue, phrase = p["recalled"]
        self.assertEqual(cue, {"tick": 180, "kind": "sight", "ref": "frame:4", "reason": "view"})
        self.assertEqual((phrase["reason"], phrase["words"]), ("view", "Blue thread."))
        self.assertNotIn("Red pencil.", str(p["recalled"]))
        self.assertEqual(len(p["images"]), 1)
        self.assertIn("frame:4", p["availableSources"])
        turn.read({"inspect_memory": ["frame:4"]}, 960)
        viewed = turn.packet()
        self.assertEqual({i["frame"] for i in viewed["images"]}, {4, 17})
        self.assertEqual([t["frame"] for t in viewed["targets"]], [17])
        self.assertEqual(self.recall(a, 960, 1).packet()["recalled"], [cue])
        self.assertFalse(self.recall(a, 1440).packet()["recalled"])
        self.assertEqual(self.recall(a, 960).packet(), p)

    def test_other_eyes_future_views_blank_fields_and_a_glance_do_not_create_a_visit(self):
        a = self.history(gap=12, words=False)
        self.assertEqual(len(self.recall(a, 960).packet()["recalled"]), 1)
        self.assertFalse(self.recall(a, 840).packet()["recalled"])
        for other in [
            self.history(old=1, gap=12),
            self.history(gap=2),
            self.history(old=2, gap=12),
        ]:
            self.assertIsNone(Views().recall(other, 960))
        a.db.execute("DELETE FROM history WHERE tick BETWEEN 200 AND 851")
        self.assertFalse(self.recall(a, 960).packet()["recalled"])

    def test_visual_aliases_can_remind_but_never_identify(self):
        a = self.history(gap=12, words=False)
        # A second identical room would be indistinguishable. The record
        # must not supply a name, coordinates, object identity or occupancy.
        status = Views().recall(a, 960)
        self.assertEqual(set(status), {"kind", "tick", "ref"})
        self.assertLess(status["tick"], 960)

    def test_appearance_requires_own_dated_frame_and_disambiguates_no_speakers(self):
        a = self.history(gap=12, words=False)
        a.sample([voice(122, "Dark thread."), voice(195, "Red pencil.")])
        data = dispatch(960, 17, 2)
        data["packet"]["images"] = [a.image("frame:17")]
        data["appearanceCues"] = [{"tick": 180, "frame": 4}]
        self.assertFalse(SituatedTurn(a, data, None).packet()["recalled"])

        def turn():
            return SituatedTurn(a, data, None, policy=Attention(appearances=True)).packet()

        p = turn()
        self.assertNotIn("appearanceCues", str(p))
        (cue,) = p["recalled"]
        self.assertEqual((cue["tick"], cue["ref"]), (180, "frame:4"))
        self.assertIn("similar colours", cue["cue"])
        for missing in [
            {"tick": 180, "frame": 2},
            {"tick": 1200, "frame": 21},
            {"tick": 181, "frame": 4},
            {"tick": 180, "frame": 1040},
            {"tick": 240, "frame": 5},
            {"tick": 0, "frame": "1"},
        ]:
            data["appearanceCues"] = [missing]
            self.assertFalse(turn()["recalled"])
        a.db.execute("DELETE FROM history WHERE ref='frame:4'")
        data["appearanceCues"] = [{"tick": 180, "frame": 4}]
        self.assertFalse(turn()["recalled"])
