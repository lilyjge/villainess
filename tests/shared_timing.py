"""Check the retained reminders used by independent characters against the 17 old watches."""

import argparse
import asyncio
import json
from pathlib import Path

from host.court_review import cues
from host.worker import worker
from tests.court_timing import watches


async def measure(send):
    rows = []
    print("Retained reminders", flush=True)
    # 5 s × 1/4 = 75 ticks per reply. Leave 120 ticks before the last
    # exposure for the final reply. The time window bounds this run.
    async for name, offset, steps, calls, tape, heard in watches(
        send, legacy=False, turns=20, decision_ticks=1321
    ):
        assert 5 <= len(calls) < 20
        starts = [c["start"] for c in calls]
        assert starts == [s["opened"] for s in steps]
        pending = set()
        for step, call in zip(steps, calls, strict=True):
            due = {tick for tick in pending if tick <= step["opened"]}
            assert bool(due) == ("reminder" in call["packet"]["triggers"])
            pending.difference_update(due)
            pending.add(step["resolved"] + 4 * 60)
        for cutoff, count in [(4, 4), (5, 5), ("window", len(calls))]:
            score = cues(tape, steps[:count], calls[:count])
            assert heard == {s["tick"] for s in score["signals"] if s["kind"] == "speech"}
            # An earlier reminder can spend a turn before a later cue even
            # exists. Never excuse a cue missed after its onset.
            for signal in score["signals"]:
                if signal["step"] is None:
                    assert cutoff == 4 and signal["tick"] > starts[count - 1]
            rows.append(
                {
                    "activity": name,
                    "offset": offset,
                    "cutoff": cutoff,
                    "starts": starts[:count],
                    "triggers": [c["packet"]["triggers"] for c in calls[:count]],
                    "images": sum(len(c["packet"]["images"]) for c in calls[:count]),
                    **score,
                }
            )
    for cutoff in (4, 5, "window"):
        group = [row for row in rows if row["cutoff"] == cutoff]
        total = sum(len(row["signals"]) for row in group)
        assert len(group) == 17 and total == 40
        missed = sum(row["missed"] for row in group)
        calls = sum(len(row["starts"]) for row in group)
        images = sum(row["images"] for row in group)
        print(f"{cutoff} · {calls} calls · {images} images · {total - missed}/{total} cues")
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("test-results/social"))
    args = parser.parse_args()
    with worker() as send:
        report = asyncio.run(measure(send))
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "reminders.json").write_text(json.dumps(report, indent=2) + "\n")
