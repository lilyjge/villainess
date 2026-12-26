"""A bounded, source-aware working set for one embodied observer.

Only private records dated at or before the opening are eligible. No world,
scene registry, other observer, evaluator, global clock or model is queried.
See docs/cognition.md for the behavioural hypotheses and their limits.
"""

import math
from dataclasses import dataclass

from .exchanges import exchange, features, passage, phrases, related
from .mind import Turn


@dataclass(frozen=True)
class Attention:
    # Engineering parameters in simulation ticks. The original records
    # remain available even when their summaries lose the competition.
    slots: int = 4
    horizon: int = 60 * 300
    conversation: int = 60 * 12
    half_life: int = 60 * 28
    candidates: int = 128
    testimony: int = 2
    beliefs: int = 0
    images: int = 2
    reads: int = 2
    partners: bool = True
    scenes: bool = False
    appearances: bool = False
    exchanges: bool = False
    pending_grip: bool = False

    def __post_init__(self):
        if (
            not 1 <= self.slots <= 12
            or min(self.conversation, self.half_life, self.candidates) < 1
            or self.horizon < self.conversation
            or self.testimony < 0
            or self.beliefs < 0
        ):
            raise ValueError("Invalid focus limits")


LOAD_MOVEMENTS = ("reach", "accept", "place", "switch", "release")


def prediction_source(life, recent):
    """Keep a pending comparison through a decision to continue moving.

    The subsequent opening can resolve the comparison only if the character
    still felt the ongoing movement when they last chose to wait. A stop,
    another primary movement or a settled hand retires that comparison.
    """
    if not recent or recent[-1].get("action"):
        return recent[-1:]
    request = next((r for r in reversed(recent[:-1]) if r.get("action")), None)
    if not request:
        return []
    movement = request["action"]
    verb = movement["action"]
    if verb not in (*LOAD_MOVEMENTS, "sequence"):
        return []
    previous = life.recent(recent[-1]["opened"], "body", 1, request["tick"] + 1)
    if not previous:
        return []
    body = previous[0]
    if verb == "sequence":
        if body.get("step", {}).get("total") != len(movement["sequence"]):
            return []
    elif body.get("activity") != verb:
        return []
    return [request]


def hand_expectation(recent, body):
    """Distinguish a motor request from a sensed change. Never infer ownership."""
    if not recent or not body.get("hands"):
        return None
    prev = recent[-1]
    action = prev.get("action") or {}
    if action.get("action") == "sequence":
        status = body.get("step")
        steps = action["sequence"]
        # Within an unfolding action never predict the consequences of a
        # later part. At rest compare only with the intended final load.
        if status:
            steps = steps[: status["index"] - int(status.get("pending", False))]
        action = next((m for m in reversed(steps) if m["action"] in LOAD_MOVEMENTS), {})
    verb = action.get("action")
    hand = action.get({"switch": "fromHand", "release": "side"}.get(verb, "hand"))
    if hand not in body["hands"] or verb not in LOAD_MOVEMENTS:
        return None

    def compare(side, expected):
        felt = "empty" if body["hands"][side] == "empty" else "loaded"
        return {"hand": side, "expected": expected, "felt": felt}

    first = compare(hand, "empty" if verb in ("place", "switch", "release") else "loaded")
    match = first["expected"] == first["felt"]
    report = {"request": prev["ref"], **first}
    if verb == "switch":
        other = "left" if hand == "right" else "right"
        if other not in body["hands"]:
            return None
        second = compare(other, "loaded")
        report["receiving"] = second
        match = match and second["expected"] == second["felt"]
    report["comparison"] = (
        "pending" if body.get("activity") == verb else "consistent" if match else "unexpected"
    )
    return report


def source(life, ref, now):
    """A pointer to local evidence, never a guessed speaker or hidden referent."""
    if ref in ("goal", "self"):
        return {"kind": ref}
    item = life.inspect(ref)
    if not item or (item["tick"] or 0) > now:
        return None
    return {key: item[key] for key in ("kind", "tick", "ref", "speaker") if key in item}


