"""Measure private memory on actual frames and a sparse, repeated 21-day workload."""

import argparse
import base64
import json
import math
import sqlite3
import statistics
import time
from contextlib import closing
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

from .court import BACKGROUND
from .court_review import export
from .life import Life
from .mind import Turn
from .similarity import encoder
from .store import Store, compact


def timed(fn):
    start = time.perf_counter()
    result = fn()
    return result, round((time.perf_counter() - start) * 1000, 2)


def png(view):
    return base64.b64decode(view["png"].split(",")[1])


def compression(frames, encode):
    original = list(map(png, frames))
    reduced = []
    errors = []
    for raw in original:
        image = Image.open(BytesIO(raw)).convert("RGB")
        buf = BytesIO()
        image.save(buf, format="WEBP", quality=80)
        reduced.append(buf.getvalue())
        errors.append(np.mean((np.asarray(image, dtype=float) - np.asarray(Image.open(buf))) ** 2))
    target = encode(["box on a table"], False)[0]

    def first(images):
        scores = np.concatenate(
            [encode(images[i : i + 16], True) @ target for i in range(0, len(images), 16)]
        )
        return [frames[i]["tick"] for i in scores.argsort()[::-1][:5]]

    return {
        "frames": len(frames),
        "pngBytes": sum(map(len, original)),
        "uniqueBytes": sum(map(len, set(original))),
        "webpBytes": sum(map(len, reduced)),
        "webpPsnrDb": round(10 * math.log10(255**2 / statistics.mean(errors)), 2),
        "pngTop": first(original),
        "webpTop": first(reduced),
    }


def measure(directory):
    store = Store(directory)
    with closing(store.db):
        name = "box-visible-red"
        trial = store.trials()[name]
        packet = store.decision(trial["steps"][-1]["calls"][0]["key"])["input"]
    with closing(sqlite3.connect(directory / "private" / (name + ".sqlite3"))) as db:
        frames = [
            json.loads(data)
            | {
                "tick": tick,
                "mime": "image/png",
                "png": "data:image/png;base64," + base64.b64encode(raw).decode(),
            }
            for data, tick, raw in db.execute("""SELECT h.data,h.tick,p.data FROM history h
                   JOIN pictures p USING(digest) ORDER BY h.tick""")
        ]
    encode, cold = timed(encoder)
    results = {"loadMs": cold, "compression": compression(frames, encode), "levels": []}
    # Reuse a known clip of unrelated activity after the one opening view.
    # Report both logical and physical bytes. This is not 21 days of unique footage.
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "scale.db"
        life = Life(path, "seat:0", 1, BACKGROUND)
        previous = logical = 0
        for total in (64, 512, 4096, 30241):

            def append(previous=previous, total=total, life=life):
                nonlocal logical
                for start in range(previous, total, 100):
                    batch = []
                    for i in range(start, min(total, start + 100)):
                        view = frames[1] if not i else frames[10 + i % (len(frames) - 10)]
                        logical += (len(view["png"].split(",")[1]) * 3 // 4) - view["png"].count(
                            "="
                        )
                        batch.append(view | {"frame": i + 1, "tick": i * 3600, "sense": "sight"})
                        batch.append(
                            {
                                "sense": "hearing",
                                "tick": i * 3600,
                                "sound": "voice",
                                "words": "A visitor from the river." if not i else f"Shift {i}.",
                            }
                        )
                    life.sample(batch)

            _, write = timed(append)
            life.db.close()
            life = Life(path, "seat:0", 1, BACKGROUND)
            now = (total - 1) * 3600

            def visual(life=life, now=now):
                return life.search("box on a table", "similar", "sight", 0, now)

            hits, index = timed(visual)

            def exact(life=life, now=now):
                return life.search("river", "exact", "hearing", 0, now)

            if not exact() or exact()[0]["tick"] != 0:
                raise ValueError("Missing early speech")
            if png(life.image("frame:1")) != png(frames[1]):
                raise ValueError("Original changed")
            current = life.image(f"frame:{total}")
            dispatch = {
                "serial": 1,
                "packet": packet
                | {
                    "tick": now,
                    "images": [current],
                    "targets": [{"frame": total}],
                    "sensations": [],
                    "self": packet["self"] | {"tick": now},
                },
            }
            turn = Turn(life, dispatch, None, images=2)
            for ref in ("frame:1", "frame:2", "frame:1"):
                turn.read({"inspect_memory": [ref]}, now)
            p = turn.packet()
            if len(p["images"]) != 2 or png(p["images"][-1]) != png(frames[1]):
                raise ValueError("Attachment eviction erased an image")
            results["levels"].append(
                {
                    "samples": 2 * total,
                    "views": total,
                    "logicalBytes": logical,
                    "fileBytes": path.stat().st_size,
                    "writeMs": write,
                    "indexAndSearchMs": index,
                    "visualMedianMs": statistics.median(timed(visual)[1] for _ in range(5)),
                    "textMedianMs": statistics.median(timed(exact)[1] for _ in range(5)),
                    "firstViewRank": next(
                        (i for i, v in enumerate(hits, 1) if v["tick"] == 0), None
                    ),
                    "attachments": len(p["images"]),
                    "packetBytes": len(compact(p).encode()),
                }
            )
            previous = total
        results["similarWords"] = [
            r["tick"] for r in life.search("guest", "similar", "hearing", 0, 60 * 3600)
        ]
        results["similarView"] = [
            r["tick"] for r in life.search("frame:1", "similar", "sight", 0, now)
        ]
        life.db.close()
    if results["similarView"][0] != 0 or 0 not in results["similarWords"]:
        raise ValueError("Lost visual or related-word match")
    if any(level["firstViewRank"] is None for level in results["levels"]):
        raise ValueError("Visual reference dropped out of the result window")
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("test-results/court/controls"))
    args = parser.parse_args()
    report = json.dumps(measure(args.out), indent=2)
    (args.out / "scale.json").write_text(report + "\n")
    export(args.out)
    print(report)
