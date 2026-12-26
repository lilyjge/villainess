"""What reaches a decision after a brief movement has already ended?"""

import argparse
import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory

from tests.glimpse_replay import run


async def main(root):
    root.mkdir(exist_ok=True)
    for depth, covered in [(1.3, False), (2.4, False), (1.3, True)]:
        a, b = [
            await run(root, axis, depth, covered=covered, motion=True) for axis in ("pitch", "yaw")
        ]
        if covered:
            assert a == b and a[2] is None
        else:
            assert a[0] != b[0]
            assert a[2]["pattern"] == "down and back"
            assert b[2]["pattern"] == "side to side"
            for cue in [a[2], b[2]]:
                assert cue["where"] == "ahead"
                assert cue["start"] < cue["peak"] < cue["tick"] <= 60
    still = await run(root, None, 1.3, motion=True)
    assert still[2] is None


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path)
    with TemporaryDirectory() as tmp:
        asyncio.run(main(parser.parse_args().out or Path(tmp)))
