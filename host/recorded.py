"""Retimed milestone 4 action recordings. No client or inference is involved."""

import argparse
import json
from contextlib import closing
from pathlib import Path

from .attention import pulse, ticks
from .store import Store
from .worker import worker


def retime(send, source):
    """Play the old commands once paused and at both moving speeds.

    After the first observation, the subject may have moved. Repeat a recorded
    *gesture* at the same UV on that turn's own current image. Never deliver
    an old frame number as a target in a different observation.
    """
    if not (source / "run.sqlite3").is_file():
        raise ValueError("Expected the local milestone 4 study")
    store = Store(source)
    with closing(store.db):
        records = store.trials()
        receipts = {r["id"]: r for r in store.receipts()}
        if not records or any(
            "continuous" in t or "context" in t or t["scene"]["task"] == "delivery"
            for t in records.values()
        ):
            raise ValueError("Expected a paused milestone 4 run")
        results = []
        for name, trial in records.items():
            setup = {k: trial[k] for k in ("scene", "mode", "detail")}
            original = [store.decision(s["key"]) for s in trial["steps"]]
            row = {"name": name, **setup, "runs": []}
            packet = send("start", **setup)
            for step, item in zip(trial["steps"], original, strict=True):
                actual = {k: v for k, v in item["input"].items() if k != "description"}
                if packet != actual:
                    raise ValueError(f"Paused input changed in {name}")
                result = send("act", answer=item["answer"])
                if step["outcome"] != result["outcome"]:
                    raise ValueError(f"Paused action changed in {name}")
                packet = result["packet"]
            finished = send("finish")
            row["paused"] = {
                "draws": finished["counts"]["draws"],
                "renderMs": finished["renderMs"],
                "end": result["outcome"]["end"],
                "crossed": result["outcome"]["crossed"],
                "transfers": sum(e["kind"] == "transfer" for e in finished["archive"]["effects"]),
            }
            for speed in (1 / 16, 1):
                dispatch = send("start", **setup, schedule={"policy": "local", "images": 20})
                steps = []
                for i, item in enumerate(original):
                    current = dispatch["packet"]
                    if i == 0:
                        comparable = current
                        if setup["mode"] == "facts":
                            comparable = current | {"images": [], "targets": []}
                        expected = {k: v for k, v in item["input"].items() if k != "description"}
                        if comparable != expected:
                            raise ValueError(f"Opening changed in {name}")
                    answer = item["answer"] | {"focus": "ordinary", "reconsider": 4}
                    action = answer["action"]
                    if "frame" in action:
                        if action["frame"] != item["input"]["images"][-1]["frame"]:
                            raise ValueError("Expected a current-frame recording")
                        answer["action"] = action | {"frame": current["images"][-1]["frame"]}
                    # Isolate the delay of each successful decision itself.
                    ms = receipts[item["receipt"]]["ms"]
                    pulse(send, dispatch, ticks(ms, speed))
                    result = send(
                        "respond",
                        serial=dispatch["serial"],
                        answer=answer,
                        last=i == len(original) - 1,
                    )
                    steps.append({"receipt": item["receipt"], "ms": ms, **result["outcome"]})
                    dispatch = result["dispatch"]
                finished = send("finish")
                row["runs"].append(
                    {
                        "speed": speed,
                        "steps": steps,
                        "sensor": finished["counts"],
                        "renderMs": finished["renderMs"],
                        "transfers": sum(
                            e["kind"] == "transfer" for e in finished["archive"]["effects"]
                        ),
                    }
                )
            results.append(row)
            if len(results) % 10 == 0:
                print(f"Retimed {len(results)} of {len(records)} paused recordings.", flush=True)
        return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("test-results/autonomy"))
    parser.add_argument("--out", type=Path, default=Path("test-results/continuous/recorded.json"))
    args = parser.parse_args()
    with worker() as send:
        data = retime(send, args.source)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(f"Replayed {len(data)} paused trials at both speeds in {args.out}.")
