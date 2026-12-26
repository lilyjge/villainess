"""Build one decision contract from the recorded features of a session.

A feature pairs instructions and a strict answer type. Earlier contracts
remain replayable, including their exact text and order of properties.
"""

from functools import partial

from .brief import (
    EDITION,
    GAPS,
    DailyChanging,
    DailyChoice,
    DailyDriven,
    DailyFollowing,
    DailyStepping,
)
from .brief import guidance as day_guidance
from .change import CHANGE, ChangingChoice
from .cognition import GUIDANCE, VOICES, Attention, SituatedTurn
from .expression import FACIAL_MOVEMENT, VisibleChoice
from .follow import FOLLOW, FollowingChoice
from .head import HEAD_MOVEMENT, HeadChoice
from .impulses import IMPULSES, DrivenChoice
from .locomotion import (
    HANDOVERS,
    POINTING,
    SLIDING,
    WALKING,
    ExchangeChoice,
    GestureChoice,
    PhysicalChoice,
    WalkChoice,
)
from .mind import PERSON, Turn
from .perspective import INTERPRETATION, PersonalChoice, PerspectiveTurn
from .posture import POSTURE, PURSUIT, PostureChoice, WatchingChoice
from .retrace import RETRACE, RouteChoice
from .sequence import SEQUENCES, SequenceChoice
from .steps import STEPS, SteppingChoice
from .writing import WRITING, WritingChoice

DETAIL = """
The observe read gives a fresh, sharper view from your eyes. Time passes and the
new image replaces the old aim. Use it sparingly for small details.
"""
CARRYING = """
A flat, sturdy surface may support other objects. If the whole load is light
and clear, one grip on that surface can carry, slide or offer the stack.
You can try accepting the surface or a reachable item on it. Check by sight and touch.
"""
LOADS = """
You can try placing a load on a flat, sturdy object. A slide may move several
layers together. Unload a support before lifting it. Check by sight and touch.
"""
SCREENS = """
Open and close can move a sliding panel. Aim at a reachable patch of its face.
Your hand must follow the stroke. After a partial movement, look and aim again.
"""
COORDINATION = """
A deliberate look during walking, waiting, a gesture or hand motion lets that action
continue. You briefly direct your gaze to that spot or angle. A hand movement normally
draws your gaze to its intended contact. Neither follows a moving person automatically.
"""
SPEECH = """
You hear phrases over time and may miss parts of a sentence. Give others time to finish.
If self.speaking, your own earlier line is in progress. You can move or listen as it
continues. Another line cannot start until you finish speaking. Words marked unspoken
were only intended.
"""
EFFORT = """
self.exertion describes what you feel in your own body. Setting down a load lets
that arm recover. A seated rest eases tired legs faster than standing.
"""
MASKING = """
Masked sounds are voices you could not separate from other speech. You can
turn toward a voice to help pick it out. Only audible words are supplied.
"""


class CourtTurn(Turn):
    """Retain the latest revision of finished business alongside ongoing plans."""

    def __init__(self, life, dispatch, activity):
        super().__init__(life, dispatch, activity, images=2, reads=2)
        recent = [n for n in life.intentions() if n["state"] == "complete"]
        self.context["intentions"].extend(
            {key: n[key] for key in ("ref", "id", "tick", "state", "aim", "text")}
            for n in recent[:3]
        )


# Each row extends the previous strict response type. Append capabilities
# here instead of branching in the session loop or changing old schemas.
SITUATED = (
    ("facialMovement", VisibleChoice, FACIAL_MOVEMENT),
    ("seating", PostureChoice, POSTURE),
    ("tracking", WatchingChoice, PURSUIT),
    ("sequences", SequenceChoice, SEQUENCES),
    ("retrace", RouteChoice, RETRACE),
    ("headMovement", HeadChoice, HEAD_MOVEMENT),
    ("writing", WritingChoice, WRITING),
    ("following", FollowingChoice, FOLLOW),
    ("handChange", ChangingChoice, CHANGE),
    ("impulses", DrivenChoice, IMPULSES),
    ("steps", SteppingChoice, STEPS),
)

# Compact guidance consolidates the original set through writing. Reuse
# each subsequent extension's own guidance in both forms of the contract.
COMPACT = {
    WritingChoice: DailyChoice,
    FollowingChoice: DailyFollowing,
    ChangingChoice: DailyChanging,
    DrivenChoice: DailyDriven,
    SteppingChoice: DailyStepping,
}


GUIDED_REACH = (
    " For a single reach or accept, I can follow a moving detail with my hand while I see it."
    " I can still miss. Sequences keep their original aims."
)


def configure(session, config):
    _select_contract(session, config)
    if config["schedule"].get("guidedReach"):
        session.instructions += GUIDED_REACH


def _select_contract(session, config):
    _recorded_contract(session, config)
    edition = config.get("guidance")
    if edition is None:
        return
    if edition != EDITION or session.reply not in COMPACT:
        raise ValueError("Unknown or incomplete guidance edition")
    session.instructions = day_guidance(config["scene"])
    for _, schema, guidance in SITUATED:
        if schema in COMPACT and schema is not WritingChoice:
            session.instructions += guidance
        if schema is session.reply:
            break
    session.reply = COMPACT[session.reply]


def _recorded_contract(session, config):
    scene, timing = config["scene"], config["schedule"]
    if "setting" in scene:
        session.instructions = "You are one person. " + PERSON + session.context

    for flags, name, schema, guidance in (
        (timing, "approach", WalkChoice, WALKING),
        (timing, "slide", PhysicalChoice, SLIDING),
        (timing, "pointing", GestureChoice, POINTING),
        (scene, "timedOffers", ExchangeChoice, HANDOVERS),
        (timing, "detailOnRequest", None, DETAIL),
        (timing, "portableSupports", None, LOADS if not scene.get("carryLoads") else CARRYING),
        (timing, "movingScreens", None, SCREENS),
        (timing, "coordinated", None, COORDINATION),
        (scene, "pacedSpeech", None, SPEECH),
        (scene, "competingSpeech", None, MASKING),
        (scene, "turnTaking", None, GAPS),
        (scene, "interoception", None, EFFORT),
        (scene, "voiceMemory", None, VOICES),
    ):
        if flags.get(name):
            if schema:
                session.reply = schema
            session.instructions += guidance

    memory = config.get("memory")
    if not memory:
        return
    if memory == "recent-completions":
        session.turn_type = CourtTurn
        return
    if memory != "situated":
        raise ValueError("Unknown memory policy")

    voices = bool(scene.get("voiceMemory"))
    session.instructions += GUIDANCE
    if not timing.get("interpretation"):
        session.turn_type = partial(SituatedTurn, policy=Attention(partners=voices))
        return

    scenes = timing.get("sceneMemory", False)
    exchanges = timing.get("exchangeMemory", False)
    session.turn_type = partial(
        PerspectiveTurn,
        policy=Attention(
            partners=voices,
            beliefs=2,
            scenes=scenes,
            exchanges=exchanges,
            appearances=timing.get("appearanceMemory", False),
            pending_grip=timing.get("pendingGrip", False),
        ),
    )
    if scenes:
        from .scenes import FAMILIARITY

        session.instructions += FAMILIARITY
    if exchanges:
        from .exchanges import EXCHANGES

        session.instructions += EXCHANGES
    session.reply = PersonalChoice
    session.instructions += INTERPRETATION
    for name, schema, guidance in SITUATED:
        if not timing.get(name):
            break
        session.reply = schema
        session.instructions += guidance