def returning_voice(voices, utterances, notes, policy, after):
    """At most one interrupted intention with an actual local spoken origin.

    A familiar voice can cue a previous conversation after a break. For an
    unfamiliar voice, only the *specific* earlier sound that seemed similar
    can cue a note. Do not transitively link voices or infer who heard me.
    """
    if not policy.partners:
        return None
    for cue in reversed(utterances):
        tick = cue["tick"]
        if tick <= after:
            continue
        speaker = cue.get("speaker")
        if speaker:
            prior = [v for v in voices if v["tick"] < tick and v.get("speaker") == speaker]
            if not prior or tick - prior[-1]["tick"] <= policy.conversation:
                continue
        elif (at := cue.get("similarVoiceAt")) is not None:
            prior = [v for v in voices if v["tick"] == at]
            if (
                len(prior) != 1
                or prior[0].get("speaker")
                or tick - at <= policy.conversation
                or any(v["strength"] != "loud" for v in (prior[0], cue))
            ):
                continue
        else:
            continue
        refs = {v["ref"] for v in prior}
        pending = (
            note
            for note in notes
            if note["source"]["ref"] in refs
            and note["state"] in ("active", "standing", "paused")
            and note["tick"] < tick
        )
        chosen = max(pending, key=lambda n: n["tick"], default=None)
        if chosen:
            return chosen["ref"]
    return None


