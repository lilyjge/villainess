"""Change just the pixels in the recorded, known-view pair."""

import argparse
import asyncio
import base64
from pathlib import Path
from typing import Literal

from .model import Model, Reply
from .store import Store


class Direction(Reply):
    direction: Literal["left", "right", "unclear"]


QUESTION = (
    "In the attached image, which way is the person pointing from the viewer's "
    "perspective? If no clear point is visible, say unclear."
)


def known_image(path):
    image = base64.b64encode(path.read_bytes()).decode("ascii")
    return {"images": [{"frame": 1, "png": "data:image/png;base64," + image}]}


async def smoke(model):
    paths = [Path(f"test-results/senses/visible-{side}.png") for side in ("left", "right")]
    if not all(path.is_file() for path in paths):
        raise ValueError("Run npm run test:perception to record the two known images first.")
    frames = [known_image(path) for path in paths]
    if frames[0] == frames[1]:
        raise ValueError("Expected a visibly different pair. Run npm run test:perception.")
    directions = []
    for i, frame in enumerate(frames):
        answer = await model.ask(("image-check", i, "probe"), frame, QUESTION, Direction)
        directions.append(answer["direction"])
    if directions != ["left", "right"]:
        raise RuntimeError("Image check failed. Review the saved directions before proceeding.")
    print("Image check passed in both directions.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", required=True, action="store_true", help="Use subscription quota")
    parser.add_argument("--out", default=Path("test-results/autonomy"), type=Path)
    args = parser.parse_args()
    asyncio.run(smoke(Model(Store(args.out), limit=4)))
