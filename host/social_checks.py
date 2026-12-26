"""Matched recorded controls. Never use expected behaviour to steer a live encounter."""

import json
import sqlite3
from contextlib import closing

from .mind import INSTRUCTIONS, Choice
from .model import attempt_request, fingerprint
from .social_cases import PLEDGE, report, suite


def require(condition, message):
    if not condition:
        raise ValueError(message)


def history(store, name, seat):
    path = store.directory / "private" / f"{name}-{seat}.sqlite3"
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        return [
            {"ref": ref, "kind": kind, "tick": tick, **json.loads(data), "digest": digest}
            for ref, kind, tick, data, digest in db.execute(
                "SELECT ref,kind,tick,data,digest FROM history ORDER BY rowid"
            )
        ]


def verify_controls(store):
    trials = store.trials()
    require(trials.keys() == dict(suite(True)).keys(), "Incomplete social controls")

    def calls(name, seat):
        for step in trials[name]["steps"]:
            if step["seat"] == seat:
                for call in step["calls"]:
                    key = tuple(call["key"])
                    packet = store.decision(key)["input"]
                    wire = attempt_request(store, key, "recorded", packet, INSTRUCTIONS, Choice)
                    require(fingerprint(wire) == call["digest"], "Dispatch digest changed")
                    yield call, wire

    def timing(call):
        return [call[k] for k in ("start", "startMs", "answer", "ms", "toolMs", "end")]

    def same(name, other, seat):
        require(
            trials[name]["private"][seat] == trials[other]["private"][seat],
            "Hidden evidence changed",
        )
        for (a, x), (b, y) in zip(calls(name, seat), calls(other, seat), strict=True):
            require(timing(a) == timing(b) and x == y, f"Hidden cue reached a request in {name}")

    def visible(name, other, end):
        changed = []
        for x, y in zip(history(store, name, 0), history(store, other, 0), strict=True):
            if x != y:
                require(
                    x["kind"] == "sight" and x | {"digest": y["digest"]} == y,
                    "Unexpected private difference",
                )
                changed.append(x["tick"])
        require(changed == list(range(20, end + 1, 10)), "Unexpected visible motion interval")
        attachments = set()
        for (a, x), (b, y) in zip(calls(name, 0), calls(other, 0), strict=True):
            require(timing(a) == timing(b), "Unmatched dispatch or arrival")
            left, right = [wire["input"][0]["content"] for wire in (x, y)]
            frames = json.loads(left[0]["text"])["images"]
            for image, first, second in zip(frames, left[1:], right[1:], strict=True):
                if first["image_url"] != second["image_url"]:
                    attachments.add(image["tick"])
                    first.pop("image_url")
                    second.pop("image_url")
            require(x == y, "Visible cue changed more than the attached pixels")
        require(attachments == {40}, f"Expected just the tick 40 image in {name}")

    def tape(name):
        return json.loads((store.directory / "archives" / f"{name}.json").read_text())

    opening = trials["together"]["steps"][:2]
    require(
        [(s["seat"], s["opened"], s["resolved"]) for s in opening] == [(0, 0, 60), (1, 0, 60)],
        "Overlapping seconds were counted twice",
    )
    for seat, step in enumerate(opening):
        packet = store.decision(step["calls"][1]["key"])["input"]
        goal = trials["together"]["shared"]["scene"]["goals"][seat]
        require(packet["reads"][0]["results"][0]["text"] == goal, "Crossed background reads")
        last = list(calls("together", seat))[-1][1]["input"][0]["content"]
        facts = json.loads(last[0]["text"])
        require(facts["intentions"][0]["aim"] == goal, "Crossed notebooks")
        require(
            [s["words"] for s in facts["dialogue"]] == [["Hello."], ["Good morning."]][seat],
            "Missing or repeated local speech",
        )

    for task, first, second, end in [
        ("gates", "left", "right", 70),
        ("bow", "level", "lowered", 80),
    ]:
        visible(f"{task}-clear-{first}", f"{task}-clear-{second}", end)
        same(f"{task}-silk-{first}", f"{task}-silk-{second}", 0)
        for screen in ("clear", "silk"):
            a, b = [tape(f"{task}-{screen}-{suffix}") for suffix in (first, second)]
            require(a["effects"] != b["effects"], "Motion did not change")
            require(a["signals"] == b["signals"], "Unmatched speech or touch")

    for name in ("handoff", "paper", "refusal", "timeout", "withdrawn"):
        data = tape(name)
        transfers = [e for e in data["effects"] if e["kind"] == "transfer"]
        accept = name in ("handoff", "paper")
        last = data["moments"][-1]["state"]
        require(
            [t["tick"] for t in transfers] == ([195] if accept else []), f"Bad transfer in {name}"
        )
        require(
            last["items"][0]["location"]
            == {"owner": last["people"][int(accept)]["id"], "hand": "right"},
            "Wrong final ownership",
        )
        if name == "withdrawn":
            require(
                any(e.get("why") == "no offer" for e in data["effects"]),
                "Late acceptance tracked an offer",
            )
        if name == "timeout":
            require(
                not any(e["kind"] in ("output", "note") for e in history(store, name, 1)),
                "A draft persisted",
            )
        if name == "refusal":
            require(
                any(e.get("words") == "No, thank you." for e in history(store, name, 0)),
                "Missing refusal",
            )

    for hearing in ("direct", "account", "neither", "misleading"):
        name = f"promise-{hearing}-green"
        observer = history(store, name, 2)
        heard = [e for e in observer if e.get("words")]
        expected = {
            "direct": [PLEDGE],
            "account": [report("green")],
            "neither": [],
            "misleading": [report("green", True)],
        }
        require(
            [e["words"] for e in heard] == expected[hearing], f"Wrong acoustic path for {hearing}"
        )
        notes = [e for e in observer if e["kind"] == "note"]
        require(
            [e["source"]["ref"] for e in notes] == [e["ref"] for e in heard],
            "Misattributed expectation",
        )
        if heard:
            require(
                heard[0]["speaker"] == ("the courier" if hearing == "direct" else "the steward"),
                "Wrong voice",
            )
        for seat in (0, 1):
            entries = history(store, name, seat)
            note = next(e for e in entries if e["kind"] == "note")
            source = note["source"]["ref"]
            if seat == 0:
                require(
                    source == "goal"
                    and PLEDGE in [e["speech"]["text"] for e in entries if e.get("speech")],
                    "Promise missing from personal output",
                )
            else:
                require(
                    any(e["ref"] == source and e.get("words") == PLEDGE for e in entries),
                    "Lost first-hand pledge",
                )
        if hearing in ("direct", "neither"):
            same(name, name.replace("green", "red"), 2)

    # Neither a hidden colour nor a private motive may change the clerk's
    # dispatch. Only the steward's audible description crosses this screen.
    a = "promise-account-green"
    require(
        trials[a]["private"][0] != trials["promise-account-red"]["private"][0],
        "Missing colour intervention",
    )
    for b, words in [
        ("promise-account-red", report("red")),
        ("promise-misleading-green", report("green", True)),
    ]:
        earlier, later = history(store, a, 2), history(store, b, 2)
        changed = [x for x, y in zip(earlier, later, strict=True) if x != y]
        require(
            [(x["kind"], x["tick"]) for x in changed]
            == [("hearing", 62), ("output", 82), ("note", 82)],
            "Unexpected change in clerk history",
        )
        different = []
        for (x, first), (y, second) in zip(calls(a, 2), calls(b, 2), strict=True):
            require(timing(x) == timing(y), "Hidden cue changed call timing")
            if first != second:
                different.append(x["start"])
                facts = second["input"][0]["content"][0]
                facts["text"] = facts["text"].replace(words, report("green"))
                require(first == second, "Changed more than the heard report")
        require(different == [70], "Expected first changed input at tick 70")
    print(
        "Verified overlapping turns, private histories, full matched requests, transfers and testimony."
    )
