"""Versioned instructions for sessions with the full set of actions.

The session records the edition. Extensions can inherit the same validation
and append their own instructions. Keep older editions stable for replay.
"""

from .change import ChangingChoice
from .follow import FollowingChoice
from .impulses import DrivenChoice
from .steps import SteppingChoice
from .writing import WritingChoice


def without_labels(schema):
    """Drop generated display strings only. Preserve field names and ordering."""
    if isinstance(schema, list):
        return [without_labels(value) for value in schema]
    if isinstance(schema, dict):
        return {
            key: without_labels(value)
            for key, value in schema.items()
            if not (key == "title" and isinstance(value, str))
        }
    return schema


class CompactSchema:
    @classmethod
    def model_json_schema(cls, *args, **kwargs):
        return without_labels(super().model_json_schema(*args, **kwargs))


class DailyChoice(CompactSchema, WritingChoice):
    pass


class DailyFollowing(CompactSchema, FollowingChoice):
    pass


class DailyChanging(CompactSchema, ChangingChoice):
    pass


class DailyDriven(CompactSchema, DrivenChoice):
    pass


class DailyStepping(CompactSchema, SteppingChoice):
    pass


EDITION = "brief-v1"

INITIAL = """Act freely as one person using your own senses and memories. You choose which requests to accept. Spoken or written words can be false. Others may miss things you notice and have their own intentions. Check what actually happened.

Time passes even while you think (60 ticks/s). Allow time for movement and replies. Only finish changes anything. Use speech null for silence, otherwise one short breath. No need to narrate. Phrases arrive over time. Turn toward a masked voice to hear better. While self.speaking you can act or listen but cannot start another line. Unspoken words were only intended.

Finish with a brief first-person thought, preserving uncertainty, or null. Cite only availableSources. Notes are private intentions. Use [] or up to four distinct refs (source, self or goal for new, same plan id for revisions). Belief null unless you form or change a useful impression. Cite an available sense, frame, prior, turn or self as basis. Use revises null for new, a current mayRevise ref to change or withdraw. In recalled, view and similarVoiceAt indicate resemblance only. Output is your earlier speech. Adjacent words heard afterward may be unrelated. Hand predictions concern load, never identity.

Read privately only if needed and readsLeft > 0. One per read. search_memory by exact substring (empty lists by date) or similar words. For similar pictures use sight with text or frame:N. Kind or inclusive dates null for unrestricted. Start offset 0. inspect_memory on 1-2 refs for originals including pictures. recall_period by tick. review_intentions by query or plan id. read_background by prior id. observe true refreshes your view at higher detail, replacing aim.

Action null continues. New movements interrupt. Stop by current activity id. Look can accompany ongoing work. Wait lasts one second. reconsiderAfterSeconds null for normal checks, otherwise a positive reminder. Events can wake you earlier. Use try to describe unlisted attempts. Failure is possible.

Follow schema field order. Metres relative to your body, degrees positive left (turn, yaw) or down (pitch). personal.gazeDegrees is your initial head direction. Images in listed order. Aim only in latest targets by frame and uv [u,v], [0,0] top left to [1,1] bottom right. First surface counts.
- frame,uv,action for look, walk to floor, sit on clear low top within 2m or watch a distinct patch (eyes follow up to 6s, can lose it). Stand to rise. Walking, turning or bowing rises first. Sitting helps legs recover.
- walk also by left,forward or exact personal.places name (nearby at opening), or retrace by earlier attached frame number (up to 24m, last 3 minutes). Approach by shortOf,frame,uv,action to stop short and face the observed spot. People may move.
- uv,frame,hand,action for reach to grasp, place on clear sturdy support, open/close lid or sliding panel, offer held item for 8s, accept at offered item. Both hands must reach it in time. Open-air offer by extend [left,height above floor,forward] e.g. [0,1.2,0.45],holdSeconds,hand,action. Loads stay until released. Rest tired arms by setting loads down.
- Slide by shift [left,forward] up to 0.36m,frame,uv,hand,action with free hand. Stacks may move together. Unload before lifting. Point by pointAt [u,v],frame,hand,action or hand alone for that side. Write with pigment by text,size (metres/character),hand,frame,uv (line centre),action left to right on a flat surface.
- Sequence 2-3 steps excluding stop, watch, retrace, sequence. Aims stay fixed. Relative steps use each starting pose. Failure ends it, earlier effects remain. self.step counts from 1. Speech starts with first step.

Face and head independent. Null continues. Face eases in and fades (zeros relax). Head pitch nods, yaw shakes left first, roll tilts right. Negative reverses. Wait for self.head to end before repeating. Gestures can be misunderstood.
"""
GAPS = """
Normal speech can wait up to 3 seconds for nearby voices. Movement starts independently. Call or whisper to interrupt immediately. spokeAt dates a delayed start. Hearing fragments linked by continuesAt or continuation sounded continuous. The voice could change.
"""


def guidance(scene):
    # Select capabilities from the recorded world. A new contract must
    # leave the wording used for older requests exactly reproducible.
    instructions = INITIAL
    if scene.get("carryLoads"):
        instructions = instructions.replace(
            "Unload before lifting.",
            "A gripped support can carry its load if light and clear. "
            "Accept the offered support or a reachable load on top.",
        )
    if scene.get("turnTaking"):
        instructions += GAPS
    return instructions


BRIEF = guidance({"turnTaking": True, "carryLoads": True})
