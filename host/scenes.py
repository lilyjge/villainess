"""A bounded index of one observer's pictures. No map, labels or captions."""

from dataclasses import dataclass
from io import BytesIO

import numpy as np
from PIL import Image

SECOND = 60


@dataclass(frozen=True)
class ContextWindow:
    sample: int = SECOND
    horizon: int = 3 * 60 * SECOND
    separation: int = 9 * SECOND
    away: int = 3 * SECOND
    recent: int = 4 * SECOND
    threshold: int = 15
    distinct: int = 27

    def __post_init__(self):
        if not (
            0 < self.sample <= self.away < self.separation <= self.horizon
            and self.recent >= self.sample
            and 0 < self.threshold < self.distinct
        ):
            raise ValueError("Invalid scene window")


@dataclass(frozen=True)
class View:
    tick: int
    ref: str
    grid: np.ndarray


def grid(png):
    # The full field of view, in a common grid at both camera resolutions.
    with Image.open(BytesIO(png)) as image:
        return np.asarray(
            image.convert("RGB").resize((24, 15), Image.Resampling.BOX), dtype=np.int16
        )


def distances(now, then):
    """Robust patch error in channel levels, allowing a small head movement."""
    center = now[1:-1, 1:-1]
    # Treat distant and nearby changes alike. Cap the influence of one
    # small foreground change on an otherwise similar image.
    best = np.full(len(then), 256, dtype=np.int32)
    for x, z in [(0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)]:
        dx = np.abs(then[:, 1 + z : 14 + z, 1 + x : 23 + x] - center)
        error = np.minimum(dx, 82).sum(axis=(1, 2, 3), dtype=np.int32)
        best = np.minimum(best, (error + center.size // 2) // center.size)
    return best


class Views:
    """An ephemeral cache only. A cold lookup has the same answer at any tick."""

    def __init__(self, policy=ContextWindow()):
        self.policy = policy
        self.cache = {}

    def samples(self, life, now):
        p = self.policy
        # Choose the first actual exposure in each past time bin. Never
        # select using the content of a later picture.
        rows = life.db.execute(
            """SELECT ref, tick, digest FROM history WHERE kind='sight' AND tick BETWEEN ? AND ?
              ORDER BY tick,rowid""",
            (max(0, now - p.horizon), now),
        )
        by_time = {}
        current = None
        for ref, tick, digest in rows:
            if tick == now:
                current = (ref, tick, digest)
            else:
                by_time.setdefault(tick // p.sample, (ref, tick, digest))
        if not current:
            return []
        sequence = []
        keep = {}
        for ref, tick, digest in [*by_time.values(), current]:
            if digest in self.cache:
                features = self.cache[digest]
            else:
                png = life.db.execute(
                    "SELECT data FROM pictures WHERE digest=?", (digest,)
                ).fetchone()[0]
                features = grid(png)
            keep[digest] = features
            sequence.append(View(tick, ref, features))
        self.cache = keep
        return sequence

    def probe(self, life, now):
        seq = self.samples(life, now)
        if len(seq) < 2:
            return None
        first = seq[-1]
        p = self.policy
        if now - seq[0].tick < p.separation:
            return None
        # Blank walls and near-uniform surfaces make poor cues.
        if int(np.ptp(first.grid.mean(axis=2))) < 62:
            return None
        errors = distances(first.grid, np.stack([q.grid for q in seq[:-1]]))
        # Require time spent seeing something else. One occlusion or blink
        # cannot create a new visit. Avoid repeating the same cue at rest.
        onset = None
        last = now
        leave = None
        for q, d in zip(reversed(seq[:-1]), reversed(errors), strict=True):
            if last - q.tick >= 2 * p.sample:
                # Missing exposures tell us nothing about time spent away.
                break
            last = q.tick
            if d >= p.distinct:
                if onset is None:
                    onset = q.tick
                if onset - q.tick + p.sample >= p.away:
                    leave = q.tick
                    break
            else:
                onset = None
        if leave is None or onset is None or now - onset > p.recent:
            return None
        past = [
            (int(e), -q.tick, q)
            for q, e in zip(seq[:-1], errors, strict=True)
            if q.tick < leave and now - q.tick >= p.separation
        ]
        if not past:
            return None
        error, _, best = min(past)
        return (best, error)

    def recall(self, life, now):
        match = self.probe(life, now)
        if not match or match[1] > self.policy.threshold:
            return None
        earlier, _ = match
        return {"tick": earlier.tick, "ref": earlier.ref, "kind": "sight"}


def resemblance(life, now, cues, voices, policy):
    """Resolve candidate dates only against THIS observer's dated evidence.

    Prefer an old, clearly heard phrase near a matching sight. A voice in
    that interval need not belong to anyone visible then or here today.
    """
    found = []
    for c in cues[:6]:
        frame, tick = c.get("frame"), c.get("tick")
        if type(frame) is not int or type(tick) is not int or frame < 1:
            continue
        if not 13 * SECOND <= now - tick <= min(policy.horizon, 180 * SECOND):
            continue
        past = life.inspect(f"frame:{frame}")
        if not past or past["kind"] != "sight" or past["tick"] != tick:
            continue
        words = [
            abs(v["tick"] - tick)
            for v in voices
            if v.get("words")
            and now - v["tick"] > policy.conversation
            and abs(v["tick"] - tick) <= 2 * SECOND
        ]
        found.append((words[0] if len(words) == 1 else 3 * SECOND, -tick, past["ref"]))
    if found:
        _, date, ref = min(found)
        return {
            "tick": -date,
            "ref": ref,
            "kind": "sight",
            "cue": "similar colours on an upright outline",
        }


FAMILIARITY = """
A recalled sight marked view is a dated cue from a similar picture in your own
past. Two places or moments can look alike. Earlier words recalled with it
came from around that earlier time. To see the original, inspect_memory by its
frame reference. Use only the latest targets for any new aim.
"""
