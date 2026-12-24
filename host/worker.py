"""One offscreen worker. Python sends decisions and elapsed ticks, never physical outcomes."""

import json
import subprocess
from contextlib import contextmanager

from .store import compact


@contextmanager
def worker():
    with subprocess.Popen(
        ["node", "scripts/experiments.mjs"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    ) as process:

        def send(op, **args):
            process.stdin.write(compact({"op": op, **args}) + "\n")
            process.stdin.flush()
            line = process.stdout.readline()
            if not line:
                raise RuntimeError("Visual worker stopped. No substitute input is available.")
            return json.loads(line)

        try:
            yield send
        finally:
            process.stdin.close()
            try:
                code = process.wait(timeout=20)
            except subprocess.TimeoutExpired:
                process.terminate()
                raise
            if code:
                raise RuntimeError(f"Visual worker failed ({code})")
