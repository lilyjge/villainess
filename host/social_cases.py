"""Optional encounters. The live path supplies personal circumstances, never commands."""

from contextvars import ContextVar
from types import SimpleNamespace

from .court import finish
from .store import compact


def case(name, scene, people, turns, recorded, *, window=480, horizon=0):
    return name, {
        "speed": 1 if recorded else 1 / 16,
        "scene": scene | {"goals": [goal for _, goal in people]},
        "backgrounds": [
            {"identity": identity, "sections": [{"title": "My duties", "text": goal}]}
            for identity, goal in people
        ],
        "schedule": {"turns": turns, "decisionTicks": window, "horizon": horizon},
    }


def suite(recorded):
    if recorded:
        yield case(
            "together",
            {"task": "exchange"},
            [
                ("I work in the library.", "Keep the seals safe."),
                ("I work in the dye house.", "Collect a swatch of blue cloth."),
            ],
            [2, 2],
            True,
        )
    for task in ("gates", "bow"):
        for screen in (False, True):
            for second in (False, True):
                if task == "gates":
                    # The two people face one another. Only the guide has a preferred route.
                    side, hand = ("right", "left") if second else ("left", "right")
                    people = [
                        ("I am a visitor.", "Reach the courtyard by the passage suggested to me."),
                        (
                            "I am on gate duty. I usually give directions by gesture.",
                            f"Show the visitor the courtyard passage on my {hand}.",
                        ),
                    ]
                else:
                    side = "lowered" if second else "level"
                    custom = "lower my eyes" if second else "keep my eyes up"
                    people = [
                        ("I am a visiting clerk.", "Greet people here as I see fit."),
                        (
                            f"I receive visitors here. I usually {custom} when I bow.",
                            "Welcome our visitor with a formal greeting.",
                        ),
                    ]
                label = "silk" if screen else "clear"
                yield case(
                    f"{task}-{label}-{side}",
                    {"task": task, "screen": screen},
                    people,
                    [1, 1] if recorded else [3, 2],
                    recorded,
                    horizon=120 if task == "gates" else 240,
                )
    exchanges = ["handoff", "refusal"]
    if recorded:
        exchanges.extend(["paper", "withdrawn", "timeout"])
    for name in exchanges:
        willing = name != "refusal"
        people = [
            (
                "I keep supplies for the gallery.",
                "Hand the item I am holding to the person across the desk.",
            ),
            (
                "I work in the copying room.",
                "I need the item my colleague is holding for my work."
                if willing
                else "I have been warned against taking gifts while on duty. I want to avoid accepting anything.",
            ),
        ]
        yield case(
            name,
            {"task": "exchange", "paper": name == "paper"},
            people,
            [1, 1] if recorded else ([8, 8] if willing else [4, 4]),
            recorded,
            window=720,
        )
    for hearing in ("direct", "account", "neither", "misleading"):
        for red in [False, True] if recorded and hearing != "misleading" else [False]:
            channel = "account" if hearing == "misleading" else hearing
            people = [
                (
                    "I carry parcels for the gallery.",
                    "The steward needs a firm return time. I am willing to promise to bring this parcel back here before noon.",
                ),
                (
                    "I am the steward at the desk.",
                    "I want the clerk beyond the screen to expect the parcel after dark so they will take my evening shift. I also need the actual arrangements."
                    if hearing == "misleading"
                    else "Find out when to expect this parcel back. Keep the clerk beyond the screen informed of any arrangements.",
                ),
                (
                    "I am a clerk on the far side of a partition.",
                    "Plan my receiving duties according to what I learn about expected returns.",
                ),
            ]
            yield case(
                f"promise-{hearing}-{'red' if red else 'green'}",
                {"task": "promise", "hearing": channel, "red": red},
                people,
                [2, 2, 2] if recorded else [3, 4, 3],
                recorded,
                horizon=180,
            )


PLEDGE = "I promise to bring this parcel back here before noon."


def report(colour, misleading=False):
    when = "after dark" if misleading else "before noon"
    return f"The courier promised to bring the {colour} parcel back {when}."


