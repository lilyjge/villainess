"""Private conversational retrieval. Shared lexical cues, no speaker oracle."""

import math
import re
import unicodedata
from collections import Counter


def features(text):
    """Deterministic word cues and overlapping pairs for unsegmented writing."""
    normalized = unicodedata.normalize("NFKC", text).casefold()
    result = set()
    for token in re.findall(r"[^\W_]+", normalized):
        if not any(unicodedata.east_asian_width(c) in ("W", "F") for c in token):
            if len(token) > 2:
                result.add(token)
            continue
        result.update(token[i : i + 2] for i in range(len(token) - 1))
    return result


def related(terms, cue, frequency):
    """Two corroborating lexical features or a single distinctive long cue.

    This measures retrieval relevance only. It never estimates truth.
    """
    common = terms & cue
    if not common:
        return False
    if len(common) == 1:
        word = next(iter(common))
        return len(word) >= 5 and frequency[word] <= 2

    def weight(words):
        return math.fsum(1 / math.sqrt(frequency.get(key, 1)) for key in sorted(words))

    return 2 * weight(common) >= 0.32 * (weight(terms) + weight(cue))


def salient(overlap):
    # A short function word alone carries little evidence. In unsegmented
    # writing the overlapping pairs are short by construction.
    return any(
        len(word) >= 4 or any(unicodedata.east_asian_width(c) in ("W", "F") for c in word)
        for word in overlap
    )


def phrases(voices, before, breaks=()):
    """Bundle only already audible, continuous words for automatic retrieval.

    A trailing fragment never changes the earlier source itself. Never join
    across simultaneous releases, a change in speaker, our own contribution
    or the boundary between current and earlier evidence.
    """
    if not any("continuesAt" in v for v in voices):
        return voices
    counts = Counter(v["tick"] for v in voices)
    result = []
    last = None
    length = 0
    for v in voices:
        tick = v["tick"]
        if (
            last is not None
            and v.get("continuesAt") == last
            and last < tick < before
            and counts[last] == counts[tick] == 1
            and v.get("speaker") == result[-1].get("speaker")
            and not any(last <= t <= tick for t in breaks)
            and tick - result[-1]["tick"] <= 4 * 60
            and len(result[-1].get("continuation", ())) < 3
            and length + len(v["words"]) <= 220
        ):
            length += len(v["words"])
            result[-1].setdefault("continuation", []).append(
                {key: v[key] for key in ("ref", "tick", "words")}
            )
        else:
            length = len(v["words"])
            result.append(dict(v))
        last = tick
    return result


def passage(v):
    parts = [v["words"]] + [x["words"] for x in v.get("continuation", ())]
    text = parts[0]
    for part in parts[1:]:
        if (
            text
            and part
            and all(unicodedata.east_asian_width(c) in ("W", "F") for c in (text[-1], part[0]))
        ):
            text += part
        else:
            text += " " + part
    return text


def exchange(life, now, policy, voices, signals, goals, truncated=False):
    """One earlier spoken line and at most one nearby audible utterance.

    A current phrase can remind me of my own words. If my latest reflection
    returns to part of my goal, its other words can supply a second cue.
    The current reply, the other person's memory and intended but suppressed
    speech are unavailable. This never interprets a remark as an answer.
    """
    previous = life.recent(now, "output", policy.candidates, now - policy.horizon)
    if not previous:
        return None
    recent = previous[-1]
    thought = set()
    if now - recent["tick"] <= policy.conversation:
        thought = features(recent.get("thought") or "")
    lines = [
        (e, features(e["speech"]["text"]))
        for e in previous
        if (e.get("speech") or {}).get("text") and e.get("spokeAt", e["tick"]) <= now
    ]
    frequency = Counter(key for _, terms in lines for key in terms)
    matches = []
    for line, terms in lines:
        spoken = line.get("spokeAt", line["tick"])
        age = now - spoken
        if age <= policy.conversation or (age <= 3600 and line in previous[-2:]):
            continue
        topic = any(salient(terms & cue) and related(terms, cue, frequency) for cue in signals)
        recalled = terms & goals
        if not topic and not (
            salient(recalled & thought)
            and len(recalled) >= 2
            and any(frequency[w] == 1 for w in recalled)
        ):
            continue
        overlap = terms & (set().union(*signals) if topic else goals)
        weight = math.fsum(1 / math.sqrt(frequency[x]) for x in sorted(overlap))
        rank = (2 if topic else 0) + min(2, weight) + 2 ** (-age / policy.half_life)
        matches.append((rank, spoken, line["ref"], line, "topic" if topic else "goal"))
    if not matches:
        return None
    _, when, ref, line, reason = max(matches)
    # Keep a selected self-utterance out of automatic recall for one
    # conversation window. A direct search can still retrieve it at once.
    recent = life.indexes.get(exchange, {}).get(ref)
    if recent is not None and 0 < now - recent <= policy.conversation:
        return None
    mine = {
        "ref": ref,
        "tick": when,
        "kind": "output",
        "words": line["speech"]["text"][:220],
        "reason": reason,
    }
    # Only consider the first intelligible words heard in the next six seconds.
    # Don't silently link across another line of my own or break a tie.
    stop = min(
        [when + 6 * 60 + 1] + [t for x, _ in lines if (t := x.get("spokeAt", x["tick"])) > when]
    )
    complete = not truncated or voices[0]["tick"] <= when
    following = [v for v in voices if complete and when < v["tick"] < stop]
    heard = None
    if (
        following
        and now - following[0]["tick"] > policy.conversation
        and (len(following) == 1 or following[0]["tick"] != following[1]["tick"])
    ):
        heard = following[0]
    return mine, heard


EXCHANGES = """
An output in recalled is something you said earlier. Words marked adjacent
were audible to you soon afterward. They may be unrelated. You cannot tell
from that alone who heard you or whom they were addressing.
"""
