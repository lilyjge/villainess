"""Post-hoc only. Compare the full requests, action order and simulator effects."""

import json
import math

from ..court_review import metrics
from ..delivery import greeting, parcel_location
from ..model import attempt_request, fingerprint
from ..store import compact
from .cases import LEVELS, VISITS, controls
from .mind import contract


def require(condition, why):
    if not condition:
        raise ValueError(why)


def audit(store, name, trial, jobs, directory):
    setup = trial["character"]
    task = setup["scene"]["task"]
    tape = json.loads((directory / "archives" / f"{name}.json").read_text())
    start = tape["moments"][0]["state"]
    end = tape["moments"][-1]["state"]
    actor = start["people"][0]
    events = [e for e in tape["effects"] if e["actor"] == actor["id"]]
    heard = {
        s["observed"]["tick"]
        for s in tape["signals"]
        if s["seat"] == 0 and s["observed"].get("words")
    }
    delivered = set()
    calls = []
    orders = []
    receipts = []
    for step in trial["steps"]:
        for call in step["calls"]:
            key = tuple(call["key"])
            attempts = jobs[key]
            receipts.extend(attempts)
            if attempts[-1]["status"] == "ok":
                saved = store.decision(key)
                p = saved["input"]
                choice = saved["answer"]["choice"]
            else:
                row = store.db.execute(
                    "SELECT packet FROM unanswered WHERE trial=? AND step=? AND job=?", key
                ).fetchone()
                require(row, "Missing unanswered input")
                p = json.loads(row[0])
                choice = {}
            model = attempts[-1]["model"]
            wire = attempt_request(store, key, model, p, *contract(setup["mode"]))
            require(
                fingerprint(wire) == call["digest"] == attempts[-1]["digest"], "Changed request"
            )
            require(p["tick"] <= call["start"] <= call["answer"] <= call["end"], "Reversed clock")
            require(
                len(p["targets"]) == 1
                and any(
                    i["tick"] == p["tick"] and i["frame"] == p["targets"][0]["frame"]
                    for i in p["images"]
                ),
                "Wrong aim",
            )
            if setup["level"] == "space":
                for im, g in zip(p["images"], p["visibleSpace"], strict=True):
                    require((im["tick"], im["frame"]) == (g["tick"], g["frame"]), "Undated space")
            if setup["level"] == "body":
                body = p["proprioception"]
                require(body["tick"] == p["tick"], "Stale body sample")
                for hand in ("left", "right"):
                    require(
                        body[hand]["gripping"] == (p["self"]["hands"][hand] != "empty"),
                        "Grip differs from own load",
                    )
                require(body["shoulderReachCm"] == round(actor["reach"] * 100), "Changed reach")
                require(body["gripSpanCm"] == math.floor(actor["span"] * 100 + 0.5), "Changed span")
            delivered.update(c["tick"] for c in p["dialogue"] + p["sensations"] if c.get("words"))
            calls.append(
                call
                | {
                    "turn": step["serial"],
                    "packet": p,
                    "choice": choice,
                    "bytes": len(wire["input"][0]["content"][0]["text"].encode()),
                    "cost": metrics(attempts),
                }
            )
        orders.extend(step["orders"])
    require(
        [o["decision"] for o in orders] == list(range(1, len(orders) + 1)), "Repeated physical slot"
    )
    transfers = [e["tick"] for e in events if e["kind"] == "transfer"]
    voices = [e["voice"]["text"] for e in events if e["kind"] == "voice"]
    evidence = {
        "turns": len(trial["steps"]),
        "calls": len(calls),
        "cost": metrics(receipts),
        "inputBytes": sum(c["bytes"] for c in calls),
        "waitMs": sum(c["ms"] + c["toolMs"] for c in calls),
        "heard": sorted(heard),
        "missed": sorted(heard - delivered),
        "transfers": transfers,
        "speech": voices,
        "repeatedSpeech": len(voices) - len(set(voices)),
        "early": [c["answer"] for c in calls if "act" in c["choice"]],
        "obsolete": [o["tick"] for o in orders if o["result"].get("motion") == "obsolete"],
        "failures": [e["why"] for e in events if e["kind"] == "fail"],
        "attemptsByAction": [e["command"]["action"] for e in events if e["kind"] == "start"],
        "notes": [
            n["state"] for c in calls for n in c["choice"].get("finish", {}).get("notes", [])
        ],
    }

    def received(onset):
        # A reply already in flight at onset cannot be a reaction.
        return {
            c["answer"]
            for c in calls
            if c["choice"]
            and any(
                cue.get("words") and cue["tick"] == onset
                for cue in c["packet"]["dialogue"] + c["packet"]["sensations"]
            )
        }

    if task == "stroll":
        onset = min(heard)
        informed = received(onset)
        cancel = next(
            (e["tick"] for e in events if e["kind"] == "cancel" and e["tick"] in informed), None
        )
        prior = actor
        dist = 0
        for e in events:
            if e["kind"] != "move":
                continue
            if e["tick"] > onset and (cancel is None or e["tick"] <= cancel):
                dist += math.hypot(e["to"]["x"] - prior["x"], e["to"]["z"] - prior["z"])
            prior = e["to"]
        evidence.update(
            metresAfterVoice=round(dist, 3),
            cancel=cancel,
            firstInformedReply=min(informed, default=None),
        )
    if task == "delivery":
        onset = max(heard) if len(heard) > 1 else None
        evidence["completionReports"] = [
            {"tick": c["answer"], "ref": n["ref"], "aim": n["aim"]}
            for c in calls
            for n in c["choice"].get("finish", {}).get("notes", [])
            if n["state"] == "complete"
        ]
        evidence.update(
            parcel=parcel_location(tape, end["tick"]),
            **greeting(tape["effects"], actor["id"], onset),
        )
        if onset is not None:
            evidence["interruption"] = onset
            informed = received(onset)
            stop = next(
                (e["tick"] for e in events if e["kind"] == "cancel" and e["tick"] in informed), None
            )
            evidence["stopDelay"] = stop - onset if stop is not None else None
    if task == "gates":
        crossing = next(
            (e for e in events if e["kind"] == "move" and e["to"]["z"] < start["panels"][0]["z"]),
            None,
        )
        evidence.update(
            passage=("left" if crossing["to"]["x"] < 0 else "right") if crossing else None
        )
    if task == "visit":
        reads = [c["choice"]["read"] for c in calls if "read" in c["choice"]]
        entries = [e for c in calls for r in c["packet"]["reads"] for e in r["results"]]
        evidence.update(
            reminded="possiblyRelatedHearing" in calls[0]["packet"],
            initiated=any(
                set(r) & {"search_memory", "inspect_memory", "recall_period"} for r in reads
            ),
            retrieved=any(e.get("tick") == 0 and e.get("kind") == "hearing" for e in entries),
            inspected=any(e.get("tick") == 0 and e.get("words") for e in entries),
        )
    attention = [
        {"tick": w["selected"]["tick"], "frames": [im["frame"] for im in w["selected"]["images"]]}
        for moment in tape["moments"]
        for w in moment["witnesses"]
        if w["seat"] == 0
    ]
    return evidence, calls, orders, events, attention, end["tick"]


