"""Compare retrievable fragments on the same words and trajectories.

Count the first returned group when a unique audible prefix can be matched
unambiguously. This doesn't attempt to predict which words will cue recall.
"""

import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

from host.exchanges import passage, phrases


def letters(text):
    return "".join(text.split())


def audit(file, *timing):
    records = json.loads(
        subprocess.check_output(["node", "tests/day-speech-audit.mjs", file, *timing])
    )
    receipts = {}
    count = Counter({k: records[k] for k in ("lines", "dropped", "cut")})
    count["deferred"] = len(records["waits"])
    count["waiting"] = records["queued"]
    count["wait_ticks"] = sum(records["waits"])
    for i, listener in enumerate(records["listeners"]):
        sounds = [v | {"ref": f"sense:{j + 1}"} for j, v in enumerate(listener["heard"])]
        groups = phrases(sounds, records["end"] + 1, listener["own"])
        # Joining or dropping a link cannot change what was heard.
        assert letters("".join(map(passage, groups))) == letters("".join(map(passage, sounds)))
        assigned = []
        for line in records["truth"]:
            if line["listener"] != i:
                continue
            if line["end"] > records["end"]:
                continue
            heard = [(t, w) for t, w, _ in line["pieces"] if w]
            count["masked_units"] += sum(masked for _, _, masked in line["pieces"])
            receipts[(line["index"], i)] = (len(heard), len(line["pieces"]))
            if not heard:
                count["none"] += 1
                continue
            if len(heard) < len(line["pieces"]):
                count["partial"] += 1
                continue
            count["whole"] += 1
            text = letters(line["words"])
            first = heard[0][0]
            # A prefix can be held for up to a second while waiting for
            # the rest of a group. Exclude sources ambiguous to this audit.
            matches = [
                g
                for g in groups
                if first <= g["tick"] <= first + 150 and text.startswith(letters(g["words"]))
            ]
            if len(matches) != 1:
                count["unresolved"] += 1
                continue
            g = matches[0]
            old = letters(g["words"])
            new = letters(passage(g))
            if g["ref"] in assigned or not text.startswith(new):
                count["ambiguous"] += 1
                continue
            assigned.append(g["ref"])
            count["measured"] += 1
            count["letters"] += len(text)
            count["single"] += len(old)
            count["together"] += len(new)
            count["single_whole"] += old == text
            count["together_whole"] += new == text
    assert count["together"] >= count["single"]
    print(file.parent.name, timing, dict(count))
    return receipts


def both(file):
    a, b = audit(file), audit(file, "wait")
    shared = a.keys() & b.keys()
    for key in shared:
        assert a[key][1] == b[key][1]

    def stats(source):
        return {
            "whole": sum(source[k][0] == source[k][1] for k in shared),
            "heard": sum(source[k][0] for k in shared),
        }

    print("Paired", len(shared), sum(a[k][1] for k in shared), stats(a), stats(b))


if __name__ == "__main__":
    for value in sys.argv[1:]:
        both(Path(value) / "day.json")
