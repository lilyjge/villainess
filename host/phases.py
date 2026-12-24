"""Move the cues through one full sampling period, holding the observer still."""

import argparse
import asyncio
import json
from collections import defaultdict
from dataclasses import replace
from pathlib import Path
from statistics import median

from .rehearsal import Rehearsal
from .stream import cases
from .timing import opportunities
from .worker import worker


def sweep():
    for case in cases():
        if case.scene["task"] != "watch":
            continue
        quiet = case.scene["activity"] == "quiet"
        for offset in (0,) if quiet else range(0, 240, 30):
            for budget in (4, 5):
                # Close on the same 24-second camera sample even after all
                # requests have been spent. Include the last slow self-check.
                yield replace(
                    case,
                    scene=case.scene | {"cueDelay": offset},
                    choices=budget,
                    images=budget,
                    horizon=1439,
                )


async def run(send):
    control = Rehearsal(send, "recorded")
    groups = defaultdict(list)
    for case in sweep():
        row = await control.take(case)
        row["offset"] = case.scene["cueDelay"]
        if row["end"] != 1440 or row["sensor"]["draws"] != 290:
            raise ValueError("Unmatched observation period")
        row["metrics"] = opportunities(row["signals"], row["dispatches"])
        groups[case.name, case.images].append(row)
        if len(control.series) % 10 == 0:
            print(f"Checked {len(control.series)} recorded schedules.", flush=True)
    results = []
    for (name, images), rows in groups.items():
        cues = [s for r in rows for s in r["metrics"]["signals"]]
        replies = [s["responseTicks"] for s in cues if s["responseTicks"] is not None]
        results.append(
            {
                "name": name,
                "images": images,
                "trials": len(rows),
                "cues": len(cues),
                "missed": sum(s["step"] is None for s in cues),
                "missedWords": sum(s["step"] is None and s["kind"] == "speech" for s in cues),
                "medianTicks": median(replies) if replies else None,
                "unmarked": sum(r["metrics"]["unmarked"] for r in rows),
                "requests": sum(len(r["dispatches"]) for r in rows),
            }
        )
    return {"groups": results, "observations": control.series}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("test-results/continuous"))
    args = parser.parse_args()
    with worker() as send:
        report = asyncio.run(run(send))
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "phases.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"Matched {len(report['observations'])} schedules without inference.")