def recollect(life, now, personal, utterances, policy, after=-1, *, appearances=()):
    # Work with the latest revision of each note. Closed and declined
    # intentions may be remembered but cannot become pending work again.
    plans = life.recent(now, "note", policy.candidates)
    by_id = {n["id"]: n for n in plans}
    voices = life.spoken(now, policy.candidates, now - policy.horizon)
    reminder = returning_voice(voices, utterances, by_id.values(), policy, after)
    truncated = len(voices) >= policy.candidates
    if any("continuesAt" in v for v in voices):
        previous = life.recent(now, "output", policy.candidates, now - policy.horizon)
        breaks = [e.get("spokeAt", e["tick"]) for e in previous if e.get("speech")]
        voices = phrases(voices, now - policy.conversation, breaks)
    picture = None
    if policy.appearances and appearances:
        from .scenes import resemblance

        picture = resemblance(life, now, appearances, voices, policy)
    if policy.scenes and not picture:
        from .scenes import Views

        picture = life.indexes.setdefault(Views, Views()).recall(life, now)
    # The remembered view competes for the same slots as other cues.
    # Only an intelligible phrase from the listener's own surroundings
    # can accompany it. Do not infer who spoke or who else heard.
    nearby = [
        v
        for v in voices
        if picture
        and v.get("words")
        and now - v["tick"] > policy.conversation
        and abs(v["tick"] - picture["tick"]) <= 2 * 60
    ]
    phrase = min(nearby, key=lambda v: abs(v["tick"] - picture["tick"]), default=None)
    if picture and picture.get("cue") and len(nearby) > 1:
        phrase = None
    goals = features(personal.get("goal", ""))
    signals = [features(passage(line)) for line in phrases(utterances, now + 1)]
    cues = set().union(*signals)
    for place in personal.get("nearby", []):
        cues.update(features(place))
    candidates = []
    for n in by_id.values():
        candidates.append((n, features(n["aim"] + " " + n["text"])))
    for v in voices:
        if v.get("words") and now - v["tick"] > policy.conversation:
            candidates.append((v, features(passage(v))))
    if policy.beliefs:
        # Revisions are chronological. A withdrawn or corrected entry
        # suppresses its predecessor, even when the new text is unrelated.
        history = life.recent(now, "belief", policy.candidates)
        superseded = {b["revises"] for b in history}
        for b in history:
            if b["ref"] not in superseded and b["confidence"] != "withdrawn":
                candidates.append((b, features(b["claim"])))
    # Ubiquitous words have little diagnostic value. Only this person's
    # experience determines cue weights. No shared vocabulary statistics.
    frequency = {}
    for _, terms in candidates:
        for key in terms:
            frequency[key] = frequency.get(key, 0) + 1
    ranked = []
    pair = (
        exchange(life, now, policy, voices, signals, goals, truncated) if policy.exchanges else None
    )
    if pair:
        mine, adjacent = pair
        weight = 4.4 if mine["reason"] == "topic" else 3.3
        ranked.append((weight, mine["tick"], mine["ref"], mine, 0))
        if adjacent is not None:
            ranked.append((weight - 0.05, adjacent["tick"], adjacent["ref"], adjacent, 0))
    if picture:
        ranked.append((5.1, picture["tick"], picture["ref"], picture, 0))
    for entry, terms in candidates:
        age = now - entry["tick"]
        retention = 2 ** (-age / policy.half_life)
        overlap = math.fsum(1 / math.sqrt(frequency[k]) for k in sorted(cues & terms))
        relevance = math.fsum(1 / math.sqrt(frequency[k]) for k in sorted(goals & terms))
        state = entry.get("state")
        if (
            entry["kind"] == "hearing"
            and entry is not phrase
            and not any(related(terms, q, frequency) for q in signals)
        ):
            continue
        maintained = state in ("active", "standing", "paused")
        # An impression can persist briefly. Later it needs a fresh cue.
        impression = entry["kind"] == "belief"
        if impression and not (
            any(related(terms, q, frequency) for q in signals) or related(terms, cues, frequency)
        ):
            if age > policy.conversation:
                continue
            overlap = 0
        # Testimony needs a present cue, or it stays in the archive.
        if (
            not impression
            and entry is not phrase
            and not maintained
            and not overlap
            and (state != "complete" or age > policy.conversation)
        ):
            continue
        score = {"active": 4, "standing": 2.5, "paused": 2}.get(state, 0)
        if entry["ref"] == reminder:
            score += 3.5
        score += 1.8 * retention + min(1, relevance) + min(5, 3.5 * overlap)
        if entry is phrase:
            # A reminder by proximity alone cannot displace its own visual cue.
            score = max(
                score if any(related(terms, q, frequency) for q in signals) else 0,
                min(4.9, score + 2.9),
            )
        if state in ("declined", "abandoned", "complete"):
            score -= 1.2
        ranked.append((score, entry["tick"], entry["ref"], entry, overlap))
    selected = []
    used = set()
    beliefs = 0
    for _, _, _, n, overlap in sorted(ranked, reverse=True):
        if n is picture or n["kind"] == "output":
            record = dict(n)
        elif n["kind"] == "belief":
            if beliefs >= policy.beliefs:
                continue
            beliefs += 1
            record = {
                k: n[k] for k in ("kind", "tick", "ref", "about", "claim", "confidence", "revises")
            }
            record["origin"] = source(life, n["basis"], now)
        elif n["kind"] == "hearing":
            key = (n.get("speaker"), passage(n))
            if key in used or len(used) >= policy.testimony:
                continue
            used.add(key)
            record = {k: n[k] for k in ("kind", "tick", "ref", "words", "speaker") if k in n}
            record["words"] = record["words"][:220]
            if "continuation" in n:
                record["continuation"] = n["continuation"]
        else:
            record = {k: n[k] for k in ("kind", "tick", "ref", "id", "state")}
            record.update(
                aim=n["aim"][:140],
                text=n["text"][:180],
                origin=source(life, n["source"]["ref"], now),
            )
        if n["kind"] == "output":
            record["reason"] = n["reason"]
        elif pair and n is pair[1] and any(s["ref"] == pair[0]["ref"] for s in selected):
            record["reason"] = "adjacent"
        elif n is picture or (n is phrase and any(s["kind"] == "sight" for s in selected)):
            record["reason"] = "view"
        elif n["ref"] == reminder:
            record["reason"] = "voice"
        else:
            record["reason"] = (
                "cue"
                if overlap
                else "recent"
                if n.get("state") == "complete" or n["kind"] == "belief"
                else "maintained"
            )
        selected.append(record)
        if len(selected) == policy.slots:
            break
    if pair and any(item["kind"] == "output" for item in selected):
        recent = life.indexes.get(exchange, {})
        life.indexes[exchange] = {
            ref: tick for ref, tick in recent.items() if 0 <= now - tick <= policy.conversation
        }
        life.indexes[exchange][pair[0]["ref"]] = now
    return selected


