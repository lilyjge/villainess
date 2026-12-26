"""Summarize local session receipts. No decision packets or private histories are read."""

import argparse
import json
import math
import re
import sqlite3
import statistics
from collections import defaultdict
from contextlib import closing
from pathlib import Path

SEAT = re.compile(r"seat-([0-9]+)-call-([0-9]+)")


# Upper ends of the planning ranges, not service limits. Charges for calls
# without usage (including concurrent attempts) stay as estimated holds.
_estimates = json.loads(
    (Path(__file__).resolve().parents[1] / "src/day/estimates.json").read_bytes()
)
CHECK_TOKENS = _estimates["imageCheck"]["high"]
TURN_TOKENS = _estimates["decision"]["high"]
TOKEN_STOP = "Token target reached"


def estimated(trial):
    return CHECK_TOKENS if trial == "image-check" else TURN_TOKENS


def budget_used(db):
    return db.execute(
        """SELECT COALESCE(SUM(COALESCE(json_extract(usage,'$.total_tokens'),
                CASE WHEN trial='image-check' THEN ? ELSE ? END)),0)
           FROM attempts""",
        (CHECK_TOKENS, TURN_TOKENS),
    ).fetchone()[0]


def meter(calls):
    times = sorted(r["ms"] for r in calls if r.get("ms") is not None)
    usage = [r["usage"] or {} for r in calls]
    return {
        "attempts": len(calls),
        "retries": sum(r["retry"] > 0 for r in calls),
        "images": sum(r["images"] for r in calls),
        "tokens": sum(u.get("total_tokens") or 0 for u in usage),
        "inputTokens": sum(u.get("input_tokens") or 0 for u in usage),
        "outputTokens": sum(u.get("output_tokens") or 0 for u in usage),
        "cachedTokens": sum(
            (u.get("input_tokens_details") or {}).get("cached_tokens") or 0 for u in usage
        ),
        "unreported": sum(u.get("total_tokens") is None for u in usage),
        "medianMs": statistics.median(times) if times else None,
        "p90Ms": times[math.ceil(len(times) * 0.9) - 1] if times else None,
        "model": calls[0]["model"] if calls else None,
    }


def breakdown(calls, target=None):
    """Each attempt counts in one group, including incomplete requests."""
    residents = defaultdict(list)
    overhead = []
    for r in calls:
        match = SEAT.fullmatch(r["job"])
        if match and r["trial"] == "day":
            residents[int(match[1])].append(r)
        else:
            overhead.append(r)
    groups = []
    for seat, group in sorted(residents.items()):
        stats = meter(group)
        openings = sum(r["retry"] == 0 and r["job"].endswith("-call-0") for r in group)
        groups.append(
            stats
            | {
                "seat": seat,
                "openings": openings,
                "followups": len(group) - openings - stats["retries"],
            }
        )
    stats = meter(calls) | {"residents": groups, "checks": meter(overhead)}
    if target is not None:
        stats["targetTokens"] = target
        stats["reservedTokens"] = sum(
            estimated(c["trial"]) for c in calls if (c["usage"] or {}).get("total_tokens") is None
        )
    return stats


def read_calls(path):
    with closing(
        sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=0.1)
    ) as db:
        db.row_factory = sqlite3.Row
        return [
            dict(row) | {"usage": json.loads(row["usage"] or "null")}
            for row in db.execute(
                "SELECT trial,job,retry,images,ms,usage,model FROM attempts ORDER BY id"
            )
        ]


