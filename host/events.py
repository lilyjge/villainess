"""Read-only, loopback receipt stream. This server has no inference endpoints."""

import argparse
import asyncio
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import StreamingResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware


def completed(database, after):
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        rows = db.execute(
            """
            SELECT id, trial, step, job, retry, images, model, served, status, ms, usage
            FROM attempts WHERE id > ? AND status != 'pending' ORDER BY id
        """,
            (after,),
        )
        return [dict(row) | {"usage": json.loads(row["usage"] or "null")} for row in rows]


def create_app(directory: Path):
    database = directory / "run.sqlite3"
    if not database.is_file():
        raise FileNotFoundError("Start the experiment before opening its stream")
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])

    @app.get("/events")
    async def events(request: Request, after: int = 0, follow: bool = True):
        last = request.headers.get("last-event-id", "")
        start = max(after, int(last) if last.isdecimal() else 0)

        async def stream():
            cursor = start
            while not await request.is_disconnected():
                for row in completed(database, cursor):
                    cursor = row["id"]
                    yield f"id: {cursor}\nevent: receipt\ndata: {json.dumps(row)}\n\n"
                if not follow:
                    break
                await asyncio.sleep(0.5)

        return StreamingResponse(
            stream(), media_type="text/event-stream", headers={"Cache-Control": "no-store"}
        )

    return app


if __name__ == "__main__":
    import uvicorn

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("test-results/autonomy"))
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    uvicorn.run(create_app(args.out), host="127.0.0.1", port=args.port)