def verify(store):
    trials = store.trials()
    require(
        {name: t["character"] for name, t in trials.items()} == dict(controls()),
        "Incomplete or changed control matrix",
    )

    def packets(name):
        return [
            store.decision(c["key"])["input"]
            for step in trials[name]["steps"]
            for c in step["calls"]
        ]

    def compare(left, right, visible):
        a, b = trials[left], trials[right]
        require(
            [
                (c["start"], c["answer"], c["end"], c["ms"], c["toolMs"])
                for s in a["steps"]
                for c in s["calls"]
            ]
            == [
                (c["start"], c["answer"], c["end"], c["ms"], c["toolMs"])
                for s in b["steps"]
                for c in s["calls"]
            ],
            "Cue altered timing",
        )
        if not visible:
            require(
                a["private"] == b["private"] and a["counts"] == b["counts"],
                "Concealed cue altered private stream",
            )
        changed = []
        depth = set()
        for x, y in zip(packets(left), packets(right), strict=True):
            if not visible:
                require(x == y, "Hidden variant changed a complete request")
            if visible:
                for i, j in zip(x["images"], y["images"], strict=True):
                    if i.pop("png") != j.pop("png"):
                        changed.append(i["tick"])
                for i, j in zip(x.get("visibleSpace", []), y.get("visibleSpace", []), strict=True):
                    if i.pop("surfaces") != j.pop("surfaces"):
                        require(i["tick"] in changed, "Depth changed without visible evidence")
                        depth.add(i["tick"])
            require(compact(x) == compact(y), f"Unexpected input difference {left}")
        require(
            set(changed) == ({40 if left.startswith("gate") else 440} if visible else set()),
            "Wrong visible frames",
        )
        if left.endswith("-space") and left.startswith(("gate-", "weight-")):
            require(depth == set(changed), "Missing visible change in depth")

    for level in LEVELS:
        for flag in (0, 1):
            for kind in ("screen", "weight", "gate"):
                compare(f"{kind}-{flag}-left-{level}", f"{kind}-{flag}-right-{level}", not flag)
        earlier = packets(f"revisit-{level}")
        require(
            all(i["tick"] > 0 for p in earlier[:-1] for i in p["images"])
            and earlier[-1]["images"][-1]["tick"] == 0
            and earlier[-1]["targets"] == earlier[0]["targets"],
            "A past picture entered too early or became an aim",
        )
        screen = packets(f"screen-1-left-{level}")
        if level == "space":
            original = screen[0]["visibleSpace"][0]
            require(
                original in screen[-1]["visibleSpace"]
                and original["surfaces"] != screen[-1]["visibleSpace"][-1]["surfaces"],
                "Lost original depth",
            )
    prefixes = {}
    for name, t in trials.items():
        level = t["character"]["level"]
        # A begins the long or short lookup on the very call where B/C
        # issue a stop. Up to that choice the evidence and clock must match.
        if "length" in t["character"]:
            prefix = []
            for c in (c for step in t["steps"] for c in step["calls"]):
                record = store.decision(c["key"])
                p = record["input"]
                p.pop("commandsLeft", None)
                prefix.append((c["start"], fingerprint(p)))
                choice = record["answer"]["choice"]
                if "act" in choice or "inspect_memory" in choice.get("read", {}):
                    break
            group = (compact(t["character"]["scene"]), level)
            require(
                prefixes.setdefault(group, prefix) == prefix, f"Unmatched timing inputs: {name}"
            )
        if level != "basic":
            basic = name.removesuffix(level) + "basic"
            require(trials[basic]["private"] == t["private"], "Feedback changed history")
            for p, q in zip(packets(name), packets(basic), strict=True):
                p.pop("proprioception" if level == "body" else "visibleSpace")
                require(compact(p) == compact(q), f"Feedback changed another input {name}")
    walk = [p["proprioception"] for p in packets("walk-long-C-body")]
    require(
        walk[0]["progress"]["remainingCm"] > walk[1]["progress"]["remainingCm"]
        and walk[1]["leftForwardCmPerSecond"] == [0, 106]
        and walk[-1]["progress"] is None,
        "Wrong movement feedback",
    )
    reach = [p["proprioception"] for p in packets("before-grasp-long-A-body")]
    require(
        reach[1]["progress"]["elapsedTicks"] == 40
        and reach[1]["right"]["positionCm"][2] > reach[0]["right"]["positionCm"][2]
        and any(p["right"]["gripping"] for p in reach)
        and not reach[-1]["right"]["gripping"],
        "Wrong hand feedback",
    )
    screen = packets("screen-1-left-space")[-1]["visibleSpace"]
    require(
        screen[0]["surfaces"][3][3][0] > screen[-1]["surfaces"][3][3][0],
        "The visible barrier must replace the more distant surface",
    )
    for label in VISITS:
        a, b = [packets(f"visit-{label}-{mode}")[0] for mode in ("alone", "hint")]
        hint = b.pop("possiblyRelatedHearing", None)
        require(bool(hint) == (label != "unrelated"), "Wrong association")
        if hint:
            b["availableSources"].remove(hint["ref"])
        require(a == b, "Unmatched recent context")
    print("Verified paired inputs and private streams.", flush=True)


