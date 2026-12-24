"""Local recorded commands and visibility checks for the continuous study."""

from .attention import INSTRUCTIONS, Mind, Response, pulse, ticks
from .model import fingerprint, request
from .stream import Case, cases, play


def recorded(packet, action):
    if "uv" in action:
        action = action | {"frame": packet["images"][-1]["frame"]}
    response = Response(
        observation="Recorded observation.",
        indication="none",
        intention="Rehearse.",
        evidence=["self"],
        action=action,
        speech=None,
        changes=[],
        guess=None,
        focus="ordinary",
        reconsider=4,
    )
    response.check(packet)
    return response.model_dump(mode="json")


def controls(send, model):
    """Check complete provider payloads after the cue has left the rolling history."""
    for screen in (False, True):
        pair = []
        for side in ("left", "right"):
            case = Case(
                "comparison",
                {"task": "watch", "activity": "conversation", "side": side, "screen": screen},
                2,
            )
            dispatch = case.start(send)
            actor = Mind()
            first = actor.input(dispatch["packet"])
            answer = recorded(first, {"action": "continue"})
            pulse(send, dispatch, 360)
            result = send("respond", serial=dispatch["serial"], answer=answer, last=False)
            actor.remember(first, answer)
            dispatch = result["dispatch"]
            second = actor.input(dispatch["packet"])
            if second["tick"] != 370 or [
                s["words"] for s in second["sensations"] if s.get("words")
            ] != ["This way."]:
                raise ValueError("Missing delayed speech")
            pair.append([request(model, p, INSTRUCTIONS, Response) for p in (first, second)])
            send("respond", serial=dispatch["serial"], answer=answer, last=True)
            send("finish")
        if not screen:
            a, b = [p[1]["input"][0]["content"][1].pop("image_url") for p in pair]
            if a == b:
                raise ValueError("Expected the earlier gesture to differ")
        if fingerprint(pair[0]) != fingerprint(pair[1]):
            raise ValueError("Gesture leaked outside the earlier visible view")


def command(case, packet):
    """Open-loop test actions only. None of this script is available to a live actor."""
    scene = case.scene
    task = scene["task"]
    body = packet["self"]
    if not packet["previous"]:
        if task == "gates":
            return {"action": "walk", "left": 1.37, "forward": 5.0}
        if task == "listen":
            return {"action": "turn", "degrees": 180.0}
        if task == "inspect":
            return {"action": "look", "uv": [0.555, 0.506]}
        if task != "watch":
            uv = {
                "paper": ([0.595, 0.508], [0.402, 0.569]),
                "move": ([0.398, 0.507], [0.625, 0.453]),
                "late": ([0.5, 0.5], [0.5, 0.5]),
                "delivery": ([0.337, 0.54], [0.337, 0.54]),
            }[task][int(scene.get("alternate", False))]
            return {"action": "reach", "hand": "right", "uv": uv}
    if body["activity"] == "idle":
        if body["paused"]:
            return {"action": "resume"}
        if body["hands"]["right"] != "empty" and task in ("move", "delivery"):
            uv = (
                [0.66, 0.62]
                if task == "delivery"
                else ([0.399, 0.567] if scene["alternate"] else [0.611, 0.5])
            )
            return {"action": "place", "hand": "right", "uv": uv}
    return {"action": "continue"}


class Rehearsal:
    def __init__(self, send, model):
        self.send = send
        self.model = model
        self.openings = {}
        self.pairs = {}
        self.series = []

    async def choose(self, key, dispatch, packet, speed):
        if not self.packets:
            self.openings[self.case.name] = fingerprint(packet)
            if self.case.scene["task"] == "gates":
                scene = self.case.scene
                wire = request(self.model, packet, INSTRUCTIONS, Response)
                if not scene["screen"]:
                    pixels = wire["input"][0]["content"][2].pop("image_url")
                    if scene["side"] == "left":
                        self.left = pixels
                    elif pixels == self.left:
                        raise ValueError("Missing visible direction")
                group = (scene["motion"], scene["screen"])
                if self.pairs.setdefault(group, fingerprint(wire)) != fingerprint(wire):
                    raise ValueError("Gate direction leaked outside the middle view")
        self.packets.append(packet)
        answer = recorded(packet, command(self.case, packet))
        ms = 5000
        pulse(self.send, dispatch, ticks(ms, speed))
        return answer, ms

    def record(self, name, summary, result):
        tape = result["archive"]
        actor = tape["moments"][0]["state"]["people"][0]["id"]
        own = [e for e in tape["effects"] if e["actor"] == actor and e["kind"] == "transfer"]
        scene = self.case.scene
        task = scene["task"]
        outcomes = [s["outcome"] for s in summary["steps"]]
        if task == "late" and (own or not any(s["during"]["failure"] == "miss" for s in outcomes)):
            raise ValueError("Expected a miss after the other person moved the target")
        if task in ("paper", "move") and len(own) != (1 if task == "paper" else 2):
            raise ValueError("Recorded contact failed in " + name)
        if task == "delivery":
            if len(own) != (1 if scene["destination"] == "blocked" else 2):
                raise ValueError("Unexpected count of transfers in " + name)
            if scene["interrupt"] != "none":
                if not any(s["during"]["paused"] and s["stale"] for s in outcomes):
                    raise ValueError("Expected an interruption while deciding")
                if not any(
                    p["self"]["paused"] and any(s.get("words") for s in p["sensations"])
                    for p in self.packets
                ):
                    raise ValueError("Missing intervening speech")
        self.series.append(
            {
                "name": name,
                "sensor": summary["sensor"],
                "transfers": len(own),
                "renderMs": result["renderMs"],
                "end": outcomes[-1]["end"],
                "signals": [
                    e
                    for e in tape["effects"]
                    if task == "watch"
                    and e["actor"] != actor
                    and (
                        e["kind"] == "voice"
                        or (e["kind"] == "start" and e["command"]["action"] == "point")
                    )
                ],
                "dispatches": [
                    {
                        "tick": p["tick"],
                        "resolved": s["resolved"],
                        "stale": s["stale"],
                        "views": [i["tick"] for i in p["images"]],
                        "triggers": p["triggers"],
                        "words": [c["tick"] for c in p["sensations"] if c.get("words")],
                    }
                    for p, s in zip(self.packets, outcomes, strict=True)
                ],
            }
        )

    async def take(self, case):
        self.case, self.packets = case, []
        await play(case, self.send, self)
        return self.series[-1]

    async def run(self):
        controls(self.send, self.model)
        for case in cases():
            await self.take(case)
            if len(self.series) % 10 == 0:
                print(f"Rehearsed {len(self.series)} trials offline.", flush=True)
        print(f"Checked all {len(self.series)} continuous trials and private controls.", flush=True)
        return self.openings