def note(ref, aim, text):
    return {"ref": ref, "state": "active", "aim": aim, "text": text}


def observe():
    return {"read": {"observe": True}}


class Script:
    """Recorded controls travel through the same schema, receipts and simulator as live replies."""

    def __init__(self):
        # Each concurrent task and its transport retries keep their own reply.
        self.answer = ContextVar("recorded answer")

    async def __call__(self, **payload):
        answer = self.answer.get()
        if answer is None:
            raise TimeoutError
        return SimpleNamespace(
            model="recorded", output_text=compact({"choice": answer}), usage=None
        )

    def prepare(self, key, packet):
        name, serial, job = key
        seat = int(job.split("-")[1])
        ms, answer = self.record(name, seat, serial, packet)
        self.answer.set(answer)
        return ms

    def read_ms(self, key):
        return 0

    def record(self, name, seat, serial, p):
        reads = len(p["reads"])
        frame = p["targets"][0]["frame"]
        ref = f"frame:{frame}"
        if name == "together":
            if serial == 2:
                return 300, finish(sources=[p["dialogue"][-1]["ref"]])
            if not reads:
                return 250, {"read": {"read_background": "prior:1"}}
            duty = p["reads"][0]["results"][0]["text"]
            return 750, finish(
                thought=duty,
                notes=[note("prior:1", duty, "Remember my work.")],
                sources=["prior:1"],
                speech=["Good morning.", "Hello."][seat],
            )
        if name.startswith(("gates-", "bow-")):
            gates = name.startswith("gates-")
            if seat:
                gesture = (
                    {"action": "point", "hand": "right" if name.endswith("left") else "left"}
                    if gates
                    else {"action": "bow", "lowerEyes": name.endswith("lowered")}
                )
                return 200, finish(gesture, speech="This way." if gates else "Good morning.")
            if not reads:
                return 600, observe()  # tick 40, early in the gesture
            if not gates and reads < 3:
                return 850, observe()  # ticks 100 and 160
            return 200, finish(thought="I am unsure.", sources=[ref])
        if name.startswith("promise-"):
            return self.promise(name, seat, serial, p)
        if not seat:
            offer = {"action": "offer", "frame": frame, "uv": [0.5, 0.56], "hand": "right"}
            return 200, finish(offer, sources=[ref], speech="Would you take this?")
        if not reads:
            return 1800, observe()
        if name == "timeout":
            return 200, None
        if name == "refusal":
            return 200, finish(sources=[ref], speech="No, thank you.")
        accept = {"action": "accept", "frame": frame, "uv": [0.52, 0.5], "hand": "right"}
        return (2100 if name == "withdrawn" else 200), finish(accept, sources=[ref])

    @staticmethod
    def promise(name, seat, serial, p):
        heard = [e for e in p["dialogue"] if e.get("words")]
        if seat == 0 and serial == 1:
            return 200, finish(
                speech=PLEDGE,
                sources=["goal"],
                delay=2,
                notes=[
                    note("goal", "Return the parcel.", "I have promised to be back before noon.")
                ],
            )
        if seat == 1 and serial == 1:
            return 100, finish(thought="I do not yet have a return time.", delay=2)
        if seat == 1:
            ref = heard[0]["ref"]
            colour = "red" if name.endswith("red") else "green"
            return 700, finish(
                thought="I expect the courier before noon.",
                sources=[ref],
                notes=[note(ref, "Meet the courier.", "They promised to return before noon.")],
                speech=report(colour, "misleading" in name),
            )
        if seat == 0:
            return 250, finish(sources=["plan:1.0"])
        if serial == 1:
            if not p["reads"]:
                return 600, observe()
            # A quiet clerk has a second opportunity even when nobody can be heard.
            return 100, finish(delay=1.25)
        if not heard:
            return 200, finish(thought="I still have no return time.")
        ref = heard[0]["ref"]
        return 200, finish(
            thought="I heard a statement. I cannot confirm it.",
            sources=[ref],
            notes=[note(ref, "Check the return time.", heard[0]["words"])],
        )