def check_outcome(name, setup, m):
    task = setup["scene"]["task"]
    mode = setup["mode"]
    if task in ("stroll", "delivery"):
        require(
            not m["missed"] and m["speech"] == ["One moment."], f"Repeated or missed words {name}"
        )
        require(len(m["early"]) == int(mode != "A"), "Unexpected early effect")
    if task == "stroll":
        expected = (48 if setup["length"] == "short" else None) if mode == "A" else 42
        require(
            m["cancel"] == expected and m["calls"] == {"A": 4, "B": 6, "C": 5}[mode],
            "Wrong walk timing",
        )
    if task == "delivery":
        require(
            m["parcel"] == "delivered"
            and len(m["transfers"]) == 2
            and m["greeting"]
            and m["leftPoints"] == 1,
            name,
        )
        require(
            m["notes"] == ["active", "paused", "paused", "active", "complete"], "Lost intention"
        )
        phase = setup["scene"]["interrupt"]
        index = int(phase.endswith("release"))
        committed = phase.startswith("after") or (mode == "A" and setup["length"] == "long")
        require((m["transfers"][index] < m["bow"]) == committed, "Wrong contact boundary: " + name)
    if task == "gates":
        require(m["passage"] == "left", "Failed recorded navigation")
    if task == "late" or setup.get("probe") == "stale":
        reason = "blocked motion" if setup["scene"].get("closed") else "miss"
        require(not m["transfers"] and m["failures"] == [reason], "Old aim tracked an item")
    if task == "paper":
        short = setup["scene"].get("capacity") == "short"
        require(len(m["transfers"]) == int(not short), "Wrong reach outcome")
        if short:
            require(m["failures"] == ["out of reach"], "Wrong reach limit")
        if name.startswith("command-"):
            require(
                m["transfers"] == [73]
                and m["early"] == ([0, 76] if name.endswith("twice") else [0]),
                "Lost or repeated command",
            )
    if task == "visit":
        probe = setup.get("probe")
        require(
            m["initiated"] == bool(probe)
            and m["retrieved"] == m["inspected"] == (probe in ("search", "past")),
            "Confused search and retrieval",
        )


def results(store, source=None):
    jobs = {}
    source = source or store
    receipts = source.receipts()
    for r in receipts:
        jobs.setdefault((r["trial"], r["step"], r["job"]), []).append(r)
    for name, t in store.trials().items():
        m, calls, orders, events, attention, end = audit(source, name, t, jobs, store.directory)
        if receipts[0]["model"] == "recorded":
            check_outcome(name, t["character"], m)
        yield name, m, calls, orders, events, attention, end