def report(directory):
    path = directory / "run.sqlite3"
    calls = read_calls(path)
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        metrics = db.execute(
            """SELECT json_extract(summary, '$.shared.schedule.decisionTicks'),
                      json_extract(summary, '$.counts.draws'),
                      json_array_length(summary, '$.steps'),
                      json_extract(summary, '$.shared.targetTokens'),
                      (SELECT COUNT(*) FROM json_each(summary, '$.shared.scene.residents')
                         WHERE json_extract(value, '$.routine') = 1)
               FROM trials WHERE trial = 'day'"""
        ).fetchone()
        halted = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='halt'"
        ).fetchone()
        stopped = bool(halted and db.execute("SELECT 1 FROM halt").fetchone())

    # Exclude unrelated renders, editable files and copies in this directory.
    def size(file):
        return file.stat().st_size if file.is_file() and not file.is_symlink() else 0

    sizes = {
        "ledger": size(path),
        "viewer": size(directory / "day.json"),
        "archive": size(directory / "archives/day.json"),
        "history": sum(size(p) for p in (directory / "private").glob("day-*.sqlite3")),
    }
    ticks, views, turns, target, local = metrics or (None, None, None, None, 0)
    stats = breakdown(calls, target)
    if local:
        stats["routineSeats"] = local
        if not calls:
            stats["model"] = "recorded"
    seconds = ticks / 60 if ticks else None
    normalized = None
    if seconds and not stopped and stats["model"] != "recorded":
        normalized = {
            key: round(stats[key] * 60 / seconds, 2) for key in ("attempts", "images", "tokens")
        }
    return stats | {
        "bytes": sizes,
        "windowSeconds": seconds,
        "stopped": stopped,
        "exposures": views,
        "turns": turns,
        "perWindowMinute": normalized,
    }


def lines(stats):
    simulated = stats["model"] == "recorded"
    yield (
        "Rehearsal · No subscription calls"
        if simulated
        else "Subscription receipts · " + (stats["model"] or "no calls")
    )
    if stats.get("routineSeats"):
        yield f"Local routines · {stats['routineSeats']} residents outside the request count"
    if stats.get("targetTokens"):
        yield (
            f"Token target {stats['targetTokens']:,} · {stats['tokens']:,} reported · "
            f"{stats['reservedTokens']:,} estimated for missing or pending reports"
        )
    if stats.get("windowSeconds"):
        yield (
            f"{stats['windowSeconds']:g}s decision window · {stats['turns']} turns · "
            f"{stats['exposures']:,} local frames"
            + (" · stopped early" if stats["stopped"] else "")
        )
    yield f"{'Group':<13} {'Attempts':>8} {'Open':>6} {'Extra':>6} {'Retry':>6} {'Images':>7} {'Tokens':>10} {'Median':>9} {'P90':>9}"

    def row(name, r):
        def seconds(field):
            return "—" if r[field] is None or simulated else f"{r[field] / 1000:.2f}s"

        return (
            f"{name:<13} {r['attempts']:>8} {r.get('openings', '—'):>6} {r.get('followups', '—'):>6} "
            f"{r['retries']:>6} {r['images']:>7} {r['tokens']:>10,} {seconds('medianMs'):>9} {seconds('p90Ms'):>9}"
        )

    if stats["checks"]["attempts"]:
        yield row("Checks", stats["checks"])
    for r in stats["residents"]:
        yield row(f"Resident {r['seat'] + 1}", r)
    yield row("All", stats)
    if not simulated:
        yield (
            f"{stats['inputTokens']:,} input ({stats['cachedTokens']:,} cached) · "
            f"{stats['outputTokens']:,} output · {stats['unreported']} missing token reports"
        )
        rate = stats["perWindowMinute"]
        if rate:
            yield (
                f"Per decision minute including checks · {rate['attempts']:g} attempts · "
                f"{rate['images']:g} images · {rate['tokens']:,.0f} reported tokens"
            )
    sizes = stats["bytes"]
    yield f"{sum(sizes.values()) / 1e6:.1f} MB on disk · " + " · ".join(
        f"{label} {n / 1e6:.1f}" for label, n in sizes.items()
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, nargs="+")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    try:
        data = [report(d) for d in args.directory]
    except (sqlite3.Error, OSError, ValueError) as error:
        parser.error(f"Cannot read the session receipts. {error}")
    if args.json:
        print(json.dumps(data, indent=2))
    else:
        for d, stats in zip(args.directory, data, strict=True):
            print(d)
            print(*lines(stats), sep="\n", end="\n\n")