class SituatedTurn(Turn):
    """The opening remains fixed through private reads. No extra model calls."""

    def __init__(self, life, dispatch, activity, *, policy=Attention()):
        super().__init__(life, dispatch, activity, images=policy.images, reads=policy.reads)
        now = self.opening["tick"]
        # Keep actual current stimuli apart from recalled episodes. Do not
        # count repeated footsteps as conversation or erase older testimony.
        dialogue = life.spoken(now, 6, now - policy.conversation)
        # Keep the current conversation available, but trigger a reminder
        # only when a new cue arrives. Include speech heard during a call.
        previous = self.context["recent"]
        self.expected = prediction_source(life, previous) if policy.pending_grip else previous[-1:]
        start = previous[-1]["opened"] if previous else now - policy.conversation
        new_words = [v for v in dialogue if v["tick"] >= start]
        recall = recollect(
            life,
            now,
            self.context["personal"],
            new_words,
            policy,
            start,
            appearances=dispatch.get("appearanceCues", ()),
        )
        self.context["dialogue"] = dialogue
        self.context["intentions"] = [e for e in recall if e["kind"] == "note"]
        self.context["recalled"] = [
            e for e in recall if e["kind"] in ("hearing", "sight", "output")
        ]
        if policy.beliefs:
            self.context["beliefs"] = [e for e in recall if e["kind"] == "belief"]
        self.context["feedback"] = self.context["feedback"][-3:]
        # Reports and requests are self-authored. Keep enough to remember
        # one's last words without replaying full plans inside each report.
        self.context["recent"] = [
            {
                key: e[key]
                for key in (
                    "ref",
                    "tick",
                    "kind",
                    "thought",
                    "action",
                    "speech",
                    "spokeAt",
                    "unspoken",
                )
                if key in e
            }
            for e in self.context["recent"][-2:]
        ]
        # A second view costs image quota. Keep it for a selected change or
        # an actual private read. Quiet turns use the current eye alone.
        if not set(self.opening["triggers"]) & {"change", "reveal", "touch"}:
            view = self.opening["images"][-1]
            self.views = {view["frame"]: view}

    def packet(self):
        packet = super().packet()
        refs = set(packet["availableSources"])
        for entry in self.context["recalled"]:
            refs.add(entry["ref"])
            refs.update(v["ref"] for v in entry.get("continuation", ()))
        for note in self.context["intentions"]:
            origin = note.get("origin") or {}
            if "ref" in origin:
                refs.add(origin["ref"])
        packet["availableSources"] = sorted(refs)
        expectation = hand_expectation(self.expected, packet["self"])
        if expectation:
            packet["handPrediction"] = expectation
            # A null turn in between can place the source just beyond the
            # ordinary two recent reports. Keep the original dated citation.
            if expectation["request"] not in refs:
                packet["availableSources"] = sorted(refs | {expectation["request"]})
        return packet


GUIDANCE = """
Your intentions are personal notes. A cue can remind you of a past note or an earlier
voice in recalled. An origin is just a pointer to your own source. Old words are
testimony, even if repeated. Your own last requests are not proof of the outcome.
Hand predictions compare the expected load to what you feel now, never its identity.
Use what you actually sense to continue, revise or leave an intention. Note important
unfinished business, keeping the same plan id when it changes.
"""

VOICES = """
similarVoiceAt means a voice resembles one you heard at that earlier tick. A voice
may remind you of your own unfinished plan. This cannot establish anyone's identity,
what they know, whether they heard you or whether they are speaking to you.
"""
